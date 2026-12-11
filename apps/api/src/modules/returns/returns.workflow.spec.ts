import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CourierProvider, OrderReturnStatus, StockMovementReason } from '@fulfillio/contracts';
import { ReturnsRepository } from './returns.repository';
import { ReturnsService } from './returns.service';

function createWorkflowHarness() {
  const orders: Array<Record<string, any>> = [
    {
      id: 'ord-107',
      externalOrderId: 'SUP-107-1001',
      merchantId: 'mrc-107',
      status: 'DELIVERED',
      courierProvider: 'STEADFAST',
      trackingCode: 'TRK-FWD-107',
      consignmentId: 'CNS-FWD-107',
      totalAmount: 1500,
      merchant: { id: 'mrc-107', merchantCode: 'MC-107', businessName: 'Supplyro 107' },
      items: [
        {
          id: 'oi-1',
          variantId: 'var-107',
          sku: 'MC-107-TEE-BLK',
          productTitle: 'Black Tee',
          quantity: 2,
          unitPrice: 750,
          variant: {
            id: 'var-107',
            sku: 'MC-107-TEE-BLK',
            product: { id: 'prd-107', title: 'Black Tee' },
            inventoryItems: [],
          },
        },
      ],
    },
    {
      id: 'ord-pending',
      externalOrderId: 'SUP-107-PEND',
      merchantId: 'mrc-107',
      status: 'PENDING',
      courierProvider: null,
      totalAmount: 500,
      merchant: { id: 'mrc-107', merchantCode: 'MC-107', businessName: 'Supplyro 107' },
      items: [],
    },
  ];

  const orderReturns = new Map<string, Record<string, any>>();
  const invItems: Array<Record<string, any>> = [
    {
      id: 'inv-a01',
      variantId: 'var-107',
      locationId: 'loc-a01',
      quantityAvailable: 5,
      quantityReserved: 0,
      quantityDamaged: 0,
      location: { id: 'loc-a01', binCode: 'A-01-01', isDamaged: false },
    },
  ];
  const locations: Array<Record<string, any>> = [
    { id: 'loc-a01', binCode: 'A-01-01', isDamaged: false },
  ];
  const auditLogs: Array<Record<string, any>> = [];
  const emittedWebhooks: Array<{ merchantId: string; event: string; payload: any }> = [];

  const merchants: Array<Record<string, any>> = [
    { id: 'mrc-101', merchantCode: 'MC-101', businessName: 'Store 101' },
    { id: 'mrc-107', merchantCode: 'MC-107', businessName: 'Supplyro 107' },
  ];

  const mockPrisma: any = {
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(mockPrisma),
    merchant: {
      findFirst: async ({ where }: any) =>
        merchants.find((m) =>
          Array.isArray(where?.OR)
            ? where.OR.some(
                (c: any) =>
                  (c.id && m.id === c.id) || (c.merchantCode && m.merchantCode === c.merchantCode),
              )
            : false,
        ) || null,
    },
    order: {
      findFirst: async ({ where }: any) => {
        const match = orders.find((o) => {
          if (where?.merchantId && o.merchantId !== where.merchantId) return false;
          if (Array.isArray(where?.OR)) {
            return where.OR.some(
              (c: any) =>
                (c.id && o.id === c.id) || (c.externalOrderId && o.externalOrderId === c.externalOrderId),
            );
          }
          return true;
        });
        if (!match) return null;
        return { ...match, orderReturn: orderReturns.get(match.id) || null };
      },
      update: async ({ where, data }: any) => {
        const match = orders.find((o) => o.id === where.id)!;
        Object.assign(match, data);
        return { ...match, orderReturn: orderReturns.get(match.id) || null };
      },
      findMany: async ({ where }: any) => {
        const idSet = new Set(where?.id?.in || []);
        return orders
          .filter((o) => idSet.has(o.id))
          .map((o) => ({
            id: o.id,
            externalOrderId: o.externalOrderId || null,
            restockedBin: o.restockedBin || null,
            orderReturn: orderReturns.get(o.id) || null,
          }));
      },
    },
    orderReturn: {
      findUnique: async ({ where }: any) => orderReturns.get(where.orderId) || null,
      upsert: async ({ where, create, update }: any) => {
        const existing = orderReturns.get(where.orderId);
        const saved = existing
          ? { ...existing, ...update, updatedAt: new Date() }
          : { id: `ret-${orderReturns.size + 1}`, ...create, requestedAt: new Date(), updatedAt: new Date() };
        orderReturns.set(where.orderId, saved);
        return saved;
      },
    },
    inventoryLocation: {
      upsert: async ({ where, create }: any) => {
        let loc = locations.find((l) => l.binCode === where.binCode);
        if (!loc) {
          loc = { id: `loc-${locations.length + 1}`, ...create };
          locations.push(loc);
        }
        return loc;
      },
    },
    inventoryItem: {
      findMany: async ({ where }: any) => invItems.filter((it) => it.variantId === where.variantId),
      update: async ({ where, data }: any) => {
        const row = invItems.find((it) => it.id === where.id)!;
        if (data.quantityAvailable?.increment) row.quantityAvailable += data.quantityAvailable.increment;
        if (data.quantityDamaged?.increment) row.quantityDamaged += data.quantityDamaged.increment;
        return row;
      },
      upsert: async ({ where, update, create }: any) => {
        let row = invItems.find(
          (it) =>
            it.variantId === where.variantId_locationId.variantId &&
            it.locationId === where.variantId_locationId.locationId,
        );
        if (row) {
          if (update.quantityAvailable?.increment) row.quantityAvailable += update.quantityAvailable.increment;
        } else {
          const loc = locations.find((l) => l.id === create.locationId);
          row = { id: `inv-${invItems.length + 1}`, ...create, location: loc };
          invItems.push(row);
        }
        return row;
      },
    },
    productVariant: {
      findUnique: async () => null,
    },
    inventoryAuditLog: {
      findFirst: async ({ where }: any) =>
        auditLogs.find(
          (l) => l.referenceId === where.referenceId && where.reason?.in?.includes(l.reason),
        ) || null,
      findMany: async ({ where }: any) => {
        let rows = [...auditLogs];
        if (where?.reason?.in) {
          rows = rows.filter((l) => where.reason.in.includes(l.reason));
        }
        if (where?.variantId?.in) {
          rows = rows.filter((l) => where.variantId.in.includes(l.variantId));
        }
        if (where?.createdAt?.gte) {
          const minTime = new Date(where.createdAt.gte).getTime();
          rows = rows.filter((l) => new Date(l.createdAt).getTime() >= minTime);
        }
        rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        return rows.map((l) => ({
          ...l,
          variant: {
            id: 'var-107',
            sku: 'MC-107-TEE-BLK',
            defaultBinCode: 'A-01-01',
            product: { title: 'Black Tee', merchant: merchants[1] },
            inventoryItems: invItems,
          },
        }));
      },
      create: async ({ data }: any) => {
        const entry = {
          id: `log-${auditLogs.length + 1}`,
          ...data,
          createdAt: data.createdAt || new Date(),
        };
        auditLogs.push(entry);
        return entry;
      },
    },
  };

  const mockQueueService: any = {
    enqueueWebhook: async (merchantId: string, event: string, payload: any) => {
      emittedWebhooks.push({ merchantId, event, payload });
      return { id: `wh-${emittedWebhooks.length}` };
    },
  };

  let liveBookingShouldSucceed = true;
  const mockShippingService: any = {
    tryCreateLiveReturnRequestForCourier: async (_order: any, provider: CourierProvider) => {
      if (liveBookingShouldSucceed) {
        return {
          liveBooked: true,
          consignmentId: 'CNS-RET-LIVE-99',
          trackingCode: 'TRK-RET-LIVE-99',
          returnRequestId: 'REQ-99',
          message: `Live return request #REQ-99 submitted to ${provider}.`,
        };
      }
      return {
        liveBooked: false,
        message: `${provider} is not CONNECTED for live API return pickup; saved assignment in Fulfillio.`,
      };
    },
  };

  const repo = new ReturnsRepository(mockPrisma);
  const service = new ReturnsService(
    repo,
    { reverseOrderEarning: async () => ({}) } as any,
    mockQueueService,
    mockShippingService,
  );

  return {
    service,
    orders,
    orderReturns,
    invItems,
    auditLogs,
    emittedWebhooks,
    setLiveBooking: (val: boolean) => {
      liveBookingShouldSucceed = val;
    },
  };
}

describe('Returns End-to-End Lifecycle Workflow', () => {
  it('creates return requests from API/Merchant Portal, enforces tenant isolation, and rejects invalid order statuses', async () => {
    const h = createWorkflowHarness();

    // Cross-tenant order lookup fails closed
    await assert.rejects(
      () =>
        h.service.createReturnRequest({
          orderId: 'ord-107',
          reason: 'Size mismatch',
          source: 'API',
          merchantId: 'mrc-101',
        }),
      NotFoundException,
    );

    // PENDING order cannot be returned
    await assert.rejects(
      () =>
        h.service.createReturnRequest({
          orderId: 'ord-pending',
          reason: 'Not dispatched yet',
          merchantId: 'mrc-107',
        }),
      BadRequestException,
    );

    // Supplyro API request by externalOrderId succeeds and emits webhook
    const created = await h.service.createReturnRequest({
      orderId: 'SUP-107-1001',
      reason: 'Customer requested return via Supplyro',
      source: 'API',
      merchantId: 'mrc-107',
    });

    assert.equal(created.status, OrderReturnStatus.RETURN_REQUESTED);
    assert.equal(created.source, 'API');
    assert.equal(h.emittedWebhooks.length, 1);
    assert.equal(h.emittedWebhooks[0].event, 'order.return_updated');
    assert.equal(h.emittedWebhooks[0].payload.returnStatus, OrderReturnStatus.RETURN_REQUESTED);
  });

  it('assigns return courier in Hybrid mode (live API or DB fallback) and updates transit statuses', async () => {
    const h = createWorkflowHarness();

    await h.service.createReturnRequest({
      orderId: 'ord-107',
      reason: 'Wrong item',
      source: 'MERCHANT_PORTAL',
      merchantId: 'mrc-107',
    });

    // 1. Live courier supported
    const assignedLive = await h.service.assignReturnCourier('ord-107', {
      courier: CourierProvider.STEADFAST,
    });
    assert.equal(assignedLive.status, OrderReturnStatus.COURIER_ASSIGNED);
    assert.equal(assignedLive.returnCourier, CourierProvider.STEADFAST);
    assert.equal(assignedLive.returnTrackingCode, 'TRK-RET-LIVE-99');
    assert.equal(assignedLive.liveBooked, true);

    // 2. Hybrid fallback when courier is disconnected/unsupported
    h.setLiveBooking(false);
    const assignedFallback = await h.service.assignReturnCourier('ord-107', {
      courier: CourierProvider.PATHAO,
      trackingCode: 'PTH-MANUAL-777',
    });
    assert.equal(assignedFallback.status, OrderReturnStatus.COURIER_ASSIGNED);
    assert.equal(assignedFallback.returnCourier, CourierProvider.PATHAO);
    assert.equal(assignedFallback.returnTrackingCode, 'PTH-MANUAL-777');
    assert.equal(assignedFallback.liveBooked, false);

    // 3. Transit updates -> ARRIVED_AT_WAREHOUSE
    const inTransit = await h.service.updateReturnTransitStatus('ord-107', {
      status: OrderReturnStatus.IN_RETURN_TRANSIT,
      courierStatus: 'Rider returning parcel to Dhaka hub',
    });
    assert.equal(inTransit.status, OrderReturnStatus.IN_RETURN_TRANSIT);

    const arrived = await h.service.updateReturnTransitStatus('ord-107', {
      status: OrderReturnStatus.ARRIVED_AT_WAREHOUSE,
    });
    assert.equal(arrived.status, OrderReturnStatus.ARRIVED_AT_WAREHOUSE);
    assert.ok(arrived.arrivedAt);
  });

  it('finalizes arrived return as RESTOCKED into selected bin, UNSELLABLE without increasing sellable stock, or PARTIAL_RESTOCKED', async () => {
    // Case A: All Restocked into B-02-05
    const hRestock = createWorkflowHarness();
    await hRestock.service.createReturnRequest({ orderId: 'ord-107', merchantId: 'mrc-107' });
    const resA = await hRestock.service.processDetailedQc(
      'ord-107',
      [{ variantId: 'var-107', restockQty: 2, damagedQty: 0, notes: 'Mint condition' }],
      'B-02-05',
    );
    assert.equal(resA.returnStatus, OrderReturnStatus.RESTOCKED);
    assert.equal(resA.restockedBin, 'B-02-05');
    assert.equal(resA.restockedQty, 2);
    assert.equal(resA.unsellableQty, 0);
    const b02 = hRestock.invItems.find((it) => it.location?.binCode === 'B-02-05');
    assert.equal(b02?.quantityAvailable, 2);
    assert.equal(hRestock.emittedWebhooks.at(-1)?.payload.disposition, 'RESTOCKED');

    // Case B: All Damaged -> UNSELLABLE (sellable stock remains 5!)
    const hUnsellable = createWorkflowHarness();
    await hUnsellable.service.createReturnRequest({ orderId: 'ord-107', merchantId: 'mrc-107' });
    const resB = await hUnsellable.service.processDetailedQc('ord-107', [
      { variantId: 'var-107', restockQty: 0, damagedQty: 2, notes: 'Torn fabric, cannot resell' },
    ]);
    assert.equal(resB.returnStatus, OrderReturnStatus.UNSELLABLE);
    assert.equal(resB.restockedQty, 0);
    assert.equal(resB.unsellableQty, 2);
    assert.equal(hUnsellable.invItems[0].quantityAvailable, 5);
    assert.equal(hUnsellable.invItems[0].quantityDamaged, 2);
    assert.equal(hUnsellable.auditLogs[0].reason, StockMovementReason.DAMAGED_QUARANTINE);
    assert.equal(hUnsellable.emittedWebhooks.at(-1)?.payload.disposition, 'UNSELLABLE');

    // Case C: Partial split (1 good + 1 unsellable) -> PARTIAL_RESTOCKED
    const hPartial = createWorkflowHarness();
    await hPartial.service.createReturnRequest({ orderId: 'ord-107', merchantId: 'mrc-107' });
    const resC = await hPartial.service.processDetailedQc(
      'ord-107',
      [{ variantId: 'var-107', restockQty: 1, damagedQty: 1 }],
      'A-01-01',
    );
    assert.equal(resC.returnStatus, OrderReturnStatus.PARTIAL_RESTOCKED);
    assert.equal(resC.restockedQty, 1);
    assert.equal(resC.unsellableQty, 1);
    assert.equal(hPartial.invItems[0].quantityAvailable, 6);
    assert.equal(hPartial.invItems[0].quantityDamaged, 1);
  });

  it('reconciles listRecoveryLedger Before -> After across intermediate movements and separates sellableDelta from DAMAGED_QUARANTINE', async () => {
    const h = createWorkflowHarness();
    // Current live stock on var-107 in harness: 5 sellable, 0 damaged
    // Simulate historical timeline (oldest -> newest):
    // 1. T+1s: RETURN_RESTOCK +2 sellable (4 -> 6) for ord-107
    // 2. T+2s: ORDER_RESERVED -1 sellable (6 -> 5) for another order
    // 3. T+3s: DAMAGED_QUARANTINE 2 damaged units (sellable unchanged: 5 -> 5)
    h.invItems[0].quantityAvailable = 5;
    h.invItems[0].quantityDamaged = 2;

    const t1 = new Date('2026-12-11T01:00:00Z');
    const t2 = new Date('2026-12-11T02:00:00Z');
    const t3 = new Date('2026-12-11T03:00:00Z');

    h.auditLogs.push(
      {
        id: 'log-restock',
        merchantId: 'mrc-107',
        variantId: 'var-107',
        quantityDelta: 2,
        reason: StockMovementReason.RETURN_RESTOCK,
        referenceId: 'ord-107',
        notes: 'QC Passed: Restocked to Bin B-02-05',
        createdAt: t1,
      },
      {
        id: 'log-reserve',
        merchantId: 'mrc-107',
        variantId: 'var-107',
        quantityDelta: -1,
        reason: StockMovementReason.ORDER_RESERVED,
        referenceId: 'ord-999',
        notes: 'Reserved 1 unit for new order',
        createdAt: t2,
      },
      {
        id: 'log-dmg',
        merchantId: 'mrc-107',
        variantId: 'var-107',
        quantityDelta: 2,
        reason: StockMovementReason.DAMAGED_QUARANTINE,
        referenceId: 'ord-107',
        notes: 'QC Failed: Unsellable / Damaged',
        createdAt: t3,
      },
    );

    const ledger = await h.service.listRecoveryLedger('mrc-107');
    assert.equal(ledger.length, 2);

    const dmgRow = ledger.find((r: any) => r.id === 'log-dmg')!;
    assert.equal(dmgRow.sourceType, 'DAMAGED_QUARANTINE');
    assert.equal(dmgRow.sellableDelta, 0);
    assert.equal(dmgRow.damagedDelta, 2);
    assert.equal(dmgRow.previousStock, 5);
    assert.equal(dmgRow.newStock, 5);
    assert.equal(dmgRow.previousDamagedStock, 0);
    assert.equal(dmgRow.newDamagedStock, 2);
    assert.equal(dmgRow.binCode, 'DAMAGED / UNSELLABLE');
    assert.equal(dmgRow.orderId, '#SUP-107-1001');
    assert.equal(dmgRow.internalOrderId, 'ord-107');

    const restockRow = ledger.find((r: any) => r.id === 'log-restock')!;
    assert.equal(restockRow.sourceType, 'COURIER_RETURN');
    assert.equal(restockRow.sellableDelta, 2);
    assert.equal(restockRow.damagedDelta, 0);
    assert.equal(restockRow.previousStock, 4);
    assert.equal(restockRow.newStock, 6);
    assert.equal(restockRow.liveSellableStock, 5);
    assert.equal(restockRow.binCode, 'B-02-05');
    assert.equal(restockRow.orderId, '#SUP-107-1001');
  });
});
