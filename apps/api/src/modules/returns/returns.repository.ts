import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StockMovementReason } from '@fulfillio/contracts';

@Injectable()
export class ReturnsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async resolveMerchantId(merchantIdOrCode?: string): Promise<string | undefined> {
    if (!merchantIdOrCode) return undefined;
    const clean = merchantIdOrCode.trim();
    if (!clean) return undefined;
    const found = await this.prisma.merchant.findFirst({
      where: {
        OR: [
          { id: clean },
          { merchantCode: clean.toUpperCase() },
          { email: clean.toLowerCase() },
        ],
      },
      select: { id: true },
    });
    return found?.id;
  }

  private async syncVariantStockAttrs(tx: any, variantId: string) {
    if (typeof tx.inventoryItem?.findMany !== 'function' || typeof tx.productVariant?.findUnique !== 'function') {
      return;
    }
    const allInvs = await tx.inventoryItem.findMany({
      where: { variantId },
      select: { quantityAvailable: true },
    });
    const totalAvail = (allInvs || []).reduce(
      (sum: number, r: any) => sum + Math.max(0, Number(r.quantityAvailable) || 0),
      0,
    );
    const variantRow = await tx.productVariant.findUnique({
      where: { id: variantId },
      select: { attributes: true },
    });
    if (variantRow) {
      const existingAttrs =
        variantRow.attributes && typeof variantRow.attributes === 'object'
          ? { ...(variantRow.attributes as Record<string, any>) }
          : {};
      await tx.productVariant.update({
        where: { id: variantId },
        data: {
          attributes: {
            ...existingAttrs,
            declaredStock: totalAvail,
            stock: totalAvail,
          },
        },
      });
    }
  }

  async runInTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    if (typeof (this.prisma as any)?.$transaction === 'function') {
      return this.prisma.$transaction((tx) => fn(tx));
    }
    return fn(this.prisma);
  }

  async findOrderReturnProcessingState(orderId: string, tx: any = this.prisma) {
    const cleanId = (orderId || '').replace(/^#/, '').trim();
    const order = await tx.order.findFirst({
      where: {
        OR: [{ id: orderId }, { id: cleanId }, { externalOrderId: orderId }, { externalOrderId: cleanId }],
      },
      include: { items: true },
    });
    if (!order) {
      throw new NotFoundException(`Order '${orderId}' not found.`);
    }
    const existingLog =
      typeof tx.inventoryAuditLog?.findFirst === 'function'
        ? await tx.inventoryAuditLog.findFirst({
            where: {
              referenceId: order.id,
              reason: {
                in: [StockMovementReason.RETURN_RESTOCK, StockMovementReason.DAMAGED_QUARANTINE],
              },
            },
            select: { id: true },
          })
        : null;
    return { order, alreadyProcessed: order.status === 'RETURNED' && Boolean(existingLog) };
  }

  async markOrderReturned(
    orderId: string,
    tx: any = this.prisma,
    options?: { expectedPriorStatus?: string },
  ) {
    const cleanId = (orderId || '').replace(/^#/, '').trim();
    const initial = await tx.order.findFirst({
      where: {
        OR: [{ id: orderId }, { id: cleanId }, { externalOrderId: orderId }, { externalOrderId: cleanId }],
      },
      select: { id: true, status: true },
    });
    if (!initial) {
      throw new NotFoundException(`Order '${orderId}' not found.`);
    }

    let lockedStatus: string | undefined;
    if (typeof tx.$queryRaw === 'function') {
      const lockedRows = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT "id", "status" FROM "orders" WHERE "id" = ${initial.id} FOR UPDATE
      `;
      lockedStatus = lockedRows?.[0]?.status;
    }

    // Re-read authoritative order & audit state AFTER FOR UPDATE lock is acquired
    const existing = await tx.order.findFirst({
      where: {
        OR: [{ id: initial.id }, { id: cleanId }, { externalOrderId: orderId }, { externalOrderId: cleanId }],
      },
      select: { id: true, status: true, isRestocked: true },
    });
    const currentStatus = String(lockedStatus ?? existing?.status ?? initial.status);

    const disallowedRtoStatuses = ['CANCELLED', 'ON_HOLD_STOCK', 'PENDING'];
    if (disallowedRtoStatuses.includes(currentStatus)) {
      throw new BadRequestException(
        `Cannot process return for order '${orderId}' in status '${currentStatus}'.`,
      );
    }

    const existingLog =
      typeof tx.inventoryAuditLog?.findFirst === 'function'
        ? await tx.inventoryAuditLog.findFirst({
            where: {
              referenceId: initial.id,
              reason: {
                in: [StockMovementReason.RETURN_RESTOCK, StockMovementReason.DAMAGED_QUARANTINE],
              },
            },
            select: { id: true },
          })
        : null;

    const transitionedConcurrently =
      (options?.expectedPriorStatus &&
        options.expectedPriorStatus !== 'RETURNED' &&
        currentStatus === 'RETURNED') ||
      (initial.status !== 'RETURNED' && currentStatus === 'RETURNED');

    if (
      transitionedConcurrently ||
      existing?.isRestocked === true ||
      (currentStatus === 'RETURNED' && Boolean(existingLog))
    ) {
      throw new BadRequestException(
        `Return stock for order '${orderId}' has already been processed.`,
      );
    }

    const previousStatus = currentStatus;
    const updated = await tx.order.update({
      where: { id: initial.id },
      data: { status: 'RETURNED', returnedAt: new Date() },
      include: { items: true },
    });
    return { ...updated, previousStatus };
  }

  async listReturnedOrders(merchantId?: string) {
    const orders = await this.prisma.order.findMany({
      where: {
        ...(merchantId ? { merchantId } : {}),
        OR: [{ status: 'RETURNED' }, { orderReturn: { isNot: null } }],
      },
      include: {
        merchant: {
          select: {
            merchantCode: true,
            businessName: true,
          },
        },
        orderReturn: true,
        items: {
          include: {
            variant: {
              include: {
                product: true,
                inventoryItems: {
                  include: { location: true },
                },
              },
            },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    if (orders.length === 0) return [];

    // Also attach latest QC audit log summary for legacy RETURNED orders without an OrderReturn row
    const legacyIds = orders.filter((o: any) => !o.orderReturn).map((o: any) => o.id);
    const auditMap = new Map<string, { restockQty: number; damagedQty: number; notes?: string | null; createdAt: Date }>();
    if (legacyIds.length > 0 && typeof (this.prisma as any).inventoryAuditLog?.findMany === 'function') {
      const logs = await (this.prisma as any).inventoryAuditLog.findMany({
        where: {
          referenceId: { in: legacyIds },
          reason: { in: [StockMovementReason.RETURN_RESTOCK, StockMovementReason.DAMAGED_QUARANTINE] },
        },
        orderBy: { createdAt: 'desc' },
      });
      for (const l of logs || []) {
        if (!l.referenceId) continue;
        const curr = auditMap.get(l.referenceId) || { restockQty: 0, damagedQty: 0, notes: l.notes, createdAt: l.createdAt };
        if (l.reason === StockMovementReason.RETURN_RESTOCK) {
          curr.restockQty += Math.abs(Number(l.quantityDelta) || 0);
        } else if (l.reason === StockMovementReason.DAMAGED_QUARANTINE) {
          curr.damagedQty += Math.abs(Number(l.quantityDelta) || 0);
        }
        auditMap.set(l.referenceId, curr);
      }
    }

    return orders.map((o: any) => ({
      ...o,
      legacyQcAudit: auditMap.get(o.id) || null,
    }));
  }

  async findOrderForReturnWorkflow(orderId: string, merchantId?: string) {
    const cleanId = (orderId || '').replace(/^#/, '').trim();
    if (!cleanId) return null;
    return this.prisma.order.findFirst({
      where: {
        ...(merchantId ? { merchantId } : {}),
        OR: [{ id: orderId }, { id: cleanId }, { externalOrderId: orderId }, { externalOrderId: cleanId }],
      },
      include: {
        merchant: {
          select: {
            id: true,
            merchantCode: true,
            businessName: true,
          },
        },
        orderReturn: true,
        items: {
          include: {
            variant: {
              include: {
                product: true,
                inventoryItems: { include: { location: true } },
              },
            },
          },
        },
      },
    });
  }

  async upsertOrderReturn(
    orderId: string,
    data: {
      merchantId: string;
      status: string;
      source?: string;
      returnReason?: string | null;
      returnCourier?: string | null;
      returnTrackingCode?: string | null;
      returnConsignmentId?: string | null;
      courierStatus?: string | null;
      restockedBin?: string | null;
      restockedQty?: number;
      unsellableQty?: number;
      inspectorNote?: string | null;
      courierAssignedAt?: Date | null;
      arrivedAt?: Date | null;
      completedAt?: Date | null;
      transitEntry?: Record<string, any>;
    },
    txClient?: any,
  ) {
    const db = txClient ?? this.prisma;
    const orderReturnClient = (db as any)?.orderReturn;
    if (!orderReturnClient || typeof orderReturnClient.upsert !== 'function') {
      return null;
    }

    const existing =
      typeof orderReturnClient.findUnique === 'function'
        ? await orderReturnClient.findUnique({ where: { orderId } })
        : null;

    const history = Array.isArray(existing?.transitHistory) ? [...existing.transitHistory] : [];
    if (data.transitEntry) {
      history.push(data.transitEntry);
    }

    return orderReturnClient.upsert({
      where: { orderId },
      create: {
        orderId,
        merchantId: data.merchantId,
        status: data.status as any,
        source: data.source || 'MERCHANT_PORTAL',
        returnReason: data.returnReason ?? null,
        returnCourier: (data.returnCourier as any) ?? null,
        returnTrackingCode: data.returnTrackingCode ?? null,
        returnConsignmentId: data.returnConsignmentId ?? null,
        courierStatus: data.courierStatus ?? null,
        restockedBin: data.restockedBin ?? null,
        restockedQty: data.restockedQty ?? 0,
        unsellableQty: data.unsellableQty ?? 0,
        inspectorNote: data.inspectorNote ?? null,
        courierAssignedAt: data.courierAssignedAt ?? null,
        arrivedAt: data.arrivedAt ?? null,
        completedAt: data.completedAt ?? null,
        transitHistory: history,
      },
      update: {
        status: data.status as any,
        ...(data.source !== undefined ? { source: data.source } : {}),
        ...(data.returnReason !== undefined ? { returnReason: data.returnReason } : {}),
        ...(data.returnCourier !== undefined ? { returnCourier: data.returnCourier as any } : {}),
        ...(data.returnTrackingCode !== undefined ? { returnTrackingCode: data.returnTrackingCode } : {}),
        ...(data.returnConsignmentId !== undefined ? { returnConsignmentId: data.returnConsignmentId } : {}),
        ...(data.courierStatus !== undefined ? { courierStatus: data.courierStatus } : {}),
        ...(data.restockedBin !== undefined ? { restockedBin: data.restockedBin } : {}),
        ...(data.restockedQty !== undefined ? { restockedQty: data.restockedQty } : {}),
        ...(data.unsellableQty !== undefined ? { unsellableQty: data.unsellableQty } : {}),
        ...(data.inspectorNote !== undefined ? { inspectorNote: data.inspectorNote } : {}),
        ...(data.courierAssignedAt !== undefined ? { courierAssignedAt: data.courierAssignedAt } : {}),
        ...(data.arrivedAt !== undefined ? { arrivedAt: data.arrivedAt } : {}),
        ...(data.completedAt !== undefined ? { completedAt: data.completedAt } : {}),
        transitHistory: history,
      },
    });
  }

  async listCancelledOrders(merchantId?: string) {
    const orders = await this.prisma.order.findMany({
      where: {
        status: 'CANCELLED',
        ...(merchantId ? { merchantId } : {}),
      },
      include: {
        merchant: {
          select: {
            merchantCode: true,
            businessName: true,
          },
        },
        items: {
          include: {
            variant: {
              include: {
                product: true,
                inventoryItems: {
                  include: { location: true },
                },
              },
            },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    if (orders.length === 0) return [];

    // Fetch cancel/restock metadata directly from DB columns
    const ids = orders.map((o) => o.id);
    const metaRows = await this.prisma.$queryRaw<
      Array<{
        id: string;
        cancelReason: string | null;
        cancelledAt: Date | null;
        isRestocked: boolean | null;
        restockedAt: Date | null;
        restockedBin: string | null;
      }>
    >`
      SELECT "id", "cancelReason", "cancelledAt", "isRestocked", "restockedAt", "restockedBin"
      FROM "orders"
      WHERE "id" = ANY(${ids}::text[])
    `;

    const metaMap = new Map(metaRows.map((r) => [r.id, r]));

    return orders.map((o) => ({
      ...o,
      cancelMeta: metaMap.get(o.id) || {
        cancelReason: null,
        cancelledAt: o.updatedAt,
        isRestocked: false,
        restockedAt: null,
        restockedBin: null,
      },
    }));
  }

  async restockCancelledOrder(orderId: string, binCode: string, notes?: string) {
    const cleanId = orderId.replace(/^#/, '').trim();
    const cleanBin = (binCode || 'A-01-01').trim().toUpperCase();

    const order = await this.prisma.order.findUnique({
      where: { id: cleanId },
      include: {
        merchant: { select: { merchantCode: true, businessName: true } },
        items: {
          include: {
            variant: {
              include: {
                product: true,
              },
            },
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException(`Order '${orderId}' not found.`);
    }

    if (order.status !== 'CANCELLED') {
      throw new BadRequestException(`Order '${orderId}' is not in CANCELLED status.`);
    }

    return this.prisma.$transaction(async (tx) => {
      // Lock order row inside transaction to prevent concurrent double-restock races
      const metaRows =
        typeof tx.$queryRaw === 'function'
          ? await tx.$queryRaw<
              Array<{ isRestocked: boolean | null; restockedBin: string | null; dispatchedAt: Date | null }>
            >`
              SELECT "isRestocked", "restockedBin", "dispatchedAt"
              FROM "orders"
              WHERE "id" = ${order.id}
              FOR UPDATE
            `
          : [{ isRestocked: (order as any).isRestocked ?? false, restockedBin: (order as any).restockedBin ?? null, dispatchedAt: (order as any).dispatchedAt ?? null }];

      if (metaRows[0]?.isRestocked) {
        return {
          orderId: order.id,
          alreadyRestocked: true,
          restockedBin: metaRows[0]?.restockedBin || cleanBin,
        };
      }

      const existingRestockLog =
        typeof (tx as any).inventoryAuditLog?.findFirst === 'function'
          ? await (tx as any).inventoryAuditLog.findFirst({
              where: {
                referenceId: order.id,
                reason: {
                  in: [StockMovementReason.ORDER_CANCELLED, StockMovementReason.RETURN_RESTOCK],
                },
              },
              select: { id: true },
            })
          : null;
      if (existingRestockLog) {
        return {
          orderId: order.id,
          alreadyRestocked: true,
          restockedBin: metaRows[0]?.restockedBin || cleanBin,
        };
      }

      const wasDispatchedPostAllocation = Boolean(
        (order as any).dispatchedAt || metaRows[0]?.dispatchedAt,
      );
      const orderRefs = Array.from(
        new Set([order.id, order.externalOrderId].filter(Boolean) as string[]),
      );
      const refFilter = orderRefs.length === 1 ? orderRefs[0] : { in: orderRefs };

      let location: any = null;
      const ensureLocation = async () => {
        if (location) return location;
        const parts = cleanBin.split('-');
        location = await tx.inventoryLocation.upsert({
          where: { binCode: cleanBin },
          update: {},
          create: {
            zone: parts[0] || 'Z1',
            aisle: parts[1] || 'A01',
            rack: parts[2] || 'R01',
            shelf: parts[3] || 'S01',
            binCode: cleanBin,
            isDamaged: false,
          },
        });
        return location;
      };

      // Restore stock ONLY for units that were actually reserved by THIS order (or consumed post-allocation)
      let totalUnitsRestocked = 0;
      for (const item of order.items) {
        if (!item.variantId) continue;
        const qty = Math.max(0, Number(item.quantity) || 0);
        if (qty <= 0) continue;

        const reservedLogForItem =
          typeof (tx as any).inventoryAuditLog?.findFirst === 'function'
            ? await (tx as any).inventoryAuditLog.findFirst({
                where: {
                  merchantId: order.merchantId,
                  referenceId: refFilter,
                  variantId: item.variantId,
                  reason: { in: [StockMovementReason.ORDER_RESERVED] },
                },
                select: { id: true, quantityDelta: true },
              })
            : null;

        // Cross-order reservation theft guard:
        // If this order has no ORDER_RESERVED audit log and was never dispatched post-allocation,
        // NEVER decrement quantityReserved held by other active orders on the same variant.
        if (!reservedLogForItem && !wasDispatchedPostAllocation) {
          continue;
        }

        const reservedCapForOrder =
          reservedLogForItem && typeof reservedLogForItem.quantityDelta === 'number'
            ? Math.min(qty, Math.abs(Number(reservedLogForItem.quantityDelta) || 0))
            : qty;

        let actualReleased = 0;
        if (reservedCapForOrder > 0) {
          // Release reserved quantity safely on any existing inventory item for this variant
          const existingItems = await tx.inventoryItem.findMany({
            where: { variantId: item.variantId },
            orderBy: { quantityReserved: 'desc' },
          });

          let remainingToRelease = reservedCapForOrder;
          for (const inv of existingItems) {
            if (remainingToRelease <= 0) break;
            const reserved = Math.max(0, Number(inv.quantityReserved) || 0);
            const releaseAmt = Math.min(reserved, remainingToRelease);
            if (releaseAmt > 0) {
              await tx.inventoryItem.update({
                where: { id: inv.id },
                data: { quantityReserved: { decrement: releaseAmt } },
              });
              remainingToRelease -= releaseAmt;
            }
          }
          actualReleased = reservedCapForOrder - remainingToRelease;
        }

        // Phantom-stock guard: only restore up to reserved units, or full qty if order was dispatched (reserved stock consumed on handover)
        const unitsToRestore = actualReleased > 0 ? actualReleased : wasDispatchedPostAllocation ? qty : 0;
        if (unitsToRestore <= 0) {
          continue;
        }

        totalUnitsRestocked += unitsToRestore;
        const targetLoc = await ensureLocation();

        // Increment quantityAvailable in the chosen target bin
        await tx.inventoryItem.upsert({
          where: {
            variantId_locationId: {
              variantId: item.variantId,
              locationId: targetLoc.id,
            },
          },
          update: {
            quantityAvailable: { increment: unitsToRestore },
          },
          create: {
            variantId: item.variantId,
            locationId: targetLoc.id,
            quantityAvailable: unitsToRestore,
            quantityReserved: 0,
            quantityDamaged: 0,
            reorderPoint: 10,
          },
        });

        // Sync ProductVariant attributes stock snapshot
        await this.syncVariantStockAttrs(tx, item.variantId);

        // Create immutable InventoryAuditLog entry
        await tx.inventoryAuditLog.create({
          data: {
            merchantId: order.merchantId,
            variantId: item.variantId,
            quantityDelta: unitsToRestore,
            reason: StockMovementReason.ORDER_CANCELLED,
            referenceId: order.id,
            notes:
              (notes || '').trim() ||
              `Cancelled Order #${order.id} manually restocked to Bin ${cleanBin}`,
          },
        });
      }

      const finalBin = totalUnitsRestocked > 0 ? cleanBin : 'N/A (No Stock Reserved)';

      // Atomically mark order as restocked (guarded by COALESCE(isRestocked, false) = false)
      if (typeof tx.$executeRaw === 'function') {
        await tx.$executeRaw`
          UPDATE "orders"
          SET "isRestocked" = true,
              "restockedAt" = NOW(),
              "restockedBin" = ${finalBin}
          WHERE "id" = ${order.id} AND COALESCE("isRestocked", false) = false
        `;
      }

      return {
        orderId: order.id,
        isRestocked: true,
        restockedBin: finalBin,
        restockedAt: new Date().toISOString(),
        totalUnitsRestocked,
      };
    });
  }

  async listRecoveryLedger(merchantId?: string) {
    return this.prisma.inventoryAuditLog.findMany({
      where: {
        reason: {
          in: [
            StockMovementReason.ORDER_CANCELLED,
            StockMovementReason.RETURN_RESTOCK,
            StockMovementReason.DAMAGED_QUARANTINE,
          ],
        },
        ...(merchantId ? { merchantId } : {}),
      },
      include: {
        variant: {
          include: {
            product: {
              include: {
                merchant: {
                  select: { merchantCode: true, businessName: true },
                },
              },
            },
            inventoryItems: {
              include: { location: true },
            },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
  }

  async findOrdersMetaByIds(ids: string[]) {
    const uniqueIds = Array.from(new Set((ids || []).filter(Boolean)));
    if (uniqueIds.length === 0 || typeof (this.prisma as any).order?.findMany !== 'function') {
      return [];
    }
    return this.prisma.order.findMany({
      where: { id: { in: uniqueIds } },
      select: {
        id: true,
        externalOrderId: true,
        restockedBin: true,
        orderReturn: {
          select: {
            restockedBin: true,
            status: true,
            returnCourier: true,
          },
        },
      },
    });
  }

  async findVariantAuditHistorySince(variantIds: string[], sinceDate: Date) {
    const uniqueVariantIds = Array.from(new Set((variantIds || []).filter(Boolean)));
    if (
      uniqueVariantIds.length === 0 ||
      typeof (this.prisma as any).inventoryAuditLog?.findMany !== 'function'
    ) {
      return [];
    }
    return this.prisma.inventoryAuditLog.findMany({
      where: {
        variantId: { in: uniqueVariantIds },
        createdAt: { gte: sinceDate },
      },
      select: {
        id: true,
        variantId: true,
        quantityDelta: true,
        reason: true,
        createdAt: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async listWarehouseBins() {
    const locations = await this.prisma.inventoryLocation.findMany({
      where: { isDamaged: false },
      orderBy: { binCode: 'asc' },
      select: { binCode: true, zone: true },
    });
    return locations.map((l) => l.binCode);
  }

  async getReturnAuditStats(merchantId?: string) {
    const totalReturnedOrders = await this.prisma.order.count({
      where: {
        status: 'RETURNED',
        ...(merchantId ? { merchantId } : {}),
      },
    });

    const totalCancelledOrders = await this.prisma.order.count({
      where: {
        status: 'CANCELLED',
        ...(merchantId ? { merchantId } : {}),
      },
    });

    const totalDispatchedOrders = await this.prisma.order.count({
      where: {
        status: { in: ['DISPATCHED', 'DELIVERED', 'PARTIAL_DELIVERED', 'RETURNED'] },
        ...(merchantId ? { merchantId } : {}),
      },
    });

    const totalDeliveredTerminal = await this.prisma.order.count({
      where: {
        status: { in: ['DELIVERED', 'PARTIAL_DELIVERED'] },
        ...(merchantId ? { merchantId } : {}),
      },
    });

    const auditLogs = await this.prisma.inventoryAuditLog.findMany({
      where: {
        reason: {
          in: [
            StockMovementReason.RETURN_RESTOCK,
            StockMovementReason.DAMAGED_QUARANTINE,
            StockMovementReason.ORDER_CANCELLED,
          ],
        },
        ...(merchantId ? { merchantId } : {}),
      },
      select: {
        reason: true,
        quantityDelta: true,
      },
    });

    const totalRestockedUnits = auditLogs
      .filter(
        (l) =>
          l.reason === StockMovementReason.RETURN_RESTOCK ||
          l.reason === StockMovementReason.ORDER_CANCELLED,
      )
      .reduce((sum, l) => sum + l.quantityDelta, 0);

    const totalQuarantineUnits = auditLogs
      .filter((l) => l.reason === StockMovementReason.DAMAGED_QUARANTINE)
      .reduce((sum, l) => sum + l.quantityDelta, 0);

    const terminalOrdersCount = totalDeliveredTerminal + totalReturnedOrders;
    const returnRate =
      terminalOrdersCount > 0
        ? Math.round((totalReturnedOrders / terminalOrdersCount) * 10000) / 100
        : 0;

    return {
      totalReturnedOrders,
      totalCancelledOrders,
      totalDispatchedOrders,
      totalRestockedUnits,
      totalQuarantineUnits,
      returnRate,
    };
  }

  async restockOrQuarantineVariant(
    merchantId: string,
    orderId: string,
    variantId: string,
    quantity: number,
    isUndamaged: boolean,
    reasonNotes?: string,
    releaseReservedFirst: boolean = false,
    txClient?: any,
    targetBinCode?: string,
  ) {
    const qty = Math.max(0, Number(quantity) || 0);
    if (qty <= 0) return;

    const executeOnTx = async (tx: any) => {
      const existingItems = await tx.inventoryItem.findMany({
        where: { variantId },
        include: { location: true },
        orderBy: { quantityAvailable: 'desc' },
      });

      if (releaseReservedFirst) {
        let remainingReserve = qty;
        for (const inv of existingItems) {
          if (remainingReserve <= 0) break;
          const resAmt = Math.min(Math.max(0, Number(inv.quantityReserved) || 0), remainingReserve);
          if (resAmt > 0) {
            await tx.inventoryItem.update({
              where: { id: inv.id },
              data: { quantityReserved: { decrement: resAmt } },
            });
            remainingReserve -= resAmt;
          }
        }
      }

      const cleanTargetBin = isUndamaged && targetBinCode ? targetBinCode.trim().toUpperCase() : '';
      if (cleanTargetBin && typeof tx.inventoryLocation?.upsert === 'function' && typeof tx.inventoryItem?.upsert === 'function') {
        const parts = cleanTargetBin.split('-');
        const loc = await tx.inventoryLocation.upsert({
          where: { binCode: cleanTargetBin },
          update: {},
          create: {
            zone: parts[0] || 'Z1',
            aisle: parts[1] || 'A01',
            rack: parts[2] || 'R01',
            shelf: parts[3] || 'S01',
            binCode: cleanTargetBin,
            isDamaged: false,
          },
        });
        await tx.inventoryItem.upsert({
          where: {
            variantId_locationId: {
              variantId,
              locationId: loc.id,
            },
          },
          update: {
            quantityAvailable: { increment: qty },
          },
          create: {
            variantId,
            locationId: loc.id,
            quantityAvailable: qty,
            quantityReserved: 0,
            quantityDamaged: 0,
            reorderPoint: 10,
          },
        });
      } else if (existingItems.length > 0) {
        // Choose a single bin (prefer non-damaged shelf for undamaged restock, or damaged bin for quarantine)
        const targetItem = isUndamaged
          ? existingItems.find((it: any) => !it.location?.isDamaged) || existingItems[0]
          : existingItems.find((it: any) => it.location?.isDamaged) || existingItems[0];

        await tx.inventoryItem.update({
          where: { id: targetItem.id },
          data: isUndamaged
            ? { quantityAvailable: { increment: qty } }
            : { quantityDamaged: { increment: qty } },
        });
      } else {
        const binCode = isUndamaged ? 'A-01-01' : 'DMG-01';
        const loc = await tx.inventoryLocation.upsert({
          where: { binCode },
          update: {},
          create: {
            zone: isUndamaged ? 'Z1' : 'DMG',
            aisle: isUndamaged ? 'A01' : 'Q01',
            rack: 'R01',
            shelf: 'S01',
            binCode,
            isDamaged: !isUndamaged,
          },
        });
        await tx.inventoryItem.create({
          data: {
            variantId,
            locationId: loc.id,
            quantityAvailable: isUndamaged ? qty : 0,
            quantityReserved: 0,
            quantityDamaged: isUndamaged ? 0 : qty,
            reorderPoint: 10,
          },
        });
      }

      if (isUndamaged) {
        await this.syncVariantStockAttrs(tx, variantId);
      }

      await tx.inventoryAuditLog.create({
        data: {
          merchantId,
          variantId,
          quantityDelta: qty,
          reason: isUndamaged
            ? StockMovementReason.RETURN_RESTOCK
            : StockMovementReason.DAMAGED_QUARANTINE,
          referenceId: orderId,
          notes:
            reasonNotes ||
            (isUndamaged
              ? 'Courier RTO inspected & restocked to sellable shelf'
              : 'Damaged return routed to warehouse quarantine bin'),
        },
      });
    };

    if (txClient) {
      return executeOnTx(txClient);
    }
    return this.runInTransaction(executeOnTx);
  }
}
