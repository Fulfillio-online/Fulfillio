import { Injectable, BadRequestException } from '@nestjs/common';
import { ReturnsRepository } from './returns.repository';
import { BillingService } from '../billing/billing.service';
import { StockMovementReason } from '@fulfillio/contracts';

@Injectable()
export class ReturnsService {
  private readonly inFlightReturnOrders = new Set<string>();

  constructor(
    private readonly repository: ReturnsRepository,
    private readonly billingService: BillingService,
  ) {}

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

    return orders.map((o) => ({
      id: o.id,
      externalOrderId: o.externalOrderId || null,
      merchantCode: o.merchant.merchantCode,
      merchantName: o.merchant.businessName,
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      city: o.city || 'Dhaka',
      courier: o.courierProvider || 'STEADFAST',
      consignmentId: o.consignmentId || `CN-${o.id}`,
      trackingCode: o.trackingCode || `TRK-${o.id}`,
      totalAmount: Number(o.totalAmount),
      status: o.status,
      returnedAt: o.updatedAt.toISOString(),
      items: o.items.map((i) => ({
        variantId: i.variantId,
        sku: i.variant?.sku || i.sku || 'SKU-N/A',
        title: i.variant?.product?.title || i.productTitle || 'Product Item',
        qty: i.quantity,
        price: Number(i.unitPrice),
      })),
    }));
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

    const runningVariantStock = new Map<string, number>();

    return logs.map((log) => {
      const product = log.variant?.product;
      const merchant = product?.merchant;
      const binCode =
        log.variant?.inventoryItems?.[0]?.location?.binCode ||
        log.variant?.defaultBinCode ||
        'A-01-01';
      const liveTotalStock = (log.variant?.inventoryItems || []).reduce(
        (sum, inv) => sum + (inv.quantityAvailable || 0),
        0,
      );

      const vKey = log.variantId || log.id;
      const newStock = runningVariantStock.has(vKey)
        ? runningVariantStock.get(vKey)!
        : liveTotalStock;
      const deltaAppliedToSellable =
        log.reason === StockMovementReason.DAMAGED_QUARANTINE ? 0 : log.quantityDelta;
      const previousStock = Math.max(0, newStock - deltaAppliedToSellable);
      runningVariantStock.set(vKey, previousStock);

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
            : log.reason === StockMovementReason.DAMAGED_QUARANTINE
            ? 'DAMAGED_QUARANTINE'
            : 'COURIER_RETURN',
        orderId: log.referenceId
          ? log.referenceId.startsWith('#')
            ? log.referenceId
            : `#${log.referenceId}`
          : '—',
        merchantCode: merchant?.merchantCode || '—',
        merchantName: merchant?.businessName || 'Merchant',
        productTitle: product?.title || 'Product',
        fullSku: log.variant?.sku || 'SKU-N/A',
        qty: Math.abs(log.quantityDelta),
        previousStock,
        newStock,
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

      try {
        await this.billingService.reverseOrderEarning(
          order.id,
          reasonNotes || 'Customer returned product (RTO intake) — earning refunded',
        );
      } catch (err: any) {
        console.warn('[ReturnsService] Billing earning reversal notice:', err?.message || err);
      }

      return {
        orderId: order.id,
        status: 'RETURNED',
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
    }

    if (this.inFlightReturnOrders.has(stateOrder.id)) {
      throw new BadRequestException(
        `Return QC for order '${stateOrder.id}' is already in progress.`,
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
              d.notes || 'QC Passed: Restocked to shelf',
              shouldReleaseReserved,
              tx,
            );
          }
          if (dmgQty > 0) {
            await this.repository.restockOrQuarantineVariant(
              markedOrder.merchantId,
              markedOrder.id,
              d.variantId,
              dmgQty,
              false,
              d.notes || 'QC Failed: Routed to Quarantine Bin',
              shouldReleaseReserved,
              tx,
            );
          }
        }

        return markedOrder;
      });

      try {
        await this.billingService.reverseOrderEarning(
          order.id,
          'Customer return QC processed — earning refunded',
        );
      } catch (err: any) {
        console.warn('[ReturnsService] Billing earning reversal notice:', err?.message || err);
      }

      return {
        orderId: order.id,
        status: 'RETURNED',
        qcCompleted: true,
        processedAt: new Date().toISOString(),
      };
    } finally {
      this.inFlightReturnOrders.delete(stateOrder.id);
    }
  }
}
