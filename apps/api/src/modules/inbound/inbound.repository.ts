import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { InboundShipmentStatus, StockMovementReason } from '@fulfillio/contracts';

@Injectable()
export class InboundRepository {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveMerchantId(merchantIdOrCode?: string): Promise<string | null> {
    const clean = String(merchantIdOrCode || '').trim();
    if (!clean) return null;
    if (typeof (this.prisma as any).merchant?.findFirst !== 'function') {
      return clean;
    }
    const merchant = await this.prisma.merchant.findFirst({
      where: {
        OR: [{ id: clean }, { merchantCode: { equals: clean, mode: 'insensitive' } }],
      },
      select: { id: true },
    });
    return merchant?.id ?? null;
  }

  async createAsn(
    merchantIdOrCode: string,
    asnCode: string,
    data: {
      carrierName: string;
      trackingReference?: string;
      expectedArrivalDate: Date;
      notes?: string;
      items: Array<{ variantId: string; expectedQuantity: number; assignedBinCode?: string }>;
    },
  ) {
    const merchantId = await this.resolveMerchantId(merchantIdOrCode);
    if (!merchantId) {
      throw new BadRequestException('A valid merchant account is required to create an Inbound ASN.');
    }

    // Resolve and strictly verify that every variant belongs to this merchant (accepting UUID or SKU/baseSku)
    const resolvedItems: Array<{ variantId: string; expectedQuantity: number; assignedBinCode: string }> = [];
    for (const item of data.items) {
      const ref = String(item.variantId || '').trim();
      const qty = Number(item.expectedQuantity);
      if (!ref || !Number.isInteger(qty) || qty < 1) {
        throw new BadRequestException(
          'Each inbound ASN item must specify a valid variant and integer expectedQuantity >= 1.',
        );
      }

      const variant = await this.prisma.productVariant.findFirst({
        where: {
          product: { merchantId },
          OR: [{ id: ref }, { sku: ref }, { product: { id: ref, merchantId } }, { product: { baseSku: ref, merchantId } }],
        },
        select: { id: true },
      });

      if (!variant) {
        throw new BadRequestException(
          `Variant or SKU '${ref}' was not found for your merchant catalog.`,
        );
      }

      resolvedItems.push({
        variantId: variant.id,
        expectedQuantity: qty,
        assignedBinCode: item.assignedBinCode || 'A-01-01',
      });
    }

    return this.prisma.inboundShipment.create({
      data: {
        merchantId,
        asnCode,
        status: InboundShipmentStatus.IN_TRANSIT,
        carrierName: data.carrierName,
        trackingReference: data.trackingReference,
        expectedArrivalDate: data.expectedArrivalDate,
        notes: data.notes,
        items: {
          create: resolvedItems,
        },
      },
      include: {
        items: {
          include: {
            variant: { select: { sku: true, title: true, barcode: true } },
          },
        },
        merchant: { select: { merchantCode: true, businessName: true } },
      },
    });
  }

  async findByMerchant(merchantIdOrCode: string) {
    const merchantId = (await this.resolveMerchantId(merchantIdOrCode)) || merchantIdOrCode;
    return this.prisma.inboundShipment.findMany({
      where: { merchantId },
      include: {
        items: {
          include: {
            variant: { select: { sku: true, title: true, barcode: true } },
          },
        },
        merchant: { select: { merchantCode: true, businessName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findAllForWarehouse() {
    return this.prisma.inboundShipment.findMany({
      include: {
        items: {
          include: {
            variant: { select: { sku: true, title: true, barcode: true } },
          },
        },
        merchant: { select: { merchantCode: true, businessName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findById(id: string) {
    return this.prisma.inboundShipment.findUnique({
      where: { id },
      include: {
        items: true,
        merchant: {
          select: {
            id: true,
            merchantCode: true,
            businessName: true,
            phone: true,
            location: true,
            logoUrl: true,
            status: true,
          },
        },
      },
    });
  }

  /**
   * Atomically receive inbound stock at warehouse dock:
   * - Updates receivedGoodQuantity & receivedDamagedQuantity on ASN items
   * - Increments quantityAvailable & quantityDamaged in InventoryItem
   * - Creates auditable InventoryAuditLog records
   */
  async receiveAndPutawayShipment(
    shipmentId: string,
    merchantId: string,
    workerId: string,
    receivedItems: Array<{
      variantId: string;
      receivedGoodQuantity: number;
      receivedDamagedQuantity: number;
      assignedBinCode?: string;
    }>,
  ) {
    if (!Array.isArray(receivedItems) || receivedItems.length === 0) {
      throw new BadRequestException('Provide at least one received item.');
    }

    return this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM inbound_shipments WHERE id = ${shipmentId} FOR UPDATE`;
      }
      const current = await tx.inboundShipment.findUnique({
        where: { id: shipmentId },
        include: { items: true },
      });
      if (!current) {
        throw new BadRequestException(`Inbound shipment '${shipmentId}' not found.`);
      }
      if (current.status === InboundShipmentStatus.COMPLETED) {
        throw new BadRequestException('This Inbound ASN has already been received and put away.');
      }

      const shipmentMerchantId = current.merchantId || merchantId;
      const shipmentVariantIds = new Set(
        (current.items || []).map((it: any) => String(it.variantId)),
      );

      for (const item of receivedItems) {
        const variantId = String(item?.variantId || '').trim();
        const goodQty = Number(item?.receivedGoodQuantity);
        const dmgQty = Number(item?.receivedDamagedQuantity);
        if (!variantId) {
          throw new BadRequestException('Each received item must specify a valid variantId.');
        }
        if (
          !Number.isInteger(goodQty) ||
          goodQty < 0 ||
          !Number.isInteger(dmgQty) ||
          dmgQty < 0
        ) {
          throw new BadRequestException(
            'Received good and damaged quantities must be non-negative integers.',
          );
        }
        if (!shipmentVariantIds.has(variantId)) {
          throw new BadRequestException(
            `Variant '${variantId}' is not part of inbound shipment '${shipmentId}'.`,
          );
        }

        const variant = await tx.productVariant.findFirst({
          where: {
            id: variantId,
            product: { merchantId: shipmentMerchantId },
          },
          select: { id: true },
        });
        if (!variant) {
          throw new BadRequestException(
            `Variant '${variantId}' does not belong to shipment merchant '${shipmentMerchantId}'.`,
          );
        }

        const binCode = (item.assignedBinCode || 'A-01-01').toUpperCase();

        const location = await tx.inventoryLocation.upsert({
          where: { binCode },
          update: {},
          create: {
            zone: binCode.split('-')[0] || 'A',
            aisle: binCode.split('-')[1] || '01',
            rack: binCode.split('-')[2] || '01',
            shelf: '01',
            binCode,
          },
        });

        await tx.inboundShipmentItem.updateMany({
          where: {
            inboundShipmentId: shipmentId,
            variantId,
          },
          data: {
            receivedGoodQuantity: goodQty,
            receivedDamagedQuantity: dmgQty,
            assignedBinCode: binCode,
          },
        });

        await tx.inventoryItem.upsert({
          where: {
            variantId_locationId: {
              variantId,
              locationId: location.id,
            },
          },
          update: {
            quantityAvailable: { increment: goodQty },
            quantityDamaged: { increment: dmgQty },
          },
          create: {
            variantId,
            locationId: location.id,
            quantityAvailable: goodQty,
            quantityDamaged: dmgQty,
            quantityReserved: 0,
          },
        });

        if (goodQty > 0) {
          await tx.inventoryAuditLog.create({
            data: {
              merchantId: shipmentMerchantId,
              variantId,
              quantityDelta: goodQty,
              reason: StockMovementReason.INBOUND_ASN,
              referenceId: shipmentId,
              performedByUserId: workerId,
              notes: `Inbound ASN received & putaway to bin ${binCode}`,
            },
          });
        }

        if (dmgQty > 0) {
          await tx.inventoryAuditLog.create({
            data: {
              merchantId: shipmentMerchantId,
              variantId,
              quantityDelta: dmgQty,
              reason: StockMovementReason.DAMAGED_QUARANTINE,
              referenceId: shipmentId,
              performedByUserId: workerId,
              notes: `Inbound ASN damaged units routed to quarantine`,
            },
          });
        }
      }

      return tx.inboundShipment.update({
        where: { id: shipmentId },
        data: {
          status: InboundShipmentStatus.COMPLETED,
          receivedAt: new Date(),
          receivedByWorkerId: workerId,
        },
        include: {
          items: {
            include: {
              variant: { select: { sku: true, title: true } },
            },
          },
        },
      });
    });
  }
}
