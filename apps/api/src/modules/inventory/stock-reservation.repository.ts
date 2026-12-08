import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StockMovementReason } from '@fulfillio/contracts';

@Injectable()
export class StockReservationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async adjustStock(data: {
    variantId: string;
    locationId: string;
    quantityDelta: number;
    isDamaged?: boolean;
    reason?: string;
    merchantId?: string;
    performedByUserId?: string;
  }) {
    return this.prisma.$transaction(async (tx) => {
      let existingRow: { id: string; quantityAvailable: number; quantityDamaged: number } | null = null;
      if (typeof tx.$queryRaw === 'function') {
        const locked = await tx.$queryRaw<
          Array<{ id: string; quantityAvailable: number; quantityDamaged: number }>
        >`
          SELECT id, "quantityAvailable", "quantityDamaged"
          FROM inventory_items
          WHERE "variantId" = ${data.variantId} AND "locationId" = ${data.locationId}
          FOR UPDATE
        `;
        existingRow = locked?.[0] || null;
      } else {
        existingRow = await tx.inventoryItem.findUnique({
          where: {
            variantId_locationId: {
              variantId: data.variantId,
              locationId: data.locationId,
            },
          },
          select: { id: true, quantityAvailable: true, quantityDamaged: true },
        });
      }

      const currentQty = existingRow
        ? data.isDamaged
          ? Number(existingRow.quantityDamaged) || 0
          : Number(existingRow.quantityAvailable) || 0
        : 0;
      const nextQty = currentQty + Number(data.quantityDelta || 0);
      if (nextQty < 0) {
        throw new BadRequestException(
          `Stock adjustment cannot reduce ${data.isDamaged ? 'damaged' : 'available'} quantity below 0 (current: ${currentQty}, delta: ${data.quantityDelta}).`,
        );
      }

      const item = await tx.inventoryItem.upsert({
        where: {
          variantId_locationId: {
            variantId: data.variantId,
            locationId: data.locationId,
          },
        },
        update: data.isDamaged
          ? { quantityDamaged: nextQty }
          : { quantityAvailable: nextQty },
        create: {
          variantId: data.variantId,
          locationId: data.locationId,
          quantityAvailable: data.isDamaged ? 0 : nextQty,
          quantityDamaged: data.isDamaged ? nextQty : 0,
          quantityReserved: 0,
        },
      });

      let resolvedMerchantId = data.merchantId;
      if (!resolvedMerchantId && typeof tx.productVariant?.findUnique === 'function') {
        const variant = await tx.productVariant.findUnique({
          where: { id: data.variantId },
          select: { product: { select: { merchantId: true } } },
        });
        resolvedMerchantId = variant?.product?.merchantId;
      }

      if (resolvedMerchantId) {
        await tx.inventoryAuditLog.create({
          data: {
            merchantId: resolvedMerchantId,
            variantId: data.variantId,
            quantityDelta: data.quantityDelta,
            reason: data.isDamaged
              ? StockMovementReason.DAMAGED_QUARANTINE
              : StockMovementReason.MANUAL_ADJUSTMENT,
            performedByUserId: data.performedByUserId,
            notes: data.reason || 'Manual warehouse stock adjustment',
          },
        });
      }

      return {
        item,
        reason: data.reason,
        adjustedAt: new Date().toISOString(),
      };
    });
  }

  async reserveStockAtomically(
    items: Array<{ variantId: string; quantity: number }>,
    merchantId?: string,
    orderReference?: string,
    txClient?: any,
  ): Promise<boolean> {
    const aggregatedByVariant = new Map<string, number>();
    for (const item of items || []) {
      const vid = String(item?.variantId || '').trim();
      const qty = Number(item?.quantity) || 0;
      if (!vid || qty <= 0) continue;
      aggregatedByVariant.set(vid, (aggregatedByVariant.get(vid) || 0) + qty);
    }

    const sortedItems = Array.from(aggregatedByVariant.entries())
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([variantId, quantity]) => ({ variantId, quantity }));

    const runInTx = async (tx: any) => {
      for (const item of sortedItems) {
        const rows = await tx.$queryRaw<Array<{ id: string; quantity_available: number }>>`
          SELECT id, "quantityAvailable" as quantity_available
          FROM inventory_items
          WHERE "variantId" = ${item.variantId}
          ORDER BY id ASC
          FOR UPDATE
        `;

        if (!rows || rows.length === 0) {
          throw new BadRequestException(`No inventory record found for variant '${item.variantId}'`);
        }

        const totalAvailable = rows.reduce((sum, r) => sum + r.quantity_available, 0);

        if (totalAvailable < item.quantity) {
          throw new BadRequestException(
            `Insufficient stock for variant '${item.variantId}'. Requested: ${item.quantity}, Available: ${totalAvailable}`,
          );
        }

        let remaining = item.quantity;
        for (const row of rows) {
          if (remaining <= 0) break;
          const avail = Number(row.quantity_available) || 0;
          if (avail <= 0) continue;
          const take = Math.min(avail, remaining);
          await tx.$executeRaw`
            UPDATE inventory_items
            SET "quantityAvailable" = "quantityAvailable" - ${take},
                "quantityReserved" = "quantityReserved" + ${take},
                "updatedAt" = NOW()
            WHERE id = ${row.id}
          `;
          remaining -= take;
        }

        const newAvailable = Math.max(0, totalAvailable - item.quantity);
        if (typeof (tx as any).productVariant?.findUnique === 'function') {
          const variantRow = await (tx as any).productVariant.findUnique({
            where: { id: item.variantId },
            select: { attributes: true },
          });
          if (variantRow) {
            const existingAttrs =
              variantRow.attributes && typeof variantRow.attributes === 'object'
                ? { ...(variantRow.attributes as Record<string, any>) }
                : {};
            await (tx as any).productVariant.update({
              where: { id: item.variantId },
              data: {
                attributes: {
                  ...existingAttrs,
                  declaredStock: newAvailable,
                  stock: newAvailable,
                },
              },
            });
          }
        }

        if (merchantId) {
          await tx.inventoryAuditLog.create({
            data: {
              merchantId,
              variantId: item.variantId,
              quantityDelta: -item.quantity,
              reason: StockMovementReason.ORDER_RESERVED,
              referenceId: orderReference,
              notes: `Reserved ${item.quantity} units for order`,
            },
          });
        }
      }
      return true;
    };

    if (txClient) {
      return runInTx(txClient);
    }
    return this.prisma.$transaction(runInTx);
  }

  async consumeReservedStockAtomically(
    items: Array<{ variantId: string; quantity: number }>,
    merchantId?: string,
    orderReference?: string,
  ): Promise<boolean> {
    const sortedItems = [...(items || [])]
      .filter((it) => it?.variantId && (Number(it.quantity) || 0) > 0)
      .sort((a, b) => (a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0));

    return this.prisma.$transaction(async (tx) => {
      for (const item of sortedItems) {
        if (!item?.variantId || (Number(item.quantity) || 0) <= 0) continue;
        const rows = await tx.$queryRaw<Array<{ id: string; quantity_reserved: number }>>`
          SELECT id, "quantityReserved" as quantity_reserved
          FROM inventory_items
          WHERE "variantId" = ${item.variantId}
            AND "quantityReserved" > 0
          ORDER BY id ASC
          FOR UPDATE
        `;

        let remaining = Math.max(0, Number(item.quantity) || 0);
        let consumedTotal = 0;
        for (const row of rows) {
          if (remaining <= 0) break;
          const resQty = Math.max(0, Number(row.quantity_reserved) || 0);
          if (resQty <= 0) continue;
          const take = Math.min(resQty, remaining);
          await tx.$executeRaw`
            UPDATE inventory_items
            SET "quantityReserved" = GREATEST(0, "quantityReserved" - ${take}),
                "updatedAt" = NOW()
            WHERE id = ${row.id}
          `;
          remaining -= take;
          consumedTotal += take;
        }

        if (merchantId && consumedTotal > 0) {
          await tx.inventoryAuditLog.create({
            data: {
              merchantId,
              variantId: item.variantId,
              quantityDelta: 0,
              reason: StockMovementReason.MANUAL_ADJUSTMENT,
              referenceId: orderReference,
              notes: `Consumed ${consumedTotal} reserved unit(s) on parcel dispatch/handover`,
            },
          });
        }
      }
      return true;
    });
  }

  async releaseReservedStock(
    items: Array<{ variantId: string; quantity: number }>,
    merchantId?: string,
    orderReference?: string,
  ) {
    const sortedItems = [...(items || [])]
      .filter((it) => it?.variantId && (Number(it.quantity) || 0) > 0)
      .sort((a, b) => (a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0));

    return this.prisma.$transaction(async (tx) => {
      for (const item of sortedItems) {
        if (!item?.variantId || (Number(item.quantity) || 0) <= 0) continue;
        const rows = await tx.$queryRaw<
          Array<{ id: string; quantity_available: number; quantity_reserved: number }>
        >`
          SELECT id, "quantityAvailable" as quantity_available, "quantityReserved" as quantity_reserved
          FROM inventory_items
          WHERE "variantId" = ${item.variantId}
          ORDER BY "quantityReserved" DESC, "quantityAvailable" DESC, id ASC
          FOR UPDATE
        `;

        if (!rows || rows.length === 0) continue;

        const requestedToRelease = Math.max(0, Number(item.quantity) || 0);
        let remainingToRelease = requestedToRelease;
        for (const row of rows) {
          if (remainingToRelease <= 0) break;
          const resQty = Math.max(0, Number(row.quantity_reserved) || 0);
          if (resQty <= 0) continue;
          const releaseAmt = Math.min(resQty, remainingToRelease);
          await tx.$executeRaw`
            UPDATE inventory_items
            SET "quantityReserved" = GREATEST(0, "quantityReserved" - ${releaseAmt}),
                "updatedAt" = NOW()
            WHERE id = ${row.id}
          `;
          remainingToRelease -= releaseAmt;
        }

        // Only restore up to the quantity that was actually reserved (never mint phantom stock from 0 reserved)
        const actualReleased = requestedToRelease - remainingToRelease;
        if (actualReleased <= 0) continue;

        // Increment available stock on ONLY the primary row (avoid multiplying stock across multiple bins)
        await tx.$executeRaw`
          UPDATE inventory_items
          SET "quantityAvailable" = "quantityAvailable" + ${actualReleased},
              "updatedAt" = NOW()
          WHERE id = ${rows[0].id}
        `;

        const newAvailable =
          rows.reduce((sum, r) => sum + (Number(r.quantity_available) || 0), 0) + actualReleased;

        if (typeof (tx as any).productVariant?.findUnique === 'function') {
          const variantRow = await (tx as any).productVariant.findUnique({
            where: { id: item.variantId },
            select: { attributes: true },
          });
          if (variantRow) {
            const existingAttrs =
              variantRow.attributes && typeof variantRow.attributes === 'object'
                ? { ...(variantRow.attributes as Record<string, any>) }
                : {};
            await (tx as any).productVariant.update({
              where: { id: item.variantId },
              data: {
                attributes: {
                  ...existingAttrs,
                  declaredStock: newAvailable,
                  stock: newAvailable,
                },
              },
            });
          }
        }

        if (merchantId) {
          await tx.inventoryAuditLog.create({
            data: {
              merchantId,
              variantId: item.variantId,
              quantityDelta: actualReleased,
              reason: StockMovementReason.ORDER_CANCELLED,
              referenceId: orderReference,
              notes: `Released ${actualReleased} reserved units from cancelled order`,
            },
          });
        }
      }
    });
  }

  // ============================================================================
  // WMS PRODUCT LIFECYCLE & APPROVAL WORKFLOW REPOSITORY METHODS
  // ============================================================================
}
