import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { InboundShipmentStatus, StockMovementReason } from '@fulfillio/contracts';

@Injectable()
export class InboundRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createAsn(
    merchantId: string,
    asnCode: string,
    data: {
      carrierName: string;
      trackingReference?: string;
      expectedArrivalDate: Date;
      notes?: string;
      items: Array<{ variantId: string; expectedQuantity: number; assignedBinCode?: string }>;
    },
  ) {
    if (!merchantId) {
      throw new BadRequestException('A valid merchant account is required to create an Inbound ASN.');
    }

    // Resolve and strictly verify that every variant belongs to this merchant (accepting UUID or SKU/baseSku)
    const resolvedItems: Array<{ variantId: string; expectedQuantity: number; assignedBinCode: string }> = [];
    for (const item of data.items) {
      const ref = String(item.variantId || '').trim();
      const qty = Math.round(Number(item.expectedQuantity) || 0);
      if (!ref || qty < 1) {
        throw new BadRequestException('Each inbound ASN item must specify a valid variant and expectedQuantity >= 1.');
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

  async findByMerchant(merchantId: string) {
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
        merchant: true,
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
      const current = await tx.inboundShipment.findUnique({ where: { id: shipmentId } });
      if (!current) {
        throw new BadRequestException(`Inbound shipment '${shipmentId}' not found.`);
      }
      if (current.status === InboundShipmentStatus.COMPLETED) {
        throw new BadRequestException('This Inbound ASN has already been received and put away.');
      }

      for (const item of receivedItems) {
        const goodQty = Math.round(Number(item.receivedGoodQuantity) || 0);
        const dmgQty = Math.round(Number(item.receivedDamagedQuantity) || 0);
        if (goodQty < 0 || dmgQty < 0) {
          throw new BadRequestException('Received quantities cannot be negative.');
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
            variantId: item.variantId,
          },
          data: {
            receivedGoodQuantity: item.receivedGoodQuantity,
            receivedDamagedQuantity: item.receivedDamagedQuantity,
            assignedBinCode: binCode,
          },
        });

        await tx.inventoryItem.upsert({
          where: {
            variantId_locationId: {
              variantId: item.variantId,
              locationId: location.id,
            },
          },
          update: {
            quantityAvailable: { increment: item.receivedGoodQuantity },
            quantityDamaged: { increment: item.receivedDamagedQuantity },
          },
          create: {
            variantId: item.variantId,
            locationId: location.id,
            quantityAvailable: item.receivedGoodQuantity,
            quantityDamaged: item.receivedDamagedQuantity,
            quantityReserved: 0,
          },
        });

        if (item.receivedGoodQuantity > 0) {
          await tx.inventoryAuditLog.create({
            data: {
              merchantId,
              variantId: item.variantId,
              quantityDelta: item.receivedGoodQuantity,
              reason: StockMovementReason.INBOUND_ASN,
              referenceId: shipmentId,
              performedByUserId: workerId,
              notes: `Inbound ASN received & putaway to bin ${binCode}`,
            },
          });
        }

        if (item.receivedDamagedQuantity > 0) {
          await tx.inventoryAuditLog.create({
            data: {
              merchantId,
              variantId: item.variantId,
              quantityDelta: item.receivedDamagedQuantity,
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
