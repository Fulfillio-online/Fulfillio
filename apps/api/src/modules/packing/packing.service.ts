import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MemoEngineService } from '../memo-engine/memo-engine.service';
import { QueueService } from '../queue/queue.service';
import { OrderStatus, PACKAGING_COSTS, PackagingType } from '@fulfillio/contracts';

@Injectable()
export class PackingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly memoEngine: MemoEngineService,
    private readonly queueService: QueueService,
  ) {}

  /**
   * Fetch active packing queue for warehouse packing station
   */
  async getPackingQueue(merchantId?: string) {
    const orders = await this.prisma.order.findMany({
      where: {
        ...(merchantId ? { merchantId } : {}),
        status: { in: [OrderStatus.PICKING, OrderStatus.PACKED, OrderStatus.ALLOCATED] },
      },
      include: {
        merchant: {
          select: {
            merchantCode: true,
            businessName: true,
            phone: true,
            location: true,
          },
        },
        items: {
          include: {
            variant: {
              include: {
                product: {
                  select: {
                    title: true,
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 250,
    });

    return orders.map((o) => ({
      id: o.id,
      merchantCode: o.merchant.merchantCode,
      merchantName: o.merchant.businessName,
      memoCode: o.memoCode || 'MEMO-DEFAULT',
      resellerName: o.merchant.businessName,
      resellerPhone: o.merchant.phone || '',
      resellerAddress: o.merchant.location || '',
      brandColor: '#059669',
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      customerAddress: o.customerAddress,
      city: o.city || 'Dhaka',
      courier: o.courierProvider || 'STEADFAST',
      consignmentId: o.consignmentId || `CN-${o.id}`,
      trackingCode: o.trackingCode || `TRK-STE-${o.id}`,
      packagingType: o.packagingType || 'POLY_SMALL',
      codAmount: Number(o.codAmount),
      status: o.status === OrderStatus.PACKED ? 'PACKED' : 'READY_TO_PACK',
      packedAt: o.memoPrintedAt
        ? o.memoPrintedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : undefined,
      pickedRack: o.items[0]?.variant?.defaultBinCode || 'Unassigned',
      items: o.items.map((i) => ({
        sku: i.variant?.sku || i.sku || 'SKU-N/A',
        title: i.variant?.product?.title || i.productTitle || 'Order Item',
        color: (i.variant?.attributes as any)?.color || 'Standard',
        size: (i.variant?.attributes as any)?.size || 'STD',
        qty: i.quantity,
        price: Number(i.unitPrice),
      })),
    }));
  }

  /**
   * Batch mark orders as packed after 4x6" thermal invoice print
   */
  async batchPrintAndMarkPacked(
    orderIds: string[],
    packagingType?: string,
    actor?: { staffId?: string | null; staffCode?: string | null; staffName?: string | null },
  ) {
    const uniqueOrderIds = Array.from(
      new Set((orderIds || []).map((id) => String(id || '').trim()).filter(Boolean)),
    );
    if (uniqueOrderIds.length === 0) {
      throw new BadRequestException('Select at least one order to print and pack.');
    }

    const now = new Date();
    const resolvedPackagingType =
      packagingType && Object.values(PackagingType).includes(packagingType as PackagingType)
        ? (packagingType as PackagingType)
        : undefined;
    const resolvedPackagingCost = resolvedPackagingType
      ? PACKAGING_COSTS[resolvedPackagingType]
      : undefined;

    let validStaffId: string | null = null;
    if (actor?.staffId) {
      const staffRow = await this.prisma.user
        .findUnique({ where: { id: actor.staffId }, select: { id: true } })
        .catch(() => null);
      validStaffId = staffRow?.id || null;
    }

    const runInTx = async (tx: any) => {
      const orders = await tx.order.findMany({
        where: { id: { in: uniqueOrderIds } },
        select: {
          id: true,
          status: true,
          isMemoPrinted: true,
          memoPrintedAt: true,
          merchantId: true,
          memoCode: true,
        },
      });

      const foundMap = new Map<string, any>(orders.map((o: any) => [o.id, o]));
      const missingIds = uniqueOrderIds.filter((id) => !foundMap.has(id));
      if (missingIds.length > 0) {
        throw new NotFoundException(`Order(s) not found: ${missingIds.join(', ')}`);
      }

      const packableStatuses = new Set<string>([
        OrderStatus.ALLOCATED,
        OrderStatus.PICKING,
        OrderStatus.PACKED,
      ]);
      const nonPackable = orders.filter((o: any) => !packableStatuses.has(String(o.status)));
      if (nonPackable.length > 0) {
        throw new BadRequestException(
          `Cannot print & pack order(s) in non-packable status: ${nonPackable
            .map((o: any) => `${o.id} (${o.status})`)
            .join(', ')}`,
        );
      }

      const alreadyPrinted = orders.filter(
        (o: any) => o.memoPrintedAt !== null || o.isMemoPrinted === true,
      );
      if (alreadyPrinted.length > 0) {
        throw new BadRequestException(
          `Double-Print Prevention Lock: ${alreadyPrinted.length} order(s) have already been printed!`,
        );
      }

      const updateResult = await tx.order.updateMany({
        where: {
          id: { in: uniqueOrderIds },
          memoPrintedAt: null,
          status: { in: [OrderStatus.ALLOCATED, OrderStatus.PICKING, OrderStatus.PACKED] },
        },
        data: {
          status: OrderStatus.PACKED,
          isMemoPrinted: true,
          memoPrintedAt: now,
          ...(resolvedPackagingType
            ? { packagingType: resolvedPackagingType, packagingCost: resolvedPackagingCost }
            : {}),
          ...(actor?.staffName
            ? {
                packedByStaffId: validStaffId,
                packedByStaffName: actor.staffName,
                packedAt: now,
                ...(validStaffId ? { lastHandledByStaffId: validStaffId } : {}),
                lastHandledAt: now,
              }
            : {}),
        },
      });

      if (updateResult.count !== uniqueOrderIds.length) {
        throw new BadRequestException(
          'Double-Print Prevention Lock: One or more orders were already printed or changed status concurrently.',
        );
      }

      if (actor?.staffName && typeof tx.orderStaffActivity?.create === 'function') {
        for (const order of orders) {
          await tx.orderStaffActivity
            .create({
              data: {
                orderId: order.id,
                staffId: validStaffId,
                staffCode: actor.staffCode || null,
                staffName: actor.staffName,
                action: 'PACKED_AND_PRINTED',
                fromStage: order.status,
                toStage: OrderStatus.PACKED,
                notes: '4x6" Thermal Memo printed & parcel sealed',
              },
            })
            .catch(() => {});
        }
      }

      return { orders, printedCount: updateResult.count };
    };

    const { orders, printedCount } =
      typeof (this.prisma as any)?.$transaction === 'function'
        ? await this.prisma.$transaction(async (tx) => runInTx(tx))
        : await runInTx(this.prisma);

    // Enqueue background webhook notifications for validated updated orders
    for (const order of orders) {
      await this.queueService.enqueueWebhook(order.merchantId, 'order.packed', {
        orderId: order.id,
        memoCode: order.memoCode,
        packedAt: now.toISOString(),
      });
    }

    return {
      success: true,
      printedCount,
      orderIds: uniqueOrderIds,
      packedAt: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
  }

  /**
   * Fetch single order and items for packing station verification
   */
  async getOrderForPacking(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            variant: {
              include: {
                product: {
                  select: {
                    id: true,
                    title: true,
                    baseSku: true,
                    imageUrl: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!order) {
      throw new NotFoundException(`Order '${orderId}' not found.`);
    }
    return order;
  }

  /**
   * Scan barcode of an item at the packing station for an active order
   */
  async verifyItemBarcode(
    orderId: string,
    scannedBarcode: string,
    actor?: { staffId?: string | null; staffCode?: string | null; staffName?: string | null },
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            variant: true,
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException(`Order '${orderId}' not found.`);
    }

    if (order.status !== OrderStatus.PICKING && order.status !== OrderStatus.ALLOCATED) {
      throw new BadRequestException(`Order '${orderId}' is not ready for packing (Current status: ${order.status}).`);
    }

    // Find matching unverified item (null-safe on nullable OrderItem.variant)
    const matchingItem = order.items.find(
      (item) =>
        ((item.variant?.barcode && item.variant.barcode === scannedBarcode) ||
          (item.variant?.sku && item.variant.sku === scannedBarcode) ||
          (item.sku && item.sku === scannedBarcode)) &&
        !item.isVerifiedAtPacking,
    );

    if (!matchingItem) {
      throw new BadRequestException(
        `Barcode '${scannedBarcode}' does not match any pending unverified items in order '${orderId}'.`,
      );
    }

    // Mark item verified
    await this.prisma.orderItem.update({
      where: { id: matchingItem.id },
      data: { isVerifiedAtPacking: true },
    });

    // Check if all items in order are now verified
    const remainingUnverified = await this.prisma.orderItem.count({
      where: {
        orderId,
        isVerifiedAtPacking: false,
      },
    });

    const isPackingComplete = remainingUnverified === 0;

    let compiledInvoice = null;

    if (isPackingComplete) {
      const now = new Date();
      let validStaffId: string | null = null;
      if (actor?.staffId) {
        const staffRow = await this.prisma.user
          .findUnique({ where: { id: actor.staffId }, select: { id: true } })
          .catch(() => null);
        validStaffId = staffRow?.id || null;
      }

      // Transition order status to PACKED
      await this.prisma.order.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.PACKED,
          isMemoPrinted: true,
          memoPrintedAt: now,
          ...(actor?.staffName
            ? {
                packedByStaffId: validStaffId,
                packedByStaffName: actor.staffName,
                packedAt: now,
                ...(validStaffId ? { lastHandledByStaffId: validStaffId } : {}),
                lastHandledAt: now,
              }
            : {}),
        },
      });

      if (actor?.staffName) {
        await this.prisma.orderStaffActivity
          .create({
            data: {
              orderId,
              staffId: validStaffId,
              staffCode: actor.staffCode || null,
              staffName: actor.staffName,
              action: 'PACKED_AND_PRINTED',
              fromStage: order.status,
              toStage: OrderStatus.PACKED,
              notes: 'All order items barcode-verified & packed',
            },
          })
          .catch(() => {});
      }

      // Auto-compile invoice using the order's Memo Code
      compiledInvoice = await this.memoEngine.compileInvoice(orderId);

      // Enqueue background PDF generation job & webhook
      await this.queueService.enqueuePdfGeneration(orderId, order.memoCode || 'MEMO-DEFAULT');
      await this.queueService.enqueueWebhook(order.merchantId, 'order.packed', {
        orderId,
        memoCode: order.memoCode,
        packedAt: now.toISOString(),
      });
    }

    return {
      orderId,
      verifiedItemId: matchingItem.id,
      verifiedSku: matchingItem.variant?.sku || matchingItem.sku || 'SKU-N/A',
      remainingItemsCount: remainingUnverified,
      isPackingComplete,
      compiledInvoice,
    };
  }
}
