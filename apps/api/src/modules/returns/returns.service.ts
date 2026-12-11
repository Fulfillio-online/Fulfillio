import { Injectable, BadRequestException, NotFoundException, Optional } from '@nestjs/common';
import { ReturnsRepository } from './returns.repository';
import { BillingService } from '../billing/billing.service';
import { QueueService } from '../queue/queue.service';
import { ShippingService } from '../shipping/shipping.service';
import {
  CourierProvider,
  OrderReturnStatus,
  StockMovementReason,
} from '@fulfillio/contracts';

const FINALIZED_RETURN_STATUSES = new Set<string>([
  OrderReturnStatus.RESTOCKED,
  OrderReturnStatus.UNSELLABLE,
  OrderReturnStatus.PARTIAL_RESTOCKED,
]);

const ALLOWED_TRANSIT_STATUSES = new Set<string>([
  OrderReturnStatus.COURIER_ASSIGNED,
  OrderReturnStatus.PICKUP_SCHEDULED,
  OrderReturnStatus.IN_RETURN_TRANSIT,
  OrderReturnStatus.ARRIVED_AT_WAREHOUSE,
]);

@Injectable()
export class ReturnsService {
  private readonly inFlightReturnOrders = new Set<string>();

  constructor(
    private readonly repository: ReturnsRepository,
    private readonly billingService: BillingService,
    @Optional() private readonly queueService?: QueueService,
    @Optional() private readonly shippingService?: ShippingService,
  ) {}

  private async emitReturnWebhook(merchantId: string, order: any, returnRecord: any) {
    if (!this.queueService || !returnRecord) return;
    const status = String(returnRecord.status || '');
    const disposition =
      status === OrderReturnStatus.RESTOCKED
        ? 'RESTOCKED'
        : status === OrderReturnStatus.UNSELLABLE
        ? 'UNSELLABLE'
        : status === OrderReturnStatus.PARTIAL_RESTOCKED
        ? 'PARTIAL_RESTOCKED'
        : null;
    await this.queueService.enqueueWebhook(merchantId, 'order.return_updated', {
      orderId: order.id,
      externalOrderId: order.externalOrderId || null,
      returnStatus: status,
      disposition,
      returnCourier: returnRecord.returnCourier || null,
      returnTrackingCode: returnRecord.returnTrackingCode || null,
      courierStatus: returnRecord.courierStatus || null,
      restockedBin: returnRecord.restockedBin || null,
      restockedQty: returnRecord.restockedQty ?? 0,
      unsellableQty: returnRecord.unsellableQty ?? 0,
      inspectorNote: returnRecord.inspectorNote || null,
      updatedAt: new Date().toISOString(),
    });
  }

  private async resolveOptionalScopedMerchantId(
    merchantIdOrCode?: string,
  ): Promise<{ matched: boolean; resolvedId?: string }> {
    const clean = (merchantIdOrCode || '').trim();
    if (!clean || clean.toUpperCase() === 'ALL') {
      return { matched: true, resolvedId: undefined };
    }
    const resolvedId = await this.repository.resolveMerchantId(clean);
    if (!resolvedId) {
      return { matched: false, resolvedId: undefined };
    }
    return { matched: true, resolvedId };
  }

  async listReturns(merchantIdOrCode?: string) {
    const { matched, resolvedId } = await this.resolveOptionalScopedMerchantId(merchantIdOrCode);
    if (!matched) return [];
    const orders = await this.repository.listReturnedOrders(resolvedId);

    return orders.map((o: any) => {
      const ret = o.orderReturn;
      const legacyAudit = o.legacyQcAudit;
      let returnStatus: OrderReturnStatus;
      let restockedQty = Number(ret?.restockedQty || 0);
      let unsellableQty = Number(ret?.unsellableQty || 0);

      if (ret?.status) {
        returnStatus = ret.status as OrderReturnStatus;
      } else if (legacyAudit) {
        restockedQty = legacyAudit.restockQty || 0;
        unsellableQty = legacyAudit.damagedQty || 0;
        if (restockedQty > 0 && unsellableQty > 0) {
          returnStatus = OrderReturnStatus.PARTIAL_RESTOCKED;
        } else if (unsellableQty > 0) {
          returnStatus = OrderReturnStatus.UNSELLABLE;
        } else {
          returnStatus = OrderReturnStatus.RESTOCKED;
        }
      } else {
        returnStatus = OrderReturnStatus.ARRIVED_AT_WAREHOUSE;
      }

      const seenVariants = new Set<string>();
      let currentStockSnapshot = 0;
      const mappedItems = (o.items || []).map((i: any) => {
        const invList = Array.isArray(i.variant?.inventoryItems) ? i.variant.inventoryItems : [];
        const variantLiveStock = invList.reduce(
          (sum: number, inv: any) => sum + Math.max(0, Number(inv.quantityAvailable) || 0),
          0,
        );
        if (i.variantId && !seenVariants.has(i.variantId)) {
          seenVariants.add(i.variantId);
          currentStockSnapshot += variantLiveStock;
        }
        return {
          variantId: i.variantId,
          sku: i.variant?.sku || i.sku || 'SKU-N/A',
          title: i.variant?.product?.title || i.productTitle || 'Product Item',
          qty: i.quantity,
          price: Number(i.unitPrice),
          liveStock: variantLiveStock,
        };
      });

      return {
        id: o.id,
        externalOrderId: o.externalOrderId || null,
        merchantCode: o.merchant.merchantCode,
        merchantName: o.merchant.businessName,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        city: o.city || 'Dhaka',
        courier: ret?.returnCourier || o.courierProvider || 'STEADFAST',
        originalCourier: o.courierProvider || null,
        returnCourier: ret?.returnCourier || null,
        consignmentId: ret?.returnConsignmentId || o.consignmentId || `CN-${o.id}`,
        trackingCode: ret?.returnTrackingCode || o.trackingCode || `TRK-${o.id}`,
        returnTrackingCode: ret?.returnTrackingCode || null,
        courierStatus: ret?.courierStatus || null,
        returnStatus,
        source: ret?.source || (o.status === 'RETURNED' ? 'COURIER_RTO' : 'MERCHANT_PORTAL'),
        returnReason: ret?.returnReason || 'Courier RTO Return',
        restockedBin: ret?.restockedBin || null,
        restockedQty,
        unsellableQty,
        currentStockSnapshot,
        inspectorNote: ret?.inspectorNote || legacyAudit?.notes || null,
        requestedAt: (ret?.requestedAt || o.createdAt)?.toISOString?.() || null,
        courierAssignedAt: ret?.courierAssignedAt?.toISOString?.() || null,
        arrivedAt: ret?.arrivedAt?.toISOString?.() || null,
        completedAt: ret?.completedAt?.toISOString?.() || null,
        transitHistory: Array.isArray(ret?.transitHistory) ? ret.transitHistory : [],
        totalAmount: Number(o.totalAmount),
        status: o.status,
        returnedAt: (ret?.requestedAt || o.returnedAt || o.updatedAt).toISOString(),
        items: mappedItems,
      };
    });
  }

  async createReturnRequest(input: {
    orderId: string;
    reason?: string;
    source?: string;
    merchantId?: string;
  }) {
    const cleanMerchantScope = input.merchantId?.trim() || undefined;
    const { matched, resolvedId } = await this.resolveOptionalScopedMerchantId(cleanMerchantScope);
    if (cleanMerchantScope && !matched) {
      throw new NotFoundException(`Merchant '${cleanMerchantScope}' not found.`);
    }

    const order = await this.repository.findOrderForReturnWorkflow(input.orderId, resolvedId);
    if (!order) {
      throw new NotFoundException(`Order '${input.orderId}' not found.`);
    }

    const allowedOrderStatuses = ['DISPATCHED', 'DELIVERED', 'PARTIAL_DELIVERED', 'RETURNED'];
    if (!allowedOrderStatuses.includes(String(order.status))) {
      throw new BadRequestException(
        `Cannot create return request for order '${order.id}' in status '${order.status}'.`,
      );
    }

    if (order.orderReturn && FINALIZED_RETURN_STATUSES.has(String(order.orderReturn.status))) {
      throw new BadRequestException(
        `Return for order '${order.id}' has already been completed as '${order.orderReturn.status}'.`,
      );
    }

    const cleanSource = (input.source || (resolvedId ? 'API' : 'MERCHANT_PORTAL')).trim().toUpperCase();
    const cleanReason = (input.reason || '').trim() || 'Customer requested return';
    const nextStatus = order.orderReturn?.status || OrderReturnStatus.RETURN_REQUESTED;

    const record = await this.repository.upsertOrderReturn(order.id, {
      merchantId: order.merchantId,
      status: nextStatus,
      source: order.orderReturn?.source || cleanSource,
      returnReason: cleanReason,
      courierStatus: order.orderReturn?.courierStatus || 'Awaiting warehouse courier assignment',
      transitEntry: {
        status: OrderReturnStatus.RETURN_REQUESTED,
        source: cleanSource,
        message: `Return request submitted (${cleanSource}): ${cleanReason}`,
        timestamp: new Date().toISOString(),
      },
    });

    await this.emitReturnWebhook(order.merchantId, order, record);
    return record || {
      orderId: order.id,
      status: OrderReturnStatus.RETURN_REQUESTED,
      source: cleanSource,
      returnReason: cleanReason,
    };
  }

  async assignReturnCourier(
    orderId: string,
    payload: { courier: CourierProvider; trackingCode?: string; note?: string },
  ) {
    const order = await this.repository.findOrderForReturnWorkflow(orderId);
    if (!order) {
      throw new NotFoundException(`Order '${orderId}' not found.`);
    }
    if (order.orderReturn && FINALIZED_RETURN_STATUSES.has(String(order.orderReturn.status))) {
      throw new BadRequestException(
        `Return for order '${order.id}' is already finalized (${order.orderReturn.status}).`,
      );
    }

    const live = this.shippingService
      ? await this.shippingService.tryCreateLiveReturnRequestForCourier(
          order,
          payload.courier,
          payload.note || order.orderReturn?.returnReason || undefined,
        )
      : { liveBooked: false, message: `Assigned ${payload.courier} in Fulfillio.` };

    const trackingCode =
      payload.trackingCode?.trim() ||
      live.trackingCode ||
      order.orderReturn?.returnTrackingCode ||
      order.trackingCode ||
      null;
    const consignmentId =
      live.consignmentId ||
      order.orderReturn?.returnConsignmentId ||
      order.consignmentId ||
      null;
    const courierStatus = live.liveBooked
      ? live.message
      : payload.note?.trim() || `Assigned to ${payload.courier} for return pickup`;

    const updated = await this.repository.upsertOrderReturn(order.id, {
      merchantId: order.merchantId,
      status: OrderReturnStatus.COURIER_ASSIGNED,
      source: order.orderReturn?.source || 'ADMIN_MANUAL',
      returnReason: order.orderReturn?.returnReason || 'Return pickup assigned',
      returnCourier: payload.courier,
      returnTrackingCode: trackingCode,
      returnConsignmentId: consignmentId,
      courierStatus,
      courierAssignedAt: new Date(),
      transitEntry: {
        status: OrderReturnStatus.COURIER_ASSIGNED,
        courier: payload.courier,
        trackingCode,
        liveBooked: live.liveBooked,
        message: courierStatus,
        timestamp: new Date().toISOString(),
      },
    });

    await this.emitReturnWebhook(order.merchantId, order, updated);
    return {
      ...(updated || { orderId: order.id, status: OrderReturnStatus.COURIER_ASSIGNED }),
      liveBooked: live.liveBooked,
      liveMessage: live.message,
    };
  }

  async updateReturnTransitStatus(
    orderId: string,
    payload: { status: OrderReturnStatus; courierStatus?: string; note?: string },
  ) {
    if (!ALLOWED_TRANSIT_STATUSES.has(String(payload.status))) {
      throw new BadRequestException(
        `Invalid transit status '${payload.status}'. Use QC inspect to finalize as RESTOCKED or UNSELLABLE.`,
      );
    }

    const order = await this.repository.findOrderForReturnWorkflow(orderId);
    if (!order) {
      throw new NotFoundException(`Order '${orderId}' not found.`);
    }
    if (order.orderReturn && FINALIZED_RETURN_STATUSES.has(String(order.orderReturn.status))) {
      throw new BadRequestException(
        `Return for order '${order.id}' is already finalized (${order.orderReturn.status}).`,
      );
    }

    const statusLabel =
      payload.courierStatus?.trim() ||
      payload.note?.trim() ||
      `Return status updated to ${payload.status}`;

    const updated = await this.repository.upsertOrderReturn(order.id, {
      merchantId: order.merchantId,
      status: payload.status,
      source: order.orderReturn?.source || 'ADMIN_MANUAL',
      returnCourier: order.orderReturn?.returnCourier || (order.courierProvider as any) || null,
      returnTrackingCode: order.orderReturn?.returnTrackingCode || order.trackingCode || null,
      returnConsignmentId: order.orderReturn?.returnConsignmentId || order.consignmentId || null,
      courierStatus: statusLabel,
      ...(payload.status === OrderReturnStatus.ARRIVED_AT_WAREHOUSE ? { arrivedAt: new Date() } : {}),
      transitEntry: {
        status: payload.status,
        courier: order.orderReturn?.returnCourier || order.courierProvider || null,
        message: statusLabel,
        timestamp: new Date().toISOString(),
      },
    });

    await this.emitReturnWebhook(order.merchantId, order, updated);
    return updated;
  }

  async listCancelledOrders(merchantIdOrCode?: string) {
    const { matched, resolvedId } = await this.resolveOptionalScopedMerchantId(merchantIdOrCode);
    if (!matched) return [];
    const orders = await this.repository.listCancelledOrders(resolvedId);

    return orders.map((o) => {
      const firstItem = o.items[0];
      const firstVariant = firstItem?.variant;
      const firstInv = firstVariant?.inventoryItems?.[0];
      const attrs = (firstVariant?.attributes as Record<string, any>) || {};
      const totalQty = o.items.reduce((sum, it) => sum + (it.quantity || 1), 0) || 1;
      const totalCurrentStock = (firstVariant?.inventoryItems || []).reduce(
        (sum, inv) => sum + (inv.quantityAvailable || 0),
        0,
      );

      const meta = o.cancelMeta;
      const cancelledDate = meta?.cancelledAt ? new Date(meta.cancelledAt) : o.updatedAt;
      const restockedDate = meta?.restockedAt ? new Date(meta.restockedAt) : null;
      const targetBin =
        meta?.restockedBin ||
        firstInv?.location?.binCode ||
        firstVariant?.defaultBinCode ||
        'A-01-01';

      return {
        id: o.id,
        externalOrderId: o.externalOrderId || null,
        orderId: o.id.startsWith('#') ? o.id : `#${o.id}`,
        merchantCode: o.merchant.merchantCode,
        merchantName: o.merchant.businessName,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        city: o.city || 'Dhaka',
        productTitle:
          firstItem?.productTitle || firstVariant?.product?.title || 'Order Product',
        fullSku: firstItem?.sku || firstVariant?.sku || 'SKU-N/A',
        color: attrs.color || firstItem?.variantLabel?.split('/')[0]?.trim() || '',
        size: attrs.size || firstItem?.variantLabel?.split('/')[1]?.trim() || '',
        qty: totalQty,
        unitPrice: Number(firstItem?.unitPrice ?? 0),
        codAmount: Number(o.codAmount || o.totalAmount || 0),
        targetBin,
        currentStockSnapshot: totalCurrentStock,
        cancelledAt: cancelledDate.toLocaleString('en-GB', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }),
        cancelledAtIso: cancelledDate.toISOString(),
        cancelReason:
          meta?.cancelReason || 'Cancelled from Order Pipeline — Pending Warehouse Restock',
        isRestocked: Boolean(meta?.isRestocked),
        restockedAt: restockedDate
          ? restockedDate.toLocaleString('en-GB', {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })
          : undefined,
        restockedBin: meta?.restockedBin || undefined,
        imageUrl: firstVariant?.imageUrl || firstVariant?.product?.imageUrl || '',
        items: o.items.map((it) => ({
          id: it.id,
          variantId: it.variantId,
          title: it.productTitle || it.variant?.product?.title || 'Product',
          sku: it.sku || it.variant?.sku || 'SKU-N/A',
          qty: it.quantity,
          unitPrice: Number(it.unitPrice),
          bin: it.variant?.defaultBinCode || targetBin,
        })),
      };
    });
  }

  async restockCancelledOrder(orderId: string, binCode: string, notes?: string) {
    return this.repository.restockCancelledOrder(orderId, binCode, notes);
  }

  async listRecoveryLedger(merchantIdOrCode?: string) {
    const { matched, resolvedId } = await this.resolveOptionalScopedMerchantId(merchantIdOrCode);
    if (!matched) return [];
    const logs = await this.repository.listRecoveryLedger(resolvedId);
    if (!logs || logs.length === 0) return [];

    const referenceIds = Array.from(
      new Set(logs.map((l: any) => l.referenceId).filter(Boolean) as string[]),
    );
    const variantIds = Array.from(
      new Set(logs.map((l: any) => l.variantId).filter(Boolean) as string[]),
    );

    const oldestLogDate = logs.reduce(
      (minDate: Date, l: any) => {
        const d = l.createdAt instanceof Date ? l.createdAt : new Date(l.createdAt);
        return d < minDate ? d : minDate;
      },
      logs[0].createdAt instanceof Date ? logs[0].createdAt : new Date(logs[0].createdAt),
    );

    const [ordersMeta, fullAuditHistory] = await Promise.all([
      typeof (this.repository as any).findOrdersMetaByIds === 'function'
        ? (this.repository as any).findOrdersMetaByIds(referenceIds)
        : Promise.resolve([]),
      typeof (this.repository as any).findVariantAuditHistorySince === 'function'
        ? (this.repository as any).findVariantAuditHistorySince(variantIds, oldestLogDate)
        : Promise.resolve([]),
    ]);

    const orderMetaMap = new Map<string, any>(
      (ordersMeta || []).map((o: any) => [o.id, o]),
    );

    // Group live stock & audit timeline per variant so intermediate movements
    // (ORDER_RESERVED, INBOUND_ASN, MANUAL_ADJUSTMENT) reconcile Before -> After accurately.
    const variantLiveTotals = new Map<string, { sellable: number; damaged: number }>();
    for (const log of logs as any[]) {
      if (!log.variantId || variantLiveTotals.has(log.variantId)) continue;
      const invs = Array.isArray(log.variant?.inventoryItems) ? log.variant.inventoryItems : [];
      const sellable = invs.reduce(
        (sum: number, inv: any) => sum + Math.max(0, Number(inv.quantityAvailable) || 0),
        0,
      );
      const damaged = invs.reduce(
        (sum: number, inv: any) => sum + Math.max(0, Number(inv.quantityDamaged) || 0),
        0,
      );
      variantLiveTotals.set(log.variantId, { sellable, damaged });
    }

    const historyByVariant = new Map<string, any[]>();
    const sourceHistory =
      Array.isArray(fullAuditHistory) && fullAuditHistory.length > 0 ? fullAuditHistory : logs;
    for (const entry of sourceHistory as any[]) {
      const vId = entry.variantId || entry.id;
      if (!historyByVariant.has(vId)) historyByVariant.set(vId, []);
      historyByVariant.get(vId)!.push(entry);
    }

    const snapshotByLogId = new Map<
      string,
      {
        sellableBefore: number;
        sellableAfter: number;
        damagedBefore: number;
        damagedAfter: number;
      }
    >();

    for (const [vId, entries] of historyByVariant.entries()) {
      const live = variantLiveTotals.get(vId) || { sellable: 0, damaged: 0 };
      let runningSellable = live.sellable;
      let runningDamaged = live.damaged;

      for (const entry of entries) {
        if (entry.reason === StockMovementReason.DAMAGED_QUARANTINE) {
          const dmgQty = Math.abs(Number(entry.quantityDelta) || 0);
          const sellableAfter = runningSellable;
          const sellableBefore = runningSellable;
          const damagedAfter = runningDamaged;
          const damagedBefore = Math.max(0, runningDamaged - dmgQty);
          snapshotByLogId.set(entry.id, {
            sellableBefore,
            sellableAfter,
            damagedBefore,
            damagedAfter,
          });
          runningDamaged = damagedBefore;
        } else {
          const delta = Number(entry.quantityDelta) || 0;
          const sellableAfter = runningSellable;
          const sellableBefore = Math.max(0, runningSellable - delta);
          const damagedAfter = runningDamaged;
          const damagedBefore = runningDamaged;
          snapshotByLogId.set(entry.id, {
            sellableBefore,
            sellableAfter,
            damagedBefore,
            damagedAfter,
          });
          runningSellable = sellableBefore;
        }
      }
    }

    return logs.map((log: any) => {
      const product = log.variant?.product;
      const merchant = product?.merchant;
      const isDamaged = log.reason === StockMovementReason.DAMAGED_QUARANTINE;
      const absQty = Math.abs(Number(log.quantityDelta) || 0);
      const sellableDelta = isDamaged ? 0 : absQty;
      const damagedDelta = isDamaged ? absQty : 0;

      const live = variantLiveTotals.get(log.variantId) || {
        sellable: (log.variant?.inventoryItems || []).reduce(
          (sum: number, inv: any) => sum + Math.max(0, Number(inv.quantityAvailable) || 0),
          0,
        ),
        damaged: (log.variant?.inventoryItems || []).reduce(
          (sum: number, inv: any) => sum + Math.max(0, Number(inv.quantityDamaged) || 0),
          0,
        ),
      };

      const snap = snapshotByLogId.get(log.id) || {
        sellableBefore: isDamaged ? live.sellable : Math.max(0, live.sellable - sellableDelta),
        sellableAfter: live.sellable,
        damagedBefore: isDamaged ? Math.max(0, live.damaged - damagedDelta) : live.damaged,
        damagedAfter: live.damaged,
      };

      const orderMeta = log.referenceId ? orderMetaMap.get(log.referenceId) : undefined;
      const internalOrderId = orderMeta?.id || log.referenceId || null;
      const externalOrderId = orderMeta?.externalOrderId || null;
      const displayRef = externalOrderId || internalOrderId;
      const orderId = displayRef
        ? displayRef.startsWith('#')
          ? displayRef
          : `#${displayRef}`
        : '—';

      const noteBinMatch =
        typeof log.notes === 'string' ? log.notes.match(/Bin\s+([A-Z0-9-]+)/i)?.[1] : null;
      const sellableBinFromInv = (log.variant?.inventoryItems || []).find(
        (inv: any) => !inv.location?.isDamaged && inv.location?.binCode,
      )?.location?.binCode;
      const binCode = isDamaged
        ? 'DAMAGED / UNSELLABLE'
        : orderMeta?.orderReturn?.restockedBin ||
          orderMeta?.restockedBin ||
          noteBinMatch ||
          sellableBinFromInv ||
          log.variant?.defaultBinCode ||
          'A-01-01';

      return {
        id: log.id,
        timestamp: log.createdAt.toLocaleString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        sourceType:
          log.reason === StockMovementReason.ORDER_CANCELLED
            ? 'ORDER_CANCELLED'
            : isDamaged
            ? 'DAMAGED_QUARANTINE'
            : 'COURIER_RETURN',
        internalOrderId,
        externalOrderId,
        orderId,
        merchantCode: merchant?.merchantCode || '—',
        merchantName: merchant?.businessName || 'Merchant',
        productTitle: product?.title || 'Product',
        fullSku: log.variant?.sku || 'SKU-N/A',
        qty: absQty,
        sellableDelta,
        damagedDelta,
        previousStock: snap.sellableBefore,
        newStock: snap.sellableAfter,
        liveSellableStock: live.sellable,
        liveDamagedStock: live.damaged,
        previousDamagedStock: snap.damagedBefore,
        newDamagedStock: snap.damagedAfter,
        binCode,
        operatorName: 'Warehouse Admin',
        notes: log.notes || 'Stock recovery logged in database',
      };
    });
  }

  async listWarehouseBins() {
    return this.repository.listWarehouseBins();
  }

  async getReturnStats(merchantIdOrCode?: string) {
    const { matched, resolvedId } = await this.resolveOptionalScopedMerchantId(merchantIdOrCode);
    if (!matched) {
      return {
        totalReturnedOrders: 0,
        totalCancelledOrders: 0,
        totalDispatchedOrders: 0,
        totalRestockedUnits: 0,
        totalQuarantineUnits: 0,
        returnRate: 0,
      };
    }
    return this.repository.getReturnAuditStats(resolvedId);
  }

  async processInboundRTO(orderId: string, isUndamaged: boolean, reasonNotes?: string) {
    const { order: stateOrder, alreadyProcessed } =
      await this.repository.findOrderReturnProcessingState(orderId);
    if (alreadyProcessed) {
      throw new BadRequestException(
        `Return stock for order '${orderId}' has already been processed.`,
      );
    }

    const disallowedRtoStatuses = ['CANCELLED', 'ON_HOLD_STOCK', 'PENDING'];
    if (disallowedRtoStatuses.includes(String(stateOrder.status))) {
      throw new BadRequestException(
        `Cannot process inbound RTO for order '${orderId}' in status '${stateOrder.status}'.`,
      );
    }

    if (this.inFlightReturnOrders.has(stateOrder.id)) {
      throw new BadRequestException(
        `Return intake for order '${stateOrder.id}' is already in progress.`,
      );
    }
    this.inFlightReturnOrders.add(stateOrder.id);

    try {
      const order = await this.repository.runInTransaction(async (tx) => {
        const markedOrder = await this.repository.markOrderReturned(stateOrder.id, tx, {
          expectedPriorStatus: String(stateOrder.status),
        });
        const shouldReleaseReserved = [
          'ALLOCATED',
          'PICKING',
          'PACKED',
          'ON_HOLD_FRAUD',
        ].includes((markedOrder as any).previousStatus || '');

        for (const item of markedOrder.items) {
          if (!item.variantId) continue;
          await this.repository.restockOrQuarantineVariant(
            markedOrder.merchantId,
            markedOrder.id,
            item.variantId,
            item.quantity,
            isUndamaged,
            reasonNotes,
            shouldReleaseReserved,
            tx,
          );
        }

        return markedOrder;
      });

      const finalStatus = isUndamaged
        ? OrderReturnStatus.RESTOCKED
        : OrderReturnStatus.UNSELLABLE;
      const totalUnits = (order.items || []).reduce(
        (sum: number, it: any) => sum + Math.max(0, Number(it.quantity) || 0),
        0,
      );
      let recordedReturn: any = null;
      if (typeof (this.repository as any).upsertOrderReturn === 'function') {
        recordedReturn = await (this.repository as any).upsertOrderReturn(order.id, {
          merchantId: order.merchantId,
          status: finalStatus,
          restockedBin: isUndamaged ? 'A-01-01' : null,
          restockedQty: isUndamaged ? totalUnits : 0,
          unsellableQty: isUndamaged ? 0 : totalUnits,
          inspectorNote: reasonNotes || null,
          completedAt: new Date(),
          transitEntry: {
            status: finalStatus,
            message: isUndamaged
              ? `Restocked ${totalUnits} pcs to warehouse bin`
              : `Marked ${totalUnits} pcs as Unsellable / Damaged`,
            timestamp: new Date().toISOString(),
          },
        });
      }

      try {
        await this.billingService.reverseOrderEarning(
          order.id,
          reasonNotes || 'Customer returned product (RTO intake) — earning refunded',
        );
      } catch (err: any) {
        console.warn('[ReturnsService] Billing earning reversal notice:', err?.message || err);
      }

      await this.emitReturnWebhook(order.merchantId, order, recordedReturn);

      return {
        orderId: order.id,
        status: 'RETURNED',
        returnStatus: finalStatus,
        restockedToSellable: isUndamaged,
        routedToDamagedQuarantine: !isUndamaged,
        processedAt: new Date().toISOString(),
      };
    } finally {
      this.inFlightReturnOrders.delete(stateOrder.id);
    }
  }

  async processDetailedQc(
    orderId: string,
    decisions: Array<{
      variantId: string;
      restockGoodQty?: number;
      quarantineDamageQty?: number;
      restockQty?: number;
      damagedQty?: number;
      notes?: string;
    }>,
    binCode?: string,
  ) {
    if (!Array.isArray(decisions) || decisions.length === 0) {
      throw new BadRequestException('Provide at least one QC decision item.');
    }

    const { order: stateOrder, alreadyProcessed } =
      await this.repository.findOrderReturnProcessingState(orderId);
    if (alreadyProcessed) {
      throw new BadRequestException(
        `Return stock for order '${orderId}' has already been processed.`,
      );
    }

    const disallowedRtoStatuses = ['CANCELLED', 'ON_HOLD_STOCK', 'PENDING'];
    if (disallowedRtoStatuses.includes(String(stateOrder.status))) {
      throw new BadRequestException(
        `Cannot process return QC for order '${orderId}' in status '${stateOrder.status}'.`,
      );
    }

    // Build expected quantity map per variantId from order.items to prevent phantom restocking
    const allowedQtyByVariant = new Map<string, number>();
    for (const item of stateOrder.items || []) {
      if (!item.variantId) continue;
      allowedQtyByVariant.set(
        item.variantId,
        (allowedQtyByVariant.get(item.variantId) || 0) + Math.max(0, Number(item.quantity) || 0),
      );
    }

    const requestedQtyByVariant = new Map<string, number>();
    let totalGoodQty = 0;
    let totalDamagedQty = 0;
    for (const d of decisions) {
      const goodQty = Math.round(Number(d?.restockGoodQty ?? d?.restockQty) || 0);
      const dmgQty = Math.round(Number(d?.quarantineDamageQty ?? d?.damagedQty) || 0);
      if (goodQty < 0 || dmgQty < 0) {
        throw new BadRequestException('QC quantities cannot be negative.');
      }
      if (!d?.variantId || !allowedQtyByVariant.has(d.variantId)) {
        throw new BadRequestException(
          `Variant '${d?.variantId || ''}' does not belong to order '${stateOrder.id}'.`,
        );
      }
      const cumulative = (requestedQtyByVariant.get(d.variantId) || 0) + goodQty + dmgQty;
      const maxAllowed = allowedQtyByVariant.get(d.variantId) || 0;
      if (cumulative > maxAllowed) {
        throw new BadRequestException(
          `QC quantities for variant '${d.variantId}' (${cumulative}) exceed ordered quantity (${maxAllowed}).`,
        );
      }
      requestedQtyByVariant.set(d.variantId, cumulative);
      totalGoodQty += goodQty;
      totalDamagedQty += dmgQty;
    }

    if (totalGoodQty + totalDamagedQty <= 0) {
      throw new BadRequestException('Provide at least one unit to restock or mark unsellable.');
    }

    const finalReturnStatus =
      totalGoodQty > 0 && totalDamagedQty > 0
        ? OrderReturnStatus.PARTIAL_RESTOCKED
        : totalGoodQty > 0
        ? OrderReturnStatus.RESTOCKED
        : OrderReturnStatus.UNSELLABLE;

    const cleanBinCode = totalGoodQty > 0 ? (binCode || 'A-01-01').trim().toUpperCase() : null;
    const summaryNote =
      decisions.find((d) => d.notes && d.notes.trim())?.notes?.trim() ||
      (finalReturnStatus === OrderReturnStatus.RESTOCKED
        ? `Restocked ${totalGoodQty} pcs into Bin ${cleanBinCode}`
        : finalReturnStatus === OrderReturnStatus.UNSELLABLE
        ? `Marked ${totalDamagedQty} pcs as Unsellable (Damaged — not restocked)`
        : `Partial QC: ${totalGoodQty} pcs Restocked to Bin ${cleanBinCode}, ${totalDamagedQty} pcs Unsellable`);

    if (this.inFlightReturnOrders.has(stateOrder.id)) {
      throw new BadRequestException(
        `Return QC for order '${stateOrder.id}' is already in progress.`,
      );
    }
    this.inFlightReturnOrders.add(stateOrder.id);

    try {
      const { markedOrder, recordedReturn } = await this.repository.runInTransaction(async (tx) => {
        const markedOrder = await this.repository.markOrderReturned(stateOrder.id, tx, {
          expectedPriorStatus: String(stateOrder.status),
        });
        const shouldReleaseReserved = [
          'ALLOCATED',
          'PICKING',
          'PACKED',
          'ON_HOLD_FRAUD',
        ].includes((markedOrder as any).previousStatus || '');

        for (const d of decisions) {
          const goodQty = Math.round(Number(d.restockGoodQty ?? d.restockQty) || 0);
          const dmgQty = Math.round(Number(d.quarantineDamageQty ?? d.damagedQty) || 0);
          if (goodQty > 0) {
            await this.repository.restockOrQuarantineVariant(
              markedOrder.merchantId,
              markedOrder.id,
              d.variantId,
              goodQty,
              true,
              d.notes || `QC Passed: Restocked to Bin ${cleanBinCode}`,
              shouldReleaseReserved,
              tx,
              cleanBinCode || undefined,
            );
          }
          if (dmgQty > 0) {
            await this.repository.restockOrQuarantineVariant(
              markedOrder.merchantId,
              markedOrder.id,
              d.variantId,
              dmgQty,
              false,
              d.notes || 'QC Failed: Unsellable / Damaged (Do Not Restock)',
              shouldReleaseReserved,
              tx,
            );
          }
        }

        let recordedReturn: any = null;
        if (typeof (this.repository as any).upsertOrderReturn === 'function') {
          recordedReturn = await (this.repository as any).upsertOrderReturn(
            markedOrder.id,
            {
              merchantId: markedOrder.merchantId,
              status: finalReturnStatus,
              restockedBin: cleanBinCode,
              restockedQty: totalGoodQty,
              unsellableQty: totalDamagedQty,
              inspectorNote: summaryNote,
              courierStatus:
                finalReturnStatus === OrderReturnStatus.RESTOCKED
                  ? 'Restocked to Warehouse'
                  : finalReturnStatus === OrderReturnStatus.UNSELLABLE
                  ? 'Unsellable (Damaged)'
                  : 'Partial Restocked / Unsellable',
              completedAt: new Date(),
              transitEntry: {
                status: finalReturnStatus,
                restockedBin: cleanBinCode,
                restockedQty: totalGoodQty,
                unsellableQty: totalDamagedQty,
                message: summaryNote,
                timestamp: new Date().toISOString(),
              },
            },
            tx,
          );
        }

        return { markedOrder, recordedReturn };
      });

      try {
        await this.billingService.reverseOrderEarning(
          markedOrder.id,
          'Customer return QC processed — earning refunded',
        );
      } catch (err: any) {
        console.warn('[ReturnsService] Billing earning reversal notice:', err?.message || err);
      }

      await this.emitReturnWebhook(markedOrder.merchantId, markedOrder, recordedReturn);

      return {
        orderId: markedOrder.id,
        status: 'RETURNED',
        returnStatus: finalReturnStatus,
        restockedQty: totalGoodQty,
        unsellableQty: totalDamagedQty,
        restockedBin: cleanBinCode,
        qcCompleted: true,
        processedAt: new Date().toISOString(),
      };
    } finally {
      this.inFlightReturnOrders.delete(stateOrder.id);
    }
  }
}
