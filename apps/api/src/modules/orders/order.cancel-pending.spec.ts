import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import {
  CourierConnectionStatus,
  CourierProvider,
  OrderStatus,
  UserRole,
} from '@fulfillio/contracts';
import { OrderController } from './order.controller';
import { OrderService } from './order.service';
import { RevertOrderToPendingDto } from './dto/order.dto';
import { ShippingService } from '../shipping/shipping.service';
import { CourierAdapterRegistry } from '../shipping/adapters/courier-adapter.registry';
import { SteadfastAdapter } from '../shipping/adapters/steadfast.adapter';
import { PathaoAdapter } from '../shipping/adapters/pathao.adapter';
import { RedxAdapter } from '../shipping/adapters/redx.adapter';
import { encryptString } from '../shipping/crypto/credential-cipher';

function createOrderFixture(overrides: Record<string, any> = {}) {
  return {
    id: 'ord-100',
    externalOrderId: 'EXT-100',
    merchantId: 'mrc-1',
    status: OrderStatus.PACKED,
    courierProvider: CourierProvider.STEADFAST,
    consignmentId: 'CN-778899',
    trackingCode: 'TRK-778899',
    courierTrackingLink: 'https://steadfast.com.bd/t/TRK-778899',
    courierDeliveryStatus: 'in_review',
    courierSyncedAt: new Date('2026-12-15T10:00:00.000Z'),
    isMemoPrinted: true,
    memoPrintedAt: new Date('2026-12-15T09:50:00.000Z'),
    pickedByStaffId: 'stf-pick-1',
    pickedByStaffName: 'Picker One',
    pickedAt: new Date('2026-12-15T09:30:00.000Z'),
    packedByStaffId: 'stf-pack-1',
    packedByStaffName: 'Packer One',
    packedAt: new Date('2026-12-15T09:50:00.000Z'),
    timeline: [{ stage: 'ALLOCATED', timestamp: '2026-12-15T09:00:00.000Z' }],
    items: [
      { id: 'item-1', variantId: 'var-1', quantity: 2 },
      { id: 'item-2', variantId: 'var-2', quantity: 1 },
    ],
    ...overrides,
  };
}

function buildOrderHarness(initialOrder: any | null) {
  let currentOrder = initialOrder ? { ...initialOrder } : null;
  const releasedCalls: Array<{ items: any[]; merchantId: string; orderId: string }> = [];
  const billingReversals: Array<{ orderId: string; reason: string }> = [];
  const staffActivities: any[] = [];
  let prismaUpdateCalls = 0;

  const mockRepo: any = {
    findById: async (cleanId: string, merchantId?: string) => {
      if (!currentOrder) return null;
      if (currentOrder.id !== cleanId && currentOrder.externalOrderId !== cleanId) return null;
      if (merchantId && currentOrder.merchantId !== merchantId) return null;
      return { ...currentOrder };
    },
    findStaffByIdOrCode: async (lookupId: string) => {
      if (lookupId === 'stf-1') {
        return {
          id: 'stf-1',
          staffCode: 'STF-001',
          name: 'Operator One',
          role: UserRole.WAREHOUSE_OPERATOR,
        };
      }
      return null;
    },
    recordStaffActivity: async (entry: any) => {
      staffActivities.push(entry);
      return entry;
    },
    updateStatus: async (_id: string, nextStatus: OrderStatus) => {
      currentOrder = { ...currentOrder, status: nextStatus };
      return { ...currentOrder };
    },
  };

  const mockInventory: any = {
    releaseReservedStock: async (items: any[], merchantId: string, orderId: string) => {
      releasedCalls.push({ items, merchantId, orderId });
      return true;
    },
    reserveStockForOrder: async () => true,
  };

  const mockBilling: any = {
    reverseOrderEarning: async (orderId: string, reason: string) => {
      billingReversals.push({ orderId, reason });
      return {};
    },
    recordCompletedOrderEarning: async () => ({}),
  };

  const mockPrisma: any = {
    merchant: {
      findFirst: async ({ where }: any) => {
        const conds = where?.OR || [];
        for (const c of conds) {
          if (c.id === 'mrc-1' || c.merchantCode === 'MC-101') {
            return { id: 'mrc-1', merchantCode: 'MC-101' };
          }
          if (c.id === 'mrc-2' || c.merchantCode === 'MC-202') {
            return { id: 'mrc-2', merchantCode: 'MC-202' };
          }
        }
        return null;
      },
    },
    order: {
      update: async ({ where, data }: any) => {
        prismaUpdateCalls += 1;
        assert.equal(where.id, currentOrder.id);
        currentOrder = { ...currentOrder, ...data };
        return { ...currentOrder };
      },
    },
  };

  const service = new OrderService(mockRepo, mockInventory, mockBilling, mockPrisma);
  return {
    service,
    getOrder: () => currentOrder,
    releasedCalls,
    billingReversals,
    staffActivities,
    getPrismaUpdateCalls: () => prismaUpdateCalls,
  };
}

describe('Post-Booking Order Cancel & Revert-to-Pending', () => {
  it('validates RevertOrderToPendingDto under strict ValidationPipe', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    const valid = await pipe.transform(
      { reason: 'Customer requested address change', actorStaffId: 'stf-1' },
      { type: 'body', metatype: RevertOrderToPendingDto },
    );
    assert.equal(valid.reason, 'Customer requested address change');
    assert.equal(valid.actorStaffId, 'stf-1');

    await assert.rejects(
      () =>
        pipe.transform(
          { reason: 'x'.repeat(501) },
          { type: 'body', metatype: RevertOrderToPendingDto },
        ),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        pipe.transform(
          { reason: 'Valid', rogueField: true },
          { type: 'body', metatype: RevertOrderToPendingDto },
        ),
      BadRequestException,
    );
  });

  it('cancels a booked pre-handover order, clears consignment/tracking, preserves courierProvider & manual restock, and records clearedCourierBooking', async () => {
    const harness = buildOrderHarness(createOrderFixture({ status: OrderStatus.PACKED }));

    const res: any = await harness.service.cancelOrder(
      '#ord-100',
      'Customer cancelled before courier pickup',
      'mrc-1',
      { userId: 'stf-1', staffId: 'stf-1', name: 'Operator One', role: UserRole.WAREHOUSE_OPERATOR },
    );

    assert.equal(res.status, OrderStatus.CANCELLED);
    assert.equal(res.consignmentId, null);
    assert.equal(res.trackingCode, null);
    assert.equal(res.courierTrackingLink, null);
    assert.equal(res.courierDeliveryStatus, 'cancelled_before_handover');
    assert.ok(res.courierSyncedAt instanceof Date);
    assert.equal(res.courierProvider, CourierProvider.STEADFAST);
    assert.equal(res.isRestocked, false);
    assert.equal(res.restockedBin, null);
    assert.deepEqual(res.clearedCourierBooking, {
      provider: CourierProvider.STEADFAST,
      consignmentId: 'CN-778899',
      trackingCode: 'TRK-778899',
    });

    const lastTimeline = res.timeline[res.timeline.length - 1];
    assert.equal(lastTimeline.stage, 'CANCELLED');
    assert.deepEqual(lastTimeline.clearedCourierBooking, res.clearedCourierBooking);
    assert.equal(harness.billingReversals.length, 1);
    assert.equal(harness.releasedCalls.length, 0);
    assert.equal(harness.staffActivities.at(-1)?.action, 'CANCELLED');
  });

  it('keeps PENDING/ON_HOLD_STOCK cancel restock flag N/A and clears pre-handover booking if present', async () => {
    const harness = buildOrderHarness(
      createOrderFixture({
        status: OrderStatus.PENDING,
        isMemoPrinted: false,
        memoPrintedAt: null,
      }),
    );

    const res: any = await harness.service.cancelOrder('ord-100', 'Duplicate order', 'mrc-1');
    assert.equal(res.status, OrderStatus.CANCELLED);
    assert.equal(res.isRestocked, true);
    assert.equal(res.restockedBin, 'N/A (No Stock Reserved)');
    assert.equal(res.consignmentId, null);
    assert.equal(res.trackingCode, null);
    assert.equal(res.courierDeliveryStatus, 'cancelled_before_handover');
    assert.deepEqual(res.clearedCourierBooking, {
      provider: CourierProvider.STEADFAST,
      consignmentId: 'CN-778899',
      trackingCode: 'TRK-778899',
    });
  });

  it('reverts booked orders in [ALLOCATED, PICKING, PACKED, ON_HOLD_FRAUD] to PENDING, releases reserved stock, and clears courier + print/pack locks', async () => {
    for (const startStatus of [
      OrderStatus.ALLOCATED,
      OrderStatus.PICKING,
      OrderStatus.PACKED,
      OrderStatus.ON_HOLD_FRAUD,
    ]) {
      const harness = buildOrderHarness(createOrderFixture({ status: startStatus }));

      const res: any = await harness.service.revertOrderToPending(
        '#ord-100',
        'Hold for customer confirmation',
        'mrc-1',
        { userId: 'stf-1', staffId: 'stf-1', name: 'Operator One', role: UserRole.WAREHOUSE_OPERATOR },
      );

      assert.equal(res.status, OrderStatus.PENDING);
      assert.equal(res.stockReleased, true);
      assert.equal(harness.releasedCalls.length, 1);
      assert.deepEqual(harness.releasedCalls[0], {
        items: [
          { variantId: 'var-1', quantity: 2 },
          { variantId: 'var-2', quantity: 1 },
        ],
        merchantId: 'mrc-1',
        orderId: 'ord-100',
      });

      assert.equal(res.courierProvider, CourierProvider.STEADFAST);
      assert.equal(res.consignmentId, null);
      assert.equal(res.trackingCode, null);
      assert.equal(res.courierTrackingLink, null);
      assert.equal(res.courierDeliveryStatus, null);
      assert.equal(res.courierSyncedAt, null);

      assert.equal(res.isMemoPrinted, false);
      assert.equal(res.memoPrintedAt, null);
      assert.equal(res.pickedByStaffId, null);
      assert.equal(res.pickedByStaffName, null);
      assert.equal(res.pickedAt, null);
      assert.equal(res.packedByStaffId, null);
      assert.equal(res.packedByStaffName, null);
      assert.equal(res.packedAt, null);

      assert.deepEqual(res.clearedCourierBooking, {
        provider: CourierProvider.STEADFAST,
        consignmentId: 'CN-778899',
        trackingCode: 'TRK-778899',
      });

      const lastTimeline = res.timeline[res.timeline.length - 1];
      assert.equal(lastTimeline.stage, 'PENDING');
      assert.equal(lastTimeline.note, 'Hold for customer confirmation');
      assert.equal(lastTimeline.actor, 'Operator One');
      assert.deepEqual(lastTimeline.clearedCourierBooking, res.clearedCourierBooking);

      assert.equal(harness.staffActivities.at(-1)?.action, 'REVERTED_TO_PENDING');
      assert.equal(harness.staffActivities.at(-1)?.fromStage, startStatus);
      assert.equal(harness.staffActivities.at(-1)?.toStage, OrderStatus.PENDING);
    }
  });

  it('does NOT release stock when reverting ON_HOLD_STOCK or booked PENDING to PENDING, and is idempotent when PENDING has no booking', async () => {
    const holdStockHarness = buildOrderHarness(
      createOrderFixture({
        status: OrderStatus.ON_HOLD_STOCK,
        consignmentId: null,
        trackingCode: null,
        courierTrackingLink: null,
        courierDeliveryStatus: null,
        courierSyncedAt: null,
      }),
    );

    const fromHold: any = await holdStockHarness.service.revertOrderToPending(
      'ord-100',
      'Back to pending queue',
      'mrc-1',
    );
    assert.equal(fromHold.status, OrderStatus.PENDING);
    assert.equal(fromHold.stockReleased, false);
    assert.equal(fromHold.clearedCourierBooking, null);
    assert.equal(holdStockHarness.releasedCalls.length, 0);

    // Calling again while PENDING with no booking returns idempotently without DB update
    const idempotent: any = await holdStockHarness.service.revertOrderToPending(
      'ord-100',
      'Repeat call',
      'mrc-1',
    );
    assert.equal(idempotent.status, OrderStatus.PENDING);
    assert.equal(idempotent.stockReleased, false);
    assert.equal(holdStockHarness.getPrismaUpdateCalls(), 1);

    // PENDING with an active booking still clears booking without releasing stock
    const bookedPendingHarness = buildOrderHarness(createOrderFixture({ status: OrderStatus.PENDING }));
    const clearedPending: any = await bookedPendingHarness.service.revertOrderToPending(
      'ord-100',
      'Void stale consignment',
      'mrc-1',
    );
    assert.equal(clearedPending.status, OrderStatus.PENDING);
    assert.equal(clearedPending.stockReleased, false);
    assert.equal(clearedPending.consignmentId, null);
    assert.equal(clearedPending.trackingCode, null);
    assert.equal(bookedPendingHarness.releasedCalls.length, 0);
  });

  it('blocks post-handover and terminal orders from revertOrderToPending and cancelOrder', async () => {
    for (const blockedStatus of [
      OrderStatus.DISPATCHED,
      OrderStatus.DELIVERED,
      OrderStatus.PARTIAL_DELIVERED,
      OrderStatus.RETURNED,
      OrderStatus.CANCELLED,
    ]) {
      const harness = buildOrderHarness(createOrderFixture({ status: blockedStatus }));
      await assert.rejects(
        () => harness.service.revertOrderToPending('ord-100', 'Try revert', 'mrc-1'),
        BadRequestException,
        `Expected revertOrderToPending to reject ${blockedStatus}`,
      );
      await assert.rejects(
        () => harness.service.updateOrderStatus('ord-100', OrderStatus.PENDING, 'mrc-1'),
        BadRequestException,
        `Expected updateOrderStatus(..., PENDING) to reject ${blockedStatus}`,
      );
    }

    for (const nonCancellable of [
      OrderStatus.DISPATCHED,
      OrderStatus.DELIVERED,
      OrderStatus.PARTIAL_DELIVERED,
      OrderStatus.RETURNED,
    ]) {
      const harness = buildOrderHarness(createOrderFixture({ status: nonCancellable }));
      await assert.rejects(
        () => harness.service.cancelOrder('ord-100', 'Try cancel', 'mrc-1'),
        BadRequestException,
        `Expected cancelOrder to reject ${nonCancellable}`,
      );
    }
  });

  it('supports POST /orders/:id/pending and PATCH /orders/:id/status -> PENDING for merchants while enforcing tenant isolation & role boundaries', async () => {
    const harness = buildOrderHarness(createOrderFixture({ status: OrderStatus.PACKED }));
    const controller = new OrderController(harness.service);

    const merchantApiKeyReq = {
      user: { merchantId: 'mrc-1', merchantCode: 'MC-101', role: UserRole.MERCHANT },
      merchant: { id: 'mrc-1', merchantCode: 'MC-101' },
      authMethod: 'API_KEY',
      headers: {},
    };

    // 1. Merchant cannot escalate to warehouse/delivery/hold statuses or mutate isMemoPrinted
    for (const forbiddenStatus of [
      OrderStatus.ALLOCATED,
      OrderStatus.PICKING,
      OrderStatus.PACKED,
      OrderStatus.DISPATCHED,
      OrderStatus.DELIVERED,
      OrderStatus.PARTIAL_DELIVERED,
      OrderStatus.RETURNED,
      OrderStatus.ON_HOLD_STOCK,
      OrderStatus.ON_HOLD_FRAUD,
    ]) {
      await assert.rejects(
        () =>
          controller.updateStatus(merchantApiKeyReq, 'ord-100', {
            status: forbiddenStatus,
          }),
        (err: any) => {
          assert.ok(err instanceof ForbiddenException);
          assert.match(err.message, /POST \/api\/orders\/:id\/cancel/);
          assert.match(err.message, /POST \/api\/orders\/:id\/pending/);
          return true;
        },
      );
    }

    await assert.rejects(
      () =>
        controller.updateStatus(merchantApiKeyReq, 'ord-100', {
          status: OrderStatus.PENDING,
          isMemoPrinted: true,
        }),
      ForbiddenException,
    );

    // 2. Cross-tenant merchant cannot cancel or revert another merchant's order
    const otherMerchantReq = {
      user: { merchantId: 'mrc-2', merchantCode: 'MC-202', role: UserRole.RESELLER },
      merchant: { id: 'mrc-2', merchantCode: 'MC-202' },
      headers: {},
    };
    await assert.rejects(
      () => controller.revertToPending(otherMerchantReq, 'ord-100', { reason: 'Cross-tenant' }),
      NotFoundException,
    );
    await assert.rejects(
      () => controller.cancelOrder(otherMerchantReq, 'ord-100', { reason: 'Cross-tenant' }),
      NotFoundException,
    );
    await assert.rejects(
      () =>
        controller.updateStatus(otherMerchantReq, 'ord-100', {
          status: OrderStatus.PENDING,
          notes: 'Cross-tenant',
        }),
      NotFoundException,
    );

    // 3. Same-tenant merchant reverts via PATCH /orders/:id/status -> delegates to revertOrderToPending
    const patchRes: any = await controller.updateStatus(merchantApiKeyReq, 'ord-100', {
      status: OrderStatus.PENDING,
      notes: 'Hold via PATCH',
    });
    assert.equal(patchRes.status, OrderStatus.PENDING);
    assert.equal(patchRes.stockReleased, true);
    assert.equal(patchRes.consignmentId, null);
    assert.equal(patchRes.isMemoPrinted, false);
    assert.deepEqual(patchRes.clearedCourierBooking, {
      provider: CourierProvider.STEADFAST,
      consignmentId: 'CN-778899',
      trackingCode: 'TRK-778899',
    });

    // 4. Re-book on PACKED and revert via POST /orders/:id/pending
    const harness2 = buildOrderHarness(createOrderFixture({ status: OrderStatus.ALLOCATED }));
    const controller2 = new OrderController(harness2.service);
    const postRes: any = await controller2.revertToPending(merchantApiKeyReq, 'ord-100', {
      reason: 'Re-check customer phone',
    });
    assert.equal(postRes.status, OrderStatus.PENDING);
    assert.equal(postRes.stockReleased, true);
    assert.equal(postRes.consignmentId, null);
    assert.deepEqual(postRes.clearedCourierBooking, {
      provider: CourierProvider.STEADFAST,
      consignmentId: 'CN-778899',
      trackingCode: 'TRK-778899',
    });
  });

  it('blocks stale courier webhooks from advancing a reverted PENDING order or creating bogus returns', async () => {
    const secret = 'test-webhook-secret-123';
    const orderState: any = {
      id: 'ord-reverted-1',
      externalOrderId: 'EXT-REV-1',
      merchantId: 'mrc-1',
      status: OrderStatus.PENDING,
      courierProvider: CourierProvider.STEADFAST,
      consignmentId: null,
      trackingCode: null,
      courierDeliveryStatus: null,
      timeline: [],
      orderReturn: null,
      items: [{ variantId: 'var-1', quantity: 1 }],
    };

    const webhookLogs: any[] = [];
    let returnSyncCalled = false;

    const mockShippingRepo: any = {
      findIntegrationByProvider: async () => ({
        provider: CourierProvider.STEADFAST,
        status: CourierConnectionStatus.CONNECTED,
        isSandbox: false,
        baseUrl: 'https://portal.packzy.com/api/v1',
        encryptedCredentials: null,
        webhookSecret: encryptString(secret),
      }),
      findWebhookLogByIdempotencyKey: async () => null,
      createWebhookLog: async (data: any) => {
        webhookLogs.push(data);
        return { id: `whl-${webhookLogs.length}`, ...data };
      },
      updateWebhookLog: async (id: string, patch: any) => {
        const log = webhookLogs.find((l) => l.id === id);
        if (log) Object.assign(log, patch);
        return log;
      },
      findOrderByCourierRefs: async () => ({ ...orderState }),
      updateOrderFromCourierEvent: async (_id: string, opts: any) => {
        if (opts.status) orderState.status = opts.status;
        if (opts.courierDeliveryStatus) orderState.courierDeliveryStatus = opts.courierDeliveryStatus;
        if (opts.timelineEntry) orderState.timeline.push(opts.timelineEntry);
        return { ...orderState, previousStatus: OrderStatus.PENDING };
      },
      syncOrderReturnFromCourierEvent: async () => {
        returnSyncCalled = true;
        return {};
      },
    };

    const registry = new CourierAdapterRegistry(
      new SteadfastAdapter(),
      new PathaoAdapter(),
      new RedxAdapter(),
    );
    const shippingService = new ShippingService(mockShippingRepo, registry, {} as any);

    for (const staleRawStatus of ['in_review', 'delivered', 'partial_delivered', 'cancelled']) {
      const payload = {
        notification_type: 'delivery_status',
        consignment_id: 'CN-VOIDED-999',
        invoice: 'EXT-REV-1',
        tracking_code: 'TRK-VOIDED-999',
        status: staleRawStatus,
      };
      const rawBody = JSON.stringify(payload);
      const signature = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

      const res = await shippingService.processCourierWebhook('STEADFAST', payload, rawBody, {
        'x-signature': signature,
        authorization: `Bearer ${secret}`,
      });

      assert.equal(res.newStatus, null);
      assert.equal(orderState.status, OrderStatus.PENDING);
    }

    assert.equal(returnSyncCalled, false);
    assert.ok(webhookLogs.some((l) => String(l.errorMessage || '').includes('Blocked')));
  });
});
