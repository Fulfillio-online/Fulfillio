import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import {
  CourierConnectionStatus,
  CourierProvider,
  OrderReturnStatus,
  OrderStatus,
} from '@fulfillio/contracts';
import { SteadfastAdapter } from './adapters/steadfast.adapter';
import { CourierAdapterRegistry } from './adapters/courier-adapter.registry';
import { PathaoAdapter } from './adapters/pathao.adapter';
import { RedxAdapter } from './adapters/redx.adapter';
import { ShippingService } from './shipping.service';
import { ShippingRepository } from './shipping.repository';
import { OrderService } from '../orders/order.service';

describe('Steadfast Sandbox Connection & Real Consignment Simulator Lifecycle', () => {
  it('allows Steadfast SANDBOX testConnection without live API/Secret keys while keeping Live mode strict', async () => {
    const adapter = new SteadfastAdapter();
    const originalFetch = global.fetch;

    global.fetch = (async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ message: 'pong' }),
    })) as any;

    try {
      // 1. SANDBOX mode without credentials -> succeeds cleanly
      const sandboxRes = await adapter.testConnection({
        provider: CourierProvider.STEADFAST,
        baseUrl: 'https://portal.packzy.com/api/v1',
        isSandbox: true,
        credentials: {},
      });
      assert.equal(sandboxRes.success, true);
      assert.equal(sandboxRes.authenticated, true);
      assert.equal(sandboxRes.reachable, true);
      assert.match(sandboxRes.message, /SANDBOX mode/i);

      // 2. Live mode (isSandbox = false) without credentials -> still rejects cleanly
      const liveMissingRes = await adapter.testConnection({
        provider: CourierProvider.STEADFAST,
        baseUrl: 'https://portal.packzy.com/api/v1',
        isSandbox: false,
        credentials: {},
      });
      assert.equal(liveMissingRes.success, false);
      assert.equal(liveMissingRes.authenticated, false);
      assert.equal(
        liveMissingRes.message,
        'Steadfast API endpoint is reachable, but Api-Key and Secret-Key are missing.',
      );
    } finally {
      global.fetch = originalFetch;
    }

    // 3. SANDBOX mode still succeeds even if /ping fails offline
    global.fetch = (async () => {
      throw new Error('network timeout');
    }) as any;
    try {
      const offlineSandbox = await adapter.testConnection({
        provider: CourierProvider.STEADFAST,
        baseUrl: 'https://portal.packzy.com/api/v1',
        isSandbox: true,
        credentials: {},
      });
      assert.equal(offlineSandbox.success, true);
      assert.equal(offlineSandbox.authenticated, true);
      assert.equal(offlineSandbox.reachable, false);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('clears stale lastError and marks lastHealthStatus OK when switching Steadfast to SANDBOX', async () => {
    let savedUpdateData: Record<string, any> | null = null;
    const mockRepo: any = {
      findIntegrationByProvider: async () => ({
        provider: CourierProvider.STEADFAST,
        displayName: 'Steadfast Courier',
        baseUrl: 'https://portal.packzy.com/api/v1',
        status: CourierConnectionStatus.CONNECTED,
        isSandbox: false,
        encryptedCredentials: null,
        webhookSecret: null,
        lastError: 'Steadfast API endpoint is reachable, but Api-Key and Secret-Key are missing.',
        lastHealthStatus: 'ERROR',
      }),
      upsertIntegration: async (provider: CourierProvider, data: Record<string, any>) => {
        savedUpdateData = data;
        return {
          id: 'int-sf',
          provider,
          displayName: 'Steadfast Courier',
          baseUrl: 'https://portal.packzy.com/api/v1',
          status: data.status,
          isSandbox: data.isSandbox,
          encryptedCredentials: data.encryptedCredentials,
          webhookSecret: null,
          lastError: data.lastError,
          lastHealthStatus: data.lastHealthStatus,
          updatedAt: new Date(),
        };
      },
      countActiveConsignmentsByProvider: async () => ({}),
    };

    const registry = new CourierAdapterRegistry(
      new SteadfastAdapter(),
      new PathaoAdapter(),
      new RedxAdapter(),
    );
    const service = new ShippingService(mockRepo, registry, {} as any);

    const dto = await service.upsertIntegration('STEADFAST', {
      status: CourierConnectionStatus.SANDBOX,
    });

    assert.equal(savedUpdateData?.lastError, null);
    assert.equal(savedUpdateData?.lastHealthStatus, 'OK');
    assert.equal(dto.lastError, null);
    assert.equal(dto.status, CourierConnectionStatus.SANDBOX);
  });

  it('runs the full courier webhook lifecycle on updateOrderCourierStatusFromSimulator (in_transit -> delivered -> returned/RTO + guardrails)', async () => {
    const orderState: Record<string, any> = {
      id: 'ord-sim-1',
      externalOrderId: 'SUP-107-999',
      merchantId: 'mrc-107',
      courierProvider: CourierProvider.STEADFAST,
      consignmentId: 'SBX-CN-123456',
      trackingCode: 'SBX-STE-123456',
      status: OrderStatus.DISPATCHED,
      courierDeliveryStatus: 'in_review',
      codAmount: 1450,
      totalAmount: 1450,
      timeline: [],
      orderReturn: null,
      items: [{ variantId: 'var-1', quantity: 1 }],
    };

    const webhookLogs: any[] = [];
    const emittedWebhooks: Array<{ merchantId: string; event: string; payload: any }> = [];
    const billingCalls: Array<{ type: string; orderId: string }> = [];
    let syncedOrderReturn: any = null;

    const mockRepo: any = {
      findOrderForBooking: async () => ({ ...orderState, orderReturn: syncedOrderReturn }),
      updateOrderFromCourierEvent: async (_orderId: string, opts: any) => {
        const prev = orderState.status;
        if (opts.courierDeliveryStatus) orderState.courierDeliveryStatus = opts.courierDeliveryStatus;
        if (opts.status) orderState.status = opts.status;
        if (opts.timelineEntry) orderState.timeline.push(opts.timelineEntry);
        return { ...orderState, previousStatus: prev };
      },
      createWebhookLog: async (data: any) => {
        webhookLogs.push(data);
        return { id: `whl-${webhookLogs.length}`, ...data };
      },
      syncOrderReturnFromCourierEvent: async (ord: any, data: any) => {
        syncedOrderReturn = {
          id: 'ret-sim-1',
          orderId: ord.id,
          status: data.status,
          returnCourier: data.returnCourier,
          returnTrackingCode: data.returnTrackingCode,
          courierStatus: data.courierStatus,
        };
        return syncedOrderReturn;
      },
    };

    const mockBilling: any = {
      recordCompletedOrderEarning: async (orderId: string) => {
        billingCalls.push({ type: 'EARNING', orderId });
      },
      reverseOrderEarning: async (orderId: string) => {
        billingCalls.push({ type: 'REVERSE', orderId });
      },
    };

    const mockQueue: any = {
      enqueueWebhook: async (merchantId: string, event: string, payload: any) => {
        emittedWebhooks.push({ merchantId, event, payload });
        return { id: `q-${emittedWebhooks.length}` };
      },
    };

    const registry = new CourierAdapterRegistry(
      new SteadfastAdapter(),
      new PathaoAdapter(),
      new RedxAdapter(),
    );
    const service = new ShippingService(
      mockRepo,
      registry,
      mockBilling,
      undefined,
      undefined,
      mockQueue,
    );

    // 1. Intermediate transit status keeps DISPATCHED and emits order.dispatched
    const transitRes = await service.updateOrderCourierStatusFromSimulator('ord-sim-1', {
      courierStatus: 'in_transit',
      note: 'Arrived at Dhaka hub',
    });
    assert.equal(transitRes.status, OrderStatus.DISPATCHED);
    assert.equal(transitRes.courierDeliveryStatus, 'in_transit');
    assert.equal(transitRes.orderStatusUpdated, false);
    assert.equal(transitRes.webhookEvent, 'order.dispatched');
    assert.equal(billingCalls.length, 0);
    assert.equal(webhookLogs.length, 1);
    assert.equal(emittedWebhooks.at(-1)?.event, 'order.dispatched');

    // 2. Delivered transitions to DELIVERED, settles COD earning, and emits order.delivered
    const deliveredRes = await service.updateOrderCourierStatusFromSimulator('ord-sim-1', {
      courierStatus: 'delivered',
    });
    assert.equal(deliveredRes.status, OrderStatus.DELIVERED);
    assert.equal(deliveredRes.orderStatusUpdated, true);
    assert.equal(deliveredRes.webhookEvent, 'order.delivered');
    assert.deepEqual(billingCalls.at(-1), { type: 'EARNING', orderId: 'ord-sim-1' });
    assert.equal(emittedWebhooks.at(-1)?.event, 'order.delivered');

    // 3. Cannot downgrade DELIVERED back to in_transit (DISPATCHED)
    await assert.rejects(
      () => service.updateOrderCourierStatusFromSimulator('ord-sim-1', { courierStatus: 'in_transit' }),
      BadRequestException,
    );

    // 4. Reset to DISPATCHED and test RTO / cancelled -> RETURNED + billing reversal + OrderReturn + webhooks
    orderState.status = OrderStatus.DISPATCHED;
    orderState.courierDeliveryStatus = 'out_for_delivery';
    const rtoRes = await service.updateOrderCourierStatusFromSimulator('ord-sim-1', {
      courierStatus: 'cancelled',
      note: 'Customer refused parcel',
    });
    assert.equal(rtoRes.status, OrderStatus.RETURNED);
    assert.equal(rtoRes.courierDeliveryStatus, 'cancelled');
    assert.equal(rtoRes.webhookEvent, 'order.returned');
    assert.equal(rtoRes.orderReturnStatus, OrderReturnStatus.ARRIVED_AT_WAREHOUSE);
    assert.deepEqual(billingCalls.at(-1), { type: 'REVERSE', orderId: 'ord-sim-1' });
    assert.equal(syncedOrderReturn?.status, OrderReturnStatus.ARRIVED_AT_WAREHOUSE);
    assert.equal(emittedWebhooks.at(-2)?.event, 'order.returned');
    assert.equal(emittedWebhooks.at(-1)?.event, 'order.return_updated');

    // 5. Cannot move RETURNED back to delivered
    await assert.rejects(
      () => service.updateOrderCourierStatusFromSimulator('ord-sim-1', { courierStatus: 'delivered' }),
      BadRequestException,
    );
  });

  it('supports booking courier on PACKED unprinted orders first, keeping status=PACKED & isMemoPrinted=false until memo print lock/status update', async () => {
    const orderRows: Record<string, any> = {
      'ord-pack-1': {
        id: 'ord-pack-1',
        externalOrderId: 'EXT-PACK-1',
        merchantId: 'mrc-1',
        status: OrderStatus.PACKED,
        isMemoPrinted: false,
        memoPrintedAt: null,
        courierProvider: CourierProvider.STEADFAST,
        consignmentId: null,
        trackingCode: null,
        dispatchedAt: null,
        dispatchedByStaffId: null,
        dispatchedByStaffName: null,
        timeline: [],
        items: [{ variantId: 'var-1', quantity: 1, productTitle: 'Tee' }],
      },
      'ord-pack-2': {
        id: 'ord-pack-2',
        externalOrderId: 'EXT-PACK-2',
        merchantId: 'mrc-1',
        status: OrderStatus.PACKED,
        isMemoPrinted: false,
        memoPrintedAt: null,
        courierProvider: CourierProvider.STEADFAST,
        consignmentId: null,
        trackingCode: null,
        dispatchedAt: null,
        dispatchedByStaffId: null,
        dispatchedByStaffName: null,
        timeline: [],
        items: [{ variantId: 'var-1', quantity: 2, productTitle: 'Hoodie' }],
      },
    };

    const sandboxIntegration = {
      id: 'int-sf',
      provider: CourierProvider.STEADFAST,
      displayName: 'Steadfast Courier',
      baseUrl: 'https://portal.packzy.com/api/v1',
      status: CourierConnectionStatus.SANDBOX,
      isSandbox: true,
      encryptedCredentials: null,
      webhookSecret: null,
    };

    const mockPrisma: any = {
      courierIntegration: {
        upsert: async () => sandboxIntegration,
        findUnique: async () => sandboxIntegration,
      },
      user: {
        findUnique: async ({ where }: any) =>
          where.id === 'stf-1' ? { id: 'stf-1' } : null,
      },
      orderStaffActivity: {
        create: async ({ data }: any) => data,
      },
      order: {
        findFirst: async ({ where }: any) => {
          const candidates = (where?.OR || []).flatMap((c: any) => [c.id, c.externalOrderId]).filter(Boolean);
          return Object.values(orderRows).find((o) => candidates.includes(o.id) || candidates.includes(o.externalOrderId)) || null;
        },
        findUnique: async ({ where }: any) => orderRows[where.id] || null,
        findMany: async ({ where }: any) => {
          const ids =
            where?.id?.in ||
            (where?.OR || []).flatMap((c: any) => c.id?.in || c.externalOrderId?.in || []);
          return Object.values(orderRows).filter(
            (o) => ids.includes(o.id) || ids.includes(o.externalOrderId),
          );
        },
        update: async ({ where, data }: any) => {
          orderRows[where.id] = { ...orderRows[where.id], ...data };
          return orderRows[where.id];
        },
        updateMany: async ({ where, data }: any) => {
          const ids: string[] = where?.id?.in || [];
          const allowedStatuses: string[] = where?.status?.in || [];
          let count = 0;
          for (const id of ids) {
            const row = orderRows[id];
            if (!row) continue;
            if (where?.memoPrintedAt === null && row.memoPrintedAt !== null) continue;
            if (allowedStatuses.length > 0 && !allowedStatuses.includes(row.status)) continue;
            orderRows[id] = { ...row, ...data };
            count += 1;
          }
          return { count };
        },
      },
      $transaction: async (fn: (tx: any) => Promise<any>) => fn(mockPrisma),
    };

    const shippingRepo = new ShippingRepository(mockPrisma);
    const registry = new CourierAdapterRegistry(
      new SteadfastAdapter(),
      new PathaoAdapter(),
      new RedxAdapter(),
    );
    const shippingService = new ShippingService(shippingRepo, registry, {} as any);

    // 1. Single booking on PACKED + isMemoPrinted=false keeps status=PACKED, isMemoPrinted=false, dispatchedAt=null
    const singleBooked = await shippingService.bookConsignment('ord-pack-1', CourierProvider.STEADFAST, {
      actor: { staffId: 'stf-1', staffCode: 'STF-001', staffName: 'Packer A' },
    });
    assert.ok(singleBooked.consignmentId);
    assert.ok(singleBooked.trackingCode);
    assert.equal(orderRows['ord-pack-1'].status, OrderStatus.PACKED);
    assert.equal(orderRows['ord-pack-1'].isMemoPrinted, false);
    assert.equal(orderRows['ord-pack-1'].memoPrintedAt, null);
    assert.equal(orderRows['ord-pack-1'].dispatchedAt, null);
    assert.equal(orderRows['ord-pack-1'].consignmentId, singleBooked.consignmentId);
    assert.equal(orderRows['ord-pack-1'].trackingCode, singleBooked.trackingCode);

    // 2. Bulk booking on PACKED + isMemoPrinted=false also preserves PACKED & isMemoPrinted=false
    const bulkBooked = await shippingService.bookBulkConsignments(
      ['ord-pack-2'],
      CourierProvider.STEADFAST,
      { staffId: 'stf-1', staffCode: 'STF-001', staffName: 'Packer A' },
    );
    assert.equal(bulkBooked.succeeded, 1);
    assert.equal(orderRows['ord-pack-2'].status, OrderStatus.PACKED);
    assert.equal(orderRows['ord-pack-2'].isMemoPrinted, false);
    assert.equal(orderRows['ord-pack-2'].memoPrintedAt, null);
    assert.equal(orderRows['ord-pack-2'].dispatchedAt, null);

    // 3. After booking, setting isMemoPrinted=true via updateOrderStatus(PACKED, { isMemoPrinted: true }) succeeds
    const mockOrderRepo: any = {
      findById: async (id: string) => orderRows[id] || null,
      findStaffByIdOrCode: async () => null,
      updateStatus: async (id: string, status: OrderStatus, opts?: any) => {
        const next: any = { ...orderRows[id], status, ...(opts?.extraData || {}) };
        if (opts?.isMemoPrinted === true) {
          next.isMemoPrinted = true;
          next.memoPrintedAt = new Date();
        }
        orderRows[id] = next;
        return next;
      },
      recordStaffActivity: async () => ({}),
    };
    const orderService = new OrderService(
      mockOrderRepo,
      {} as any,
      { recordCompletedOrderEarning: async () => {}, reverseOrderEarning: async () => {} } as any,
      mockPrisma,
    );

    const printedViaPatch = await orderService.updateOrderStatus(
      'ord-pack-1',
      OrderStatus.PACKED,
      undefined,
      { isMemoPrinted: true, actor: { name: 'Packer A' } },
    );
    assert.equal(printedViaPatch.status, OrderStatus.PACKED);
    assert.equal(printedViaPatch.isMemoPrinted, true);
    assert.ok(printedViaPatch.memoPrintedAt);
    assert.equal(printedViaPatch.consignmentId, singleBooked.consignmentId);

    // 4. And lockBatchMemoPrintAndPack succeeds on booked PACKED + isMemoPrinted=false order
    const batchLocked = await orderService.lockBatchMemoPrintAndPack(['ord-pack-2']);
    assert.equal(batchLocked.packedCount, 1);
    assert.equal(orderRows['ord-pack-2'].status, OrderStatus.PACKED);
    assert.equal(orderRows['ord-pack-2'].isMemoPrinted, true);
    assert.ok(orderRows['ord-pack-2'].memoPrintedAt);
  });
});
