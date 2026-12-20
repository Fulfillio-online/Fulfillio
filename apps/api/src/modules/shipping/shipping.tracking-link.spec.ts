import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import {
  buildCourierTrackingLink,
  buildFulfillioTrackingUrl,
  CourierConnectionStatus,
  CourierProvider,
  OrderStatus,
} from '@fulfillio/contracts';
import { SteadfastAdapter } from './adapters/steadfast.adapter';
import { PathaoAdapter } from './adapters/pathao.adapter';
import { RedxAdapter } from './adapters/redx.adapter';
import { CourierAdapterRegistry } from './adapters/courier-adapter.registry';
import { ShippingService } from './shipping.service';
import { ShippingRepository } from './shipping.repository';
import { OrderService } from '../orders/order.service';
import { encryptJson, encryptString } from './crypto/credential-cipher';

describe('Courier Tracking Link & Public Tracking Lifecycle', () => {
  describe('buildCourierTrackingLink & buildFulfillioTrackingUrl helpers', () => {
    it('returns explicit https/http tracking links verbatim when trimmed', () => {
      assert.equal(
        buildCourierTrackingLink(
          CourierProvider.STEADFAST,
          'SF-123',
          '  https://steadfast.com.bd/t/CUSTOM-999  ',
        ),
        'https://steadfast.com.bd/t/CUSTOM-999',
      );
      assert.equal(
        buildCourierTrackingLink(
          CourierProvider.PATHAO,
          null,
          'http://merchant.pathao.com/tracking?consignment_id=P-1',
        ),
        'http://merchant.pathao.com/tracking?consignment_id=P-1',
      );
    });

    it('falls back to provider URLs for live tracking codes across Steadfast, RedX, and Pathao', () => {
      assert.equal(
        buildCourierTrackingLink(CourierProvider.STEADFAST, ' SF-98451230 ', null),
        'https://steadfast.com.bd/t/SF-98451230',
      );
      assert.equal(
        buildCourierTrackingLink('redx', 'RX-12345', ''),
        'https://redx.com.bd/track-global-parcel/?trackingId=RX-12345',
      );
      assert.equal(
        buildCourierTrackingLink(CourierProvider.PATHAO, 'PT-556677', undefined),
        'https://merchant.pathao.com/tracking?consignment_id=PT-556677',
      );
    });

    it('returns null for sandbox SBX- codes, empty codes, or unknown providers', () => {
      assert.equal(buildCourierTrackingLink(CourierProvider.STEADFAST, 'SBX-STE-123456', null), null);
      assert.equal(buildCourierTrackingLink(CourierProvider.STEADFAST, 'sbx-ste-999', ''), null);
      assert.equal(buildCourierTrackingLink(CourierProvider.STEADFAST, '   ', null), null);
      assert.equal(buildCourierTrackingLink(CourierProvider.STEADFAST, null, null), null);
      assert.equal(buildCourierTrackingLink(CourierProvider.CUSTOM, 'CUS-123', null), null);
    });

    it('builds Fulfillio public tracking URLs and returns null for empty tracking codes', () => {
      assert.equal(
        buildFulfillioTrackingUrl(' SF-98451230 '),
        'https://fulfillio.online/tracking?trackingCode=SF-98451230',
      );
      assert.equal(
        buildFulfillioTrackingUrl('SBX-STE-123456', 'https://app.fulfillio.online///'),
        'https://app.fulfillio.online/tracking?trackingCode=SBX-STE-123456',
      );
      assert.equal(buildFulfillioTrackingUrl('   '), null);
      assert.equal(buildFulfillioTrackingUrl(null), null);
    });
  });

  describe('SteadfastAdapter trackingLink resolution', () => {
    it('resolves explicit and fallback trackingLink in bookOrder and bookBulkOrders', async () => {
      const adapter = new SteadfastAdapter();
      const originalFetch = global.fetch;
      const runtimeConfig = {
        provider: CourierProvider.STEADFAST,
        baseUrl: 'https://portal.packzy.com/api/v1',
        isSandbox: false,
        credentials: { apiKey: 'live-api-key', secretKey: 'live-secret-key' },
      };

      try {
        // 1. bookOrder without explicit tracking_link -> fallback URL
        global.fetch = (async () => ({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              status: 200,
              consignment: {
                consignment_id: 9001,
                tracking_code: 'SF-LIVE-9001',
                status: 'in_review',
              },
            }),
        })) as any;

        const single = await adapter.bookOrder(runtimeConfig, {
          orderId: 'ord-1',
          invoice: 'INV-1',
          recipientName: 'Rahim',
          recipientPhone: '01711223344',
          recipientAddress: 'Dhanmondi, Dhaka',
          codAmount: 1200,
        });
        assert.equal(single.consignmentId, '9001');
        assert.equal(single.trackingCode, 'SF-LIVE-9001');
        assert.equal(single.trackingLink, 'https://steadfast.com.bd/t/SF-LIVE-9001');

        // 2. bookBulkOrders with mixed explicit + missing tracking_link
        global.fetch = (async () => ({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              status: 200,
              data: [
                {
                  invoice: 'INV-A',
                  status: 'success',
                  consignment_id: 9101,
                  tracking_code: 'SF-BULK-1',
                  tracking_link: 'https://steadfast.com.bd/t/EXPLICIT-1',
                },
                {
                  invoice: 'INV-B',
                  status: 'success',
                  consignment_id: 9102,
                  tracking_code: 'SF-BULK-2',
                },
              ],
            }),
        })) as any;

        const bulk = await adapter.bookBulkOrders(runtimeConfig, [
          {
            orderId: 'ord-a',
            invoice: 'INV-A',
            recipientName: 'A',
            recipientPhone: '01711223344',
            recipientAddress: 'Dhaka',
            codAmount: 500,
          },
          {
            orderId: 'ord-b',
            invoice: 'INV-B',
            recipientName: 'B',
            recipientPhone: '01711223345',
            recipientAddress: 'Dhaka',
            codAmount: 600,
          },
        ]);

        assert.equal(bulk.length, 2);
        assert.equal(bulk[0].trackingLink, 'https://steadfast.com.bd/t/EXPLICIT-1');
        assert.equal(bulk[1].trackingLink, 'https://steadfast.com.bd/t/SF-BULK-2');
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  describe('ShippingService booking persistence & order.courier_booked webhooks', () => {
    it('persists fallback trackingLink and enqueues order.courier_booked for single & bulk live bookings', async () => {
      const orderRows: Record<string, any> = {
        'ord-live-1': {
          id: 'ord-live-1',
          externalOrderId: 'EXT-LIVE-1',
          merchantId: 'mrc-1',
          status: OrderStatus.PACKED,
          courierProvider: CourierProvider.STEADFAST,
          consignmentId: null,
          trackingCode: null,
          courierTrackingLink: null,
          customerName: 'Karim',
          customerPhone: '01711223344',
          customerAddress: 'Banani, Dhaka',
          codAmount: 1500,
          totalAmount: 1500,
          timeline: [],
          items: [{ variantId: 'v-1', quantity: 1, productTitle: 'Shirt' }],
        },
        'ord-live-2': {
          id: 'ord-live-2',
          externalOrderId: 'EXT-LIVE-2',
          merchantId: 'mrc-1',
          status: OrderStatus.PACKED,
          courierProvider: CourierProvider.STEADFAST,
          consignmentId: null,
          trackingCode: null,
          courierTrackingLink: null,
          customerName: 'Salma',
          customerPhone: '01811223344',
          customerAddress: 'Uttara, Dhaka',
          codAmount: 2100,
          totalAmount: 2100,
          timeline: [],
          items: [{ variantId: 'v-2', quantity: 1, productTitle: 'Kurti' }],
        },
      };

      const liveIntegration = {
        id: 'int-sf-live',
        provider: CourierProvider.STEADFAST,
        displayName: 'Steadfast Courier',
        baseUrl: 'https://portal.packzy.com/api/v1',
        status: CourierConnectionStatus.CONNECTED,
        isSandbox: false,
        encryptedCredentials: encryptJson({ apiKey: 'key-1', secretKey: 'sec-1' }),
        webhookSecret: null,
      };

      const mockPrisma: any = {
        courierIntegration: {
          upsert: async () => liveIntegration,
          findUnique: async () => liveIntegration,
        },
        user: { findUnique: async () => null },
        orderStaffActivity: { create: async ({ data }: any) => data },
        order: {
          findFirst: async ({ where }: any) => {
            const ids = (where?.OR || []).flatMap((c: any) => [c.id, c.externalOrderId]).filter(Boolean);
            return Object.values(orderRows).find((o) => ids.includes(o.id) || ids.includes(o.externalOrderId)) || null;
          },
          findUnique: async ({ where }: any) => orderRows[where.id] || null,
          findMany: async ({ where }: any) => {
            const ids = (where?.OR || []).flatMap((c: any) => c.id?.in || c.externalOrderId?.in || []);
            return Object.values(orderRows).filter(
              (o) => ids.includes(o.id) || ids.includes(o.externalOrderId),
            );
          },
          update: async ({ where, data }: any) => {
            orderRows[where.id] = { ...orderRows[where.id], ...data };
            return orderRows[where.id];
          },
        },
      };

      const emittedWebhooks: Array<{ merchantId: string; event: string; payload: any }> = [];
      const mockQueue: any = {
        enqueueWebhook: async (merchantId: string, event: string, payload: any) => {
          emittedWebhooks.push({ merchantId, event, payload });
          return { id: `q-${emittedWebhooks.length}` };
        },
      };

      const repo = new ShippingRepository(mockPrisma);
      const registry = new CourierAdapterRegistry(
        new SteadfastAdapter(),
        new PathaoAdapter(),
        new RedxAdapter(),
      );
      const service = new ShippingService(repo, registry, {} as any, undefined, undefined, mockQueue);

      const originalFetch = global.fetch;
      try {
        // Single booking
        global.fetch = (async () => ({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              status: 200,
              consignment: {
                consignment_id: 5511,
                tracking_code: 'SF-5511',
                status: 'in_review',
              },
            }),
        })) as any;

        const singleRes = await service.bookConsignment('ord-live-1', CourierProvider.STEADFAST);
        assert.equal(singleRes.trackingLink, 'https://steadfast.com.bd/t/SF-5511');
        assert.equal(
          singleRes.fulfillioTrackingUrl,
          'https://fulfillio.online/tracking?trackingCode=SF-5511',
        );
        assert.equal(
          orderRows['ord-live-1'].courierTrackingLink,
          'https://steadfast.com.bd/t/SF-5511',
        );
        assert.equal(emittedWebhooks.length, 1);
        assert.equal(emittedWebhooks[0].event, 'order.courier_booked');
        assert.equal(emittedWebhooks[0].merchantId, 'mrc-1');
        assert.equal(emittedWebhooks[0].payload.trackingLink, 'https://steadfast.com.bd/t/SF-5511');
        assert.equal(
          emittedWebhooks[0].payload.courierTrackingLink,
          'https://steadfast.com.bd/t/SF-5511',
        );
        assert.equal(
          emittedWebhooks[0].payload.fulfillioTrackingUrl,
          'https://fulfillio.online/tracking?trackingCode=SF-5511',
        );
        assert.equal(emittedWebhooks[0].payload.isSimulated, false);

        // Bulk booking
        global.fetch = (async () => ({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              status: 200,
              data: [
                {
                  invoice: 'EXT-LIVE-2',
                  status: 'success',
                  consignment_id: 5522,
                  tracking_code: 'SF-5522',
                },
              ],
            }),
        })) as any;

        const bulkRes = await service.bookBulkConsignments(
          ['ord-live-2'],
          CourierProvider.STEADFAST,
        );
        assert.equal(bulkRes.succeeded, 1);
        assert.equal(bulkRes.results[0].trackingLink, 'https://steadfast.com.bd/t/SF-5522');
        assert.equal(
          bulkRes.results[0].fulfillioTrackingUrl,
          'https://fulfillio.online/tracking?trackingCode=SF-5522',
        );
        assert.equal(
          orderRows['ord-live-2'].courierTrackingLink,
          'https://steadfast.com.bd/t/SF-5522',
        );
        assert.equal(emittedWebhooks.length, 2);
        assert.equal(emittedWebhooks[1].event, 'order.courier_booked');
        assert.equal(emittedWebhooks[1].payload.trackingCode, 'SF-5522');
        assert.equal(
          emittedWebhooks[1].payload.fulfillioTrackingUrl,
          'https://fulfillio.online/tracking?trackingCode=SF-5522',
        );
      } finally {
        global.fetch = originalFetch;
      }
    });

    it('keeps trackingLink null for SBX- codes in sandbox booking while still emitting fulfillioTrackingUrl', async () => {
      const orderState: any = {
        id: 'ord-sbx-1',
        externalOrderId: 'EXT-SBX-1',
        merchantId: 'mrc-sbx',
        status: OrderStatus.PACKED,
        courierProvider: CourierProvider.STEADFAST,
        consignmentId: null,
        trackingCode: null,
        courierTrackingLink: null,
        codAmount: 900,
        totalAmount: 900,
        timeline: [],
        items: [{ variantId: 'v-1', quantity: 1 }],
      };
      const sandboxIntegration = {
        id: 'int-sf-sbx',
        provider: CourierProvider.STEADFAST,
        displayName: 'Steadfast Courier',
        baseUrl: 'https://portal.packzy.com/api/v1',
        status: CourierConnectionStatus.SANDBOX,
        isSandbox: true,
        encryptedCredentials: null,
        webhookSecret: null,
      };
      const mockPrisma: any = {
        courierIntegration: { upsert: async () => sandboxIntegration, findUnique: async () => sandboxIntegration },
        order: {
          findFirst: async () => orderState,
          findUnique: async () => orderState,
          update: async ({ data }: any) => Object.assign(orderState, data),
        },
      };
      const webhooks: any[] = [];
      const service = new ShippingService(
        new ShippingRepository(mockPrisma),
        new CourierAdapterRegistry(new SteadfastAdapter(), new PathaoAdapter(), new RedxAdapter()),
        {} as any,
        undefined,
        undefined,
        { enqueueWebhook: async (m: string, e: string, p: any) => webhooks.push({ m, e, p }) } as any,
      );

      const res = await service.bookConsignment('ord-sbx-1', CourierProvider.STEADFAST);
      assert.ok(res.trackingCode.startsWith('SBX-'));
      assert.equal(res.trackingLink, null);
      assert.equal(
        res.fulfillioTrackingUrl,
        `https://fulfillio.online/tracking?trackingCode=${encodeURIComponent(res.trackingCode)}`,
      );
      assert.equal(orderState.courierTrackingLink, null);
      assert.equal(webhooks[0].e, 'order.courier_booked');
      assert.equal(webhooks[0].p.trackingLink, null);
      assert.equal(webhooks[0].p.courierTrackingLink, null);
      assert.equal(webhooks[0].p.isSimulated, true);
    });
  });

  describe('ShippingService.processCourierWebhook & getPublicTracking', () => {
    it('forwards trackingLink and fulfillioTrackingUrl in merchant outbound webhooks on inbound courier webhook', async () => {
      const secret = 'wh-secret-live-123';
      const orderState: any = {
        id: 'ord-wh-1',
        externalOrderId: 'EXT-WH-1',
        merchantId: 'mrc-wh-1',
        status: OrderStatus.DISPATCHED,
        courierProvider: CourierProvider.STEADFAST,
        consignmentId: 'CN-777',
        trackingCode: 'SF-777',
        courierTrackingLink: null, // tests fallback resolution
        codAmount: 1850,
        totalAmount: 1850,
        timeline: [],
        orderReturn: null,
        items: [{ variantId: 'var-1', quantity: 1 }],
      };

      const outboundWebhooks: any[] = [];
      const mockRepo: any = {
        findIntegrationByProvider: async () => ({
          provider: CourierProvider.STEADFAST,
          status: CourierConnectionStatus.CONNECTED,
          isSandbox: false,
          baseUrl: 'https://portal.packzy.com/api/v1',
          encryptedCredentials: null,
          webhookSecret: encryptString(secret),
        }),
        findWebhookLogByIdempotencyKey: async () => null,
        createWebhookLog: async (data: any) => ({ id: 'whl-1', ...data }),
        updateWebhookLog: async () => ({}),
        findOrderByCourierRefs: async () => ({ ...orderState }),
        updateOrderFromCourierEvent: async (_id: string, opts: any) => {
          const prev = orderState.status;
          if (opts.status) orderState.status = opts.status;
          if (opts.courierDeliveryStatus) orderState.courierDeliveryStatus = opts.courierDeliveryStatus;
          return { ...orderState, previousStatus: prev };
        },
      };
      const mockBilling: any = {
        recordCompletedOrderEarning: async () => {},
        reverseOrderEarning: async () => {},
      };
      const mockQueue: any = {
        enqueueWebhook: async (merchantId: string, event: string, payload: any) => {
          outboundWebhooks.push({ merchantId, event, payload });
          return { id: 'job-1' };
        },
      };

      const service = new ShippingService(
        mockRepo,
        new CourierAdapterRegistry(new SteadfastAdapter(), new PathaoAdapter(), new RedxAdapter()),
        mockBilling,
        undefined,
        undefined,
        mockQueue,
      );

      const payload = {
        notification_type: 'delivery_status',
        consignment_id: 'CN-777',
        invoice: 'EXT-WH-1',
        tracking_code: 'SF-777',
        status: 'delivered',
        tracking_message: 'Delivered to recipient',
      };
      const rawBody = JSON.stringify(payload);
      const signature = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

      const res = await service.processCourierWebhook('STEADFAST', payload, rawBody, {
        'x-signature': signature,
      });

      assert.equal(res.newStatus, OrderStatus.DELIVERED);
      assert.equal(outboundWebhooks.length, 1);
      assert.equal(outboundWebhooks[0].event, 'order.delivered');
      assert.equal(outboundWebhooks[0].payload.trackingLink, 'https://steadfast.com.bd/t/SF-777');
      assert.equal(
        outboundWebhooks[0].payload.courierTrackingLink,
        'https://steadfast.com.bd/t/SF-777',
      );
      assert.equal(
        outboundWebhooks[0].payload.fulfillioTrackingUrl,
        'https://fulfillio.online/tracking?trackingCode=SF-777',
      );
      assert.equal(outboundWebhooks[0].payload.trackingMessage, 'Delivered to recipient');
    });

    it('resolves fallback trackingLink, fulfillioTrackingUrl, and sanitized timeline in getPublicTracking without leaking PII or financials', async () => {
      const mockRepo: any = {
        getOrderByTrackingCode: async () => ({
          trackingCode: 'SF-PUB-99',
          consignmentId: 'CN-SECRET-99',
          courierTrackingLink: null,
          status: OrderStatus.DISPATCHED,
          courierDeliveryStatus: 'in_transit',
          courierProvider: CourierProvider.STEADFAST,
          merchant: { businessName: 'Dhaka Fashion' },
          city: 'Dhaka',
          codAmount: 3200,
          totalAmount: 3200,
          customerName: 'Hidden Name',
          customerPhone: '01700000000',
          customerAddress: 'Secret House 12',
          timeline: [
            {
              status: 'COURIER_BOOKED',
              message: 'Parcel booked with STEADFAST',
              timestamp: '2026-12-15T10:00:00.000Z',
              consignmentId: 'CN-SECRET-99',
              actor: 'Staff A',
            },
            {
              stage: 'DISPATCHED',
              note: 'Handed over to courier',
              timestamp: '2026-12-15T12:00:00.000Z',
              customerPhone: '01700000000',
            },
          ],
          updatedAt: new Date('2026-12-15T12:00:00.000Z'),
        }),
      };

      const service = new ShippingService(mockRepo, {} as any, {} as any);
      const pub: any = await service.getPublicTracking('SF-PUB-99');

      assert.equal(pub.trackingCode, 'SF-PUB-99');
      assert.equal(pub.trackingLink, 'https://steadfast.com.bd/t/SF-PUB-99');
      assert.equal(
        pub.fulfillioTrackingUrl,
        'https://fulfillio.online/tracking?trackingCode=SF-PUB-99',
      );
      assert.equal(pub.consignmentId, undefined);
      assert.equal(pub.codAmount, undefined);
      assert.equal(pub.totalAmount, undefined);
      assert.equal(pub.customerName, undefined);
      assert.equal(pub.customerPhone, undefined);
      assert.equal(pub.customerAddress, undefined);
      assert.deepEqual(pub.timeline, [
        {
          status: 'COURIER_BOOKED',
          message: 'Parcel booked with STEADFAST',
          timestamp: '2026-12-15T10:00:00.000Z',
        },
        {
          status: 'DISPATCHED',
          message: 'Handed over to courier',
          timestamp: '2026-12-15T12:00:00.000Z',
        },
      ]);
    });
  });

  describe('OrderService tracking fallback & dispatch webhook', () => {
    it('populates fallback courierTrackingLink on listOrders/getOrderById when trackingCode exists and null when cleared', async () => {
      const orders = [
        {
          id: 'ord-f1',
          merchantId: 'mrc-1',
          courierProvider: CourierProvider.STEADFAST,
          trackingCode: 'SF-FALLBACK-1',
          courierTrackingLink: null,
          status: OrderStatus.DISPATCHED,
        },
        {
          id: 'ord-f2',
          merchantId: 'mrc-1',
          courierProvider: CourierProvider.STEADFAST,
          trackingCode: null,
          courierTrackingLink: null,
          status: OrderStatus.CANCELLED,
        },
      ];
      const mockRepo: any = {
        findManyWithFilters: async () => orders,
        countWithFilters: async () => orders.length,
        findById: async (id: string) => orders.find((o) => o.id === id) || null,
      };
      const service = new OrderService(mockRepo, {} as any, {} as any, {} as any);

      const listed = await service.listOrders({ page: 1, limit: 20 });
      assert.equal(listed.items[0].courierTrackingLink, 'https://steadfast.com.bd/t/SF-FALLBACK-1');
      assert.equal(listed.items[1].courierTrackingLink, null);

      const single = await service.getOrderById('ord-f1');
      assert.equal(single.courierTrackingLink, 'https://steadfast.com.bd/t/SF-FALLBACK-1');
    });

    it('enqueues order.dispatched with tracking links when updateOrderStatus transitions to DISPATCHED', async () => {
      const orderRow = {
        id: 'ord-disp-1',
        externalOrderId: 'EXT-DISP-1',
        merchantId: 'mrc-1',
        status: OrderStatus.PACKED,
        courierProvider: CourierProvider.STEADFAST,
        courierDeliveryStatus: 'in_review',
        consignmentId: 'CN-555',
        trackingCode: 'SF-555',
        courierTrackingLink: null,
        codAmount: 1100,
        items: [],
      };
      const webhooks: any[] = [];
      const mockRepo: any = {
        findById: async () => ({ ...orderRow }),
        findStaffByIdOrCode: async () => null,
        updateStatus: async (id: string, status: OrderStatus) => ({ ...orderRow, id, status }),
        recordStaffActivity: async () => ({}),
      };
      const mockQueue: any = {
        enqueueWebhook: async (merchantId: string, event: string, payload: any) => {
          webhooks.push({ merchantId, event, payload });
          return { id: 'q-disp' };
        },
      };
      const service = new OrderService(
        mockRepo,
        {} as any,
        { recordCompletedOrderEarning: async () => {}, reverseOrderEarning: async () => {} } as any,
        {} as any,
        undefined,
        mockQueue,
      );

      await service.updateOrderStatus('ord-disp-1', OrderStatus.DISPATCHED);
      assert.equal(webhooks.length, 1);
      assert.equal(webhooks[0].event, 'order.dispatched');
      assert.equal(webhooks[0].payload.trackingLink, 'https://steadfast.com.bd/t/SF-555');
      assert.equal(webhooks[0].payload.courierTrackingLink, 'https://steadfast.com.bd/t/SF-555');
      assert.equal(
        webhooks[0].payload.fulfillioTrackingUrl,
        'https://fulfillio.online/tracking?trackingCode=SF-555',
      );
    });
  });
});
