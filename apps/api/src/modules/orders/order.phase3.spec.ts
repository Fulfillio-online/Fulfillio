import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { FraudRiskLevel, OrderStatus } from '@fulfillio/contracts';
import { OrderService } from './order.service';

function createInMemoryRedisMock() {
  const store = new Map<string, string>();
  return {
    store,
    isAvailable: () => true,
    get: async (key: string) => store.get(key) ?? null,
    set: async (key: string, value: string) => {
      store.set(key, value);
      return true;
    },
    setNx: async (key: string, value: string) => {
      if (store.has(key)) return false;
      store.set(key, value);
      return true;
    },
    del: async (key: string) => {
      store.delete(key);
      return true;
    },
  };
}

describe('Phase 3 — Redis Idempotency, Real Fraud Ratio & Fail-Closed Tenant Resolution', () => {
  it('deduplicates concurrent and repeated order creations across two OrderService instances via Redis', async () => {
    const sharedRedis = createInMemoryRedisMock();
    let createCalls = 0;
    let reserveCalls = 0;

    const merchant = {
      id: 'm-uuid-201',
      merchantCode: 'MC-201',
      businessName: 'Redis Test Store',
      baseHandlingFee: 45,
    };

    const variant = {
      id: 'var-redis-1',
      productId: 'prod-redis-1',
      sku: 'MC-201-TEE-BLK-M',
      title: 'Black / M',
      price: 600,
      product: { id: 'prod-redis-1', title: 'Cotton Tee' },
    };

    const mockPrisma: any = {
      merchant: { findFirst: async () => merchant },
      productVariant: { findFirst: async () => variant },
    };

    const mockOrderRepo: any = {
      countCustomerOrders: async () => 0,
      createOrderWithItems: async (data: any) => {
        createCalls += 1;
        await new Promise((r) => setTimeout(r, 40));
        return { id: `ORD-REDIS-${createCalls}`, ...data };
      },
    };

    const mockInventoryService: any = {
      reserveStockForOrder: async () => {
        reserveCalls += 1;
        return true;
      },
    };

    // Two separate API replicas sharing the same Redis
    const replicaA = new OrderService(
      mockOrderRepo,
      mockInventoryService,
      {} as any,
      mockPrisma,
      sharedRedis as any,
    );
    const replicaB = new OrderService(
      mockOrderRepo,
      mockInventoryService,
      {} as any,
      mockPrisma,
      sharedRedis as any,
    );

    const payload = {
      idempotencyKey: 'idem-multi-replica-999',
      externalOrderId: 'EXT-999',
      customerName: 'Distributed Buyer',
      customerPhone: '01711223344',
      customerAddress: 'Uttara, Dhaka',
      memoCode: 'MEMO-DEFAULT',
      items: [{ variantId: 'var-redis-1', quantity: 1, unitPrice: 600 }],
    };

    // Concurrent calls hit Replica A and Replica B simultaneously
    const [resA, resB] = await Promise.all([
      replicaA.createOrder('MC-201', payload),
      replicaB.createOrder('MC-201', payload),
    ]);

    // Later retry on Replica B returns cached result directly from Redis
    const resC = await replicaB.createOrder('MC-201', payload);

    assert.equal(createCalls, 1);
    assert.equal(reserveCalls, 1);
    assert.equal(resA.id, 'ORD-REDIS-1');
    assert.equal(resB.id, 'ORD-REDIS-1');
    assert.equal(resC.id, 'ORD-REDIS-1');
  });

  it('evaluates fraud ratio strictly from real internal PostgreSQL history without 000/666 phone-hash simulation', async () => {
    delete process.env.BD_COURIER_FRAUD_API_KEY;

    const historyByPhone: Record<string, { delivered: number; cancelled: number }> = {
      '01711000000': { delivered: 0, cancelled: 0 }, // ends in 000 — previously faked HIGH_RISK_FRAUD
      '01711666666': { delivered: 4, cancelled: 0 }, // ends in 666 — previously faked HIGH_RISK_FRAUD
      '01722334455': { delivered: 1, cancelled: 3 }, // 25% -> HIGH_RISK_FRAUD
      '01733445566': { delivered: 2, cancelled: 1 }, // 67% -> MODERATE_RISK
    };

    const mockOrderRepo: any = {
      countCustomerOrders: async (cleanPhone: string, status: OrderStatus | OrderStatus[]) => {
        const entry = historyByPhone[cleanPhone] || { delivered: 0, cancelled: 0 };
        return Array.isArray(status) ? entry.cancelled : entry.delivered;
      },
    };

    const service = new OrderService(mockOrderRepo, {} as any, {} as any, {} as any);

    // 1. Brand-new customer ending in 000 has 0 parcels and defaults to SAFE (100%)
    const newCustomer = await service.evaluateCustomerFraudRatio('01711000000');
    assert.equal(newCustomer.totalParcels, 0);
    assert.equal(newCustomer.deliveredParcels, 0);
    assert.equal(newCustomer.cancelledParcels, 0);
    assert.equal(newCustomer.successRatio, 100);
    assert.equal(newCustomer.riskLevel, FraudRiskLevel.SAFE);
    assert.deepEqual(newCustomer.couriers, {
      steadfast: { delivered: 0, cancelled: 0 },
      pathao: { delivered: 0, cancelled: 0 },
      redx: { delivered: 0, cancelled: 0 },
    });

    // 2. Reliable customer ending in 666 with 4 delivered, 0 cancelled -> SAFE
    const reliableCustomer = await service.evaluateCustomerFraudRatio('01711666666');
    assert.equal(reliableCustomer.totalParcels, 4);
    assert.equal(reliableCustomer.deliveredParcels, 4);
    assert.equal(reliableCustomer.cancelledParcels, 0);
    assert.equal(reliableCustomer.successRatio, 100);
    assert.equal(reliableCustomer.riskLevel, FraudRiskLevel.SAFE);

    // 3. Real high-risk customer (1 delivered, 3 returned/cancelled = 25%) -> HIGH_RISK_FRAUD
    const highRisk = await service.evaluateCustomerFraudRatio('01722334455');
    assert.equal(highRisk.totalParcels, 4);
    assert.equal(highRisk.deliveredParcels, 1);
    assert.equal(highRisk.cancelledParcels, 3);
    assert.equal(highRisk.successRatio, 25);
    assert.equal(highRisk.riskLevel, FraudRiskLevel.HIGH_RISK_FRAUD);

    // 4. Real moderate-risk customer (2 delivered, 1 returned/cancelled = 67%) -> MODERATE_RISK
    const moderateRisk = await service.evaluateCustomerFraudRatio('01733445566');
    assert.equal(moderateRisk.totalParcels, 3);
    assert.equal(moderateRisk.successRatio, 67);
    assert.equal(moderateRisk.riskLevel, FraudRiskLevel.MODERATE_RISK);
  });

  it('fails closed in resolveMerchant when merchant identifier is missing or unknown (no MC-101 fallback)', async () => {
    const mockPrisma: any = {
      merchant: {
        findFirst: async () => null,
      },
    };
    const service = new OrderService({} as any, {} as any, {} as any, mockPrisma);

    await assert.rejects(() => service.resolveMerchant(''), ForbiddenException);
    await assert.rejects(() => service.resolveMerchant(undefined), ForbiddenException);
    await assert.rejects(() => service.resolveMerchant('MC-NONEXISTENT'), NotFoundException);
  });

  it('batch-enriches listOrders and getOrderById with memoBranding (logoUrl, email, resellerName, phone, address) from matched MemoTemplate', async () => {
    let findManyCalls = 0;
    const mockOrders = [
      {
        id: 'ORD-MEMO-1',
        merchantId: 'mrc-1',
        memoCode: 'memo-vip', // lowercase to verify case-insensitive match
        status: OrderStatus.PACKED,
        merchant: {
          businessName: 'Fallback Store',
          email: 'merchant@fallback.test',
          logoUrl: 'https://cdn.example.com/merchant-fallback.png',
        },
      },
      {
        id: 'ORD-MEMO-2',
        merchantId: 'mrc-1',
        memoCode: 'MEMO-UNKNOWN', // falls back to merchant default template
        status: OrderStatus.PACKED,
        merchant: {
          businessName: 'Fallback Store',
          email: 'merchant@fallback.test',
          logoUrl: 'https://cdn.example.com/merchant-fallback.png',
        },
      },
    ];

    const mockOrderRepo: any = {
      findManyWithFilters: async () => mockOrders,
      countWithFilters: async () => mockOrders.length,
      findById: async (id: string) => mockOrders.find((o) => o.id === id) || null,
    };

    const mockPrisma: any = {
      memoTemplate: {
        findMany: async ({ where }: any) => {
          findManyCalls += 1;
          assert.deepEqual(where, { merchantId: { in: ['mrc-1'] } });
          return [
            {
              merchantId: 'mrc-1',
              memoCode: 'MEMO-VIP',
              isDefault: false,
              layout: {
                resellerName: 'VIP Brand Top',
                email: 'top-vip@brand.test',
                logoUrl: 'https://cdn.example.com/top-logo.png',
                header: {
                  showLogo: true,
                  storeName: 'VIP Brand Header',
                  phone: '01799000111',
                  email: 'vip-orders@brand.test',
                  address: 'Gulshan 2, Dhaka',
                  logoUrl: 'https://cdn.example.com/vip-memo-logo.png',
                },
              },
            },
            {
              merchantId: 'mrc-1',
              memoCode: 'MEMO-DEFAULT',
              isDefault: true,
              layout: {
                resellerName: 'Default Memo Brand',
                phone: '01788000222',
                email: 'default-memo@brand.test',
                address: 'Banani, Dhaka',
                logoUrl: 'https://cdn.example.com/default-memo-logo.png',
              },
            },
          ];
        },
      },
    };

    const service = new OrderService(mockOrderRepo, {} as any, {} as any, mockPrisma);

    const listed = await service.listOrders({ page: 1, limit: 20 });
    assert.equal(findManyCalls, 1);
    assert.equal(listed.items.length, 2);

    // Order 1 matched MEMO-VIP case-insensitively (prefers header fields over top-level layout)
    assert.deepEqual(listed.items[0].memoBranding, {
      resellerName: 'VIP Brand Header',
      phone: '01799000111',
      email: 'vip-orders@brand.test',
      address: 'Gulshan 2, Dhaka',
      logoUrl: 'https://cdn.example.com/vip-memo-logo.png',
    });

    // Order 2 fell back to merchant's isDefault template
    assert.deepEqual(listed.items[1].memoBranding, {
      resellerName: 'Default Memo Brand',
      phone: '01788000222',
      email: 'default-memo@brand.test',
      address: 'Banani, Dhaka',
      logoUrl: 'https://cdn.example.com/default-memo-logo.png',
    });

    // getOrderById also attaches memoBranding
    const single: any = await service.getOrderById('ORD-MEMO-1');
    assert.equal(single.memoBranding?.logoUrl, 'https://cdn.example.com/vip-memo-logo.png');
    assert.equal(single.memoBranding?.email, 'vip-orders@brand.test');
  });

  it('populates memoBranding.note from layout.note, layout.footer.terms, or layout.footer.thankYouMessage', async () => {
    const mockOrders = [
      {
        id: 'ORD-NOTE-TOP',
        merchantId: 'mrc-note',
        memoCode: 'MEMO-TOP-NOTE',
        status: OrderStatus.PACKED,
      },
      {
        id: 'ORD-NOTE-TERMS',
        merchantId: 'mrc-note',
        memoCode: 'MEMO-TERMS-NOTE',
        status: OrderStatus.PACKED,
      },
      {
        id: 'ORD-NOTE-TY',
        merchantId: 'mrc-note',
        memoCode: 'MEMO-TY-NOTE',
        status: OrderStatus.PACKED,
      },
    ];

    const mockOrderRepo: any = {
      findManyWithFilters: async () => mockOrders,
      countWithFilters: async () => mockOrders.length,
      findById: async (id: string) => mockOrders.find((o) => o.id === id) || null,
    };

    const mockPrisma: any = {
      memoTemplate: {
        findMany: async () => [
          {
            merchantId: 'mrc-note',
            memoCode: 'MEMO-TOP-NOTE',
            isDefault: false,
            layout: {
              note: '  Top-level memo note  ',
              footer: { terms: 'Fallback terms', thankYouMessage: 'Fallback thanks' },
            },
          },
          {
            merchantId: 'mrc-note',
            memoCode: 'MEMO-TERMS-NOTE',
            isDefault: false,
            layout: {
              footer: { terms: '  7-day return policy  ', thankYouMessage: 'Thanks!' },
            },
          },
          {
            merchantId: 'mrc-note',
            memoCode: 'MEMO-TY-NOTE',
            isDefault: false,
            layout: {
              footer: { thankYouMessage: '  Thank you for ordering!  ' },
            },
          },
        ],
      },
    };

    const service = new OrderService(mockOrderRepo, {} as any, {} as any, mockPrisma);
    const listed = await service.listOrders({ page: 1, limit: 20 });

    assert.equal(listed.items[0].memoBranding?.note, 'Top-level memo note');
    assert.equal(listed.items[1].memoBranding?.note, '7-day return policy');
    assert.equal(listed.items[2].memoBranding?.note, 'Thank you for ordering!');
  });
});
