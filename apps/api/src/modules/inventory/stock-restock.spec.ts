import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { InventoryRepository } from './inventory.repository';
import { InventoryService } from './inventory.service';

function createMultiVariantRestockHarness() {
  const stockByVariant: Record<string, number> = {
    'v-blk-m': 10,
    'v-blk-l': 5,
    'v-wht-xl': 20,
  };

  const makeVariant = (id: string, sku: string, color: string, size: string) => ({
    id,
    productId: 'prod-tee-1',
    sku,
    title: `${color} / ${size}`,
    defaultBinCode: 'A-01-02',
    price: 750,
    wholesalePrice: 400,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    attributes: {
      color,
      size,
      hex: color === 'Black' ? '#111827' : '#ffffff',
      declaredStock: stockByVariant[id],
      stock: stockByVariant[id],
    } as Record<string, any>,
    get inventoryItems() {
      return [
        {
          id: `inv-${id}`,
          variantId: id,
          locationId: 'loc-1',
          quantityAvailable: stockByVariant[id],
          quantityReserved: 0,
          quantityDamaged: 0,
        },
      ];
    },
  });

  const variants = [
    makeVariant('v-blk-m', 'MC-107-TSH-01-BLK-M', 'Black', 'M'),
    makeVariant('v-blk-l', 'MC-107-TSH-01-BLK-L', 'Black', 'L'),
    makeVariant('v-wht-xl', 'MC-107-TSH-01-WHT-XL', 'White', 'XL'),
  ];

  const product: any = {
    id: 'prod-tee-1',
    merchantId: 'merch-107',
    title: 'Heavyweight Tee',
    baseSku: 'TSH-01',
    status: 'STOCK_STORED',
    lifecycleStatus: 'ACTIVE',
    sellingPrice: 750,
    purchasePrice: 400,
    isSuspended: false,
    merchant: {
      id: 'merch-107',
      merchantCode: 'MC-107',
      businessName: 'Supplyro Merchant',
    },
    variants,
  };

  const requests = new Map<string, any>();
  const transactions: any[] = [];
  const auditLogs: any[] = [];
  const dispatchedWebhooks: Array<{ merchantId: string; event: string; data: Record<string, any> }> =
    [];
  let reqSeq = 1;

  const mockPrisma: any = {
    merchant: {
      findFirst: async () => product.merchant,
    },
    inventoryLocation: {
      upsert: async () => ({ id: 'loc-1', binCode: 'A-01-01' }),
    },
    product: {
      findFirst: async () => ({
        ...product,
        variants: variants.map((v) => ({
          ...v,
          attributes: { ...v.attributes },
          inventoryItems: v.inventoryItems,
        })),
      }),
      findUnique: async () => ({
        ...product,
        variants: variants.map((v) => ({
          ...v,
          attributes: { ...v.attributes },
          inventoryItems: v.inventoryItems,
        })),
      }),
      update: async ({ data }: any) => {
        Object.assign(product, data);
        return product;
      },
    },
    productVariant: {
      findMany: async () =>
        variants.map((v) => ({
          ...v,
          attributes: { ...v.attributes },
          inventoryItems: v.inventoryItems,
        })),
      update: async ({ where, data }: any) => {
        const target = variants.find((v) => v.id === where.id);
        if (target && data?.attributes) {
          target.attributes = data.attributes;
        }
        return target;
      },
    },
    inventoryItem: {
      upsert: async ({ where, update, create }: any) => {
        const vId = where.variantId_locationId.variantId;
        stockByVariant[vId] = update?.quantityAvailable ?? create?.quantityAvailable ?? 0;
        return { id: `inv-${vId}`, variantId: vId, quantityAvailable: stockByVariant[vId] };
      },
      update: async () => undefined,
    },
    inventoryAuditLog: {
      create: async ({ data }: any) => {
        auditLogs.push(data);
        return data;
      },
    },
    inventoryTransaction: {
      create: async ({ data }: any) => {
        transactions.push(data);
        return data;
      },
    },
    productEditRequest: {
      create: async ({ data }: any) => {
        const rec = {
          id: `rst-req-${reqSeq++}`,
          createdAt: new Date(),
          ...data,
          product: {
            id: product.id,
            merchantId: product.merchantId,
            title: product.title,
            baseSku: product.baseSku,
            status: product.status,
            lifecycleStatus: product.lifecycleStatus,
            imageUrl: '',
            merchant: product.merchant,
          },
        };
        requests.set(rec.id, rec);
        return rec;
      },
      findMany: async ({ where }: any) => {
        return Array.from(requests.values()).filter((r) => {
          if (where?.merchantId && r.merchantId !== where.merchantId) return false;
          if (where?.status && r.status !== where.status) return false;
          return true;
        });
      },
      findUnique: async ({ where }: any) => requests.get(where.id) || null,
      updateMany: async ({ where, data }: any) => {
        const existing = requests.get(where.id);
        if (!existing || existing.status !== where.status) {
          return { count: 0 };
        }
        requests.set(where.id, { ...existing, ...data });
        return { count: 1 };
      },
      update: async ({ where, data }: any) => {
        const existing = requests.get(where.id);
        const updated = { ...existing, ...data };
        requests.set(where.id, updated);
        return updated;
      },
    },
  };

  mockPrisma.$transaction = async (cb: any) => cb(mockPrisma);

  const mockNotifications: any = {
    async dispatch(payload: any) {
      dispatchedWebhooks.push(payload);
    },
  };

  const repo = new InventoryRepository(mockPrisma);
  const service = new InventoryService(repo, mockNotifications);

  return {
    repo,
    service,
    stockByVariant,
    variants,
    transactions,
    auditLogs,
    dispatchedWebhooks,
    setStock(variantId: string, qty: number) {
      stockByVariant[variantId] = qty;
      const v = variants.find((cand) => cand.id === variantId);
      if (v) {
        v.attributes.declaredStock = qty;
        v.attributes.stock = qty;
      }
    },
  };
}

describe('Multi-variant RESTOCK request, approval, rejection & signed webhooks', () => {
  it('matches merchant-prefixed/suffix SKUs & color+size, persists externalRef, applies live deltas on approval, and emits restock.approved webhook', async () => {
    const h = createMultiVariantRestockHarness();

    // Submit without requestedQty; use unprefixed Supplyro SKU, suffix SKU, and color+size
    const created: any = await h.service.submitStockManageRequest('prod-tee-1', 'MC-107', {
      operationType: 'RESTOCK',
      externalRef: 'SUP-RST-2026-001',
      note: 'Restock shipment from supplier',
      items: [
        { variantSku: 'TSH-01-BLK-M', addQuantity: 25 },
        { variantSku: 'BLK-L', addQuantity: 15 },
        { color: 'White', size: 'XL', addQuantity: 30 },
      ],
    });

    assert.equal(created.status, 'PENDING');
    assert.equal(created.externalRef, 'SUP-RST-2026-001');
    assert.equal(created.requestedChanges.externalRef, 'SUP-RST-2026-001');
    assert.equal(created.requestedChanges.requestedQty, 70);
    assert.equal(created.requestedChanges.adjustments.length, 3);
    assert.deepEqual(
      created.requestedChanges.adjustments.map((a: any) => ({
        variantId: a.variantId,
        addQuantity: a.addQuantity,
        previousQuantity: a.previousQuantity,
        newQuantity: a.newQuantity,
      })),
      [
        { variantId: 'v-blk-m', addQuantity: 25, previousQuantity: 10, newQuantity: 35 },
        { variantId: 'v-blk-l', addQuantity: 15, previousQuantity: 5, newQuantity: 20 },
        { variantId: 'v-wht-xl', addQuantity: 30, previousQuantity: 20, newQuantity: 50 },
      ],
    );

    // Stock must remain unchanged before admin approval
    assert.deepEqual(h.stockByVariant, { 'v-blk-m': 10, 'v-blk-l': 5, 'v-wht-xl': 20 });

    // listStockManageRequests returns externalRef
    const listed: any[] = await h.service.listStockManageRequests('MC-107', 'PENDING');
    assert.equal(listed.length, 1);
    assert.equal(listed[0].externalRef, 'SUP-RST-2026-001');
    assert.equal(listed[0].requestedChanges.externalRef, 'SUP-RST-2026-001');

    // Simulate orders depleting live stock BEFORE warehouse approves
    h.setStock('v-blk-m', 4);
    h.setStock('v-blk-l', 2);
    h.setStock('v-wht-xl', 18);

    const reviewResult = await h.service.reviewStockManageRequest(
      created.id,
      'admin-wh-1',
      'APPROVE',
    );

    assert.equal(reviewResult.request.status, 'APPROVED');
    // Fresh liveQty + addQuantity applied to every variant
    assert.deepEqual(h.stockByVariant, {
      'v-blk-m': 29, // 4 + 25
      'v-blk-l': 17, // 2 + 15
      'v-wht-xl': 48, // 18 + 30
    });

    // Inventory transaction records RESTOCK_IN with total added qty (70)
    assert.equal(h.transactions.length, 1);
    assert.equal(h.transactions[0].transactionType, 'RESTOCK_IN');
    assert.equal(h.transactions[0].quantity, 70);

    // Webhook restock.approved emitted with full snapshot & items
    assert.equal(h.dispatchedWebhooks.length, 1);
    const wh = h.dispatchedWebhooks[0];
    assert.equal(wh.merchantId, 'merch-107');
    assert.equal(wh.event, 'restock.approved');
    assert.equal(wh.data.restockRequestId, created.id);
    assert.equal(wh.data.externalRef, 'SUP-RST-2026-001');
    assert.equal(wh.data.status, 'APPROVED');
    assert.equal(wh.data.acceptedTotalQty, 70);
    assert.equal(wh.data.totalStock, 94); // 29 + 17 + 48
    assert.deepEqual(wh.data.items, [
      {
        variantId: 'v-blk-m',
        sku: 'MC-107-TSH-01-BLK-M',
        color: 'Black',
        size: 'M',
        addedQty: 25,
        newStock: 29,
      },
      {
        variantId: 'v-blk-l',
        sku: 'MC-107-TSH-01-BLK-L',
        color: 'Black',
        size: 'L',
        addedQty: 15,
        newStock: 17,
      },
      {
        variantId: 'v-wht-xl',
        sku: 'MC-107-TSH-01-WHT-XL',
        color: 'White',
        size: 'XL',
        addedQty: 30,
        newStock: 48,
      },
    ]);
    assert.equal(wh.data.variants.length, 3);
    assert.equal(
      wh.data.variants.find((v: any) => v.id === 'v-blk-m')?.stock,
      29,
    );
  });

  it('rejects a RESTOCK request without mutating stock and emits restock.rejected webhook', async () => {
    const h = createMultiVariantRestockHarness();

    const created: any = await h.service.submitStockManageRequest('prod-tee-1', 'MC-107', {
      operationType: 'RESTOCK',
      externalRef: 'SUP-RST-2026-002',
      items: [{ variantSku: 'TSH-01-BLK-M', addQuantity: 12 }],
    });

    const rejected = await h.service.reviewStockManageRequest(
      created.id,
      'admin-wh-1',
      'REJECT',
      'Carton arrived damaged during intake QC',
    );

    assert.equal(rejected.request.status, 'REJECTED');
    assert.deepEqual(h.stockByVariant, { 'v-blk-m': 10, 'v-blk-l': 5, 'v-wht-xl': 20 });
    assert.equal(h.transactions.length, 0);

    assert.equal(h.dispatchedWebhooks.length, 1);
    const wh = h.dispatchedWebhooks[0];
    assert.equal(wh.event, 'restock.rejected');
    assert.equal(wh.data.restockRequestId, created.id);
    assert.equal(wh.data.externalRef, 'SUP-RST-2026-002');
    assert.equal(wh.data.status, 'REJECTED');
    assert.equal(wh.data.reason, 'Carton arrived damaged during intake QC');
  });

  it('preserves backwards-compatible single-variant RESTOCK flow and emits restock.approved webhook', async () => {
    const h = createMultiVariantRestockHarness();

    const created: any = await h.service.submitStockManageRequest('prod-tee-1', 'MC-107', {
      operationType: 'RESTOCK',
      requestedQty: 14,
      variantId: 'v-blk-l',
      color: 'Black',
      size: 'L',
      carrier: 'Steadfast',
      trackingRef: 'TRK-991',
    });

    assert.equal(created.requestedChanges.requestedQty, 14);
    assert.equal(created.requestedChanges.adjustments.length, 1);

    const approved = await h.service.reviewStockManageRequest(created.id, 'admin-1', 'APPROVE');
    assert.equal(approved.request.status, 'APPROVED');
    assert.equal(h.stockByVariant['v-blk-l'], 19); // 5 + 14
    assert.equal(h.stockByVariant['v-blk-m'], 10);
    assert.equal(h.dispatchedWebhooks.length, 1);
    assert.equal(h.dispatchedWebhooks[0].event, 'restock.approved');
    assert.equal(h.dispatchedWebhooks[0].data.acceptedTotalQty, 14);
  });

  it('rejects invalid item quantities and unmatched variants on multi-variant products', async () => {
    const h = createMultiVariantRestockHarness();

    await assert.rejects(
      () =>
        h.service.submitStockManageRequest('prod-tee-1', 'MC-107', {
          operationType: 'RESTOCK',
          items: [{ variantSku: 'TSH-01-BLK-M', addQuantity: 0 }],
        }),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        h.service.submitStockManageRequest('prod-tee-1', 'MC-107', {
          operationType: 'RESTOCK',
          items: [{ variantSku: 'DOES-NOT-EXIST', color: 'Purple', size: 'XXXL', addQuantity: 5 }],
        }),
      BadRequestException,
    );

    // Unknown SKU without color/size must NOT silently credit variants[0]
    await assert.rejects(
      () =>
        h.service.submitStockManageRequest('prod-tee-1', 'MC-107', {
          operationType: 'RESTOCK',
          items: [{ variantSku: 'NON-EXISTENT-SKU', addQuantity: 5 }],
        }),
      BadRequestException,
    );

    // Existing color ("Black") with non-existent size ("XXXL") must NOT silently match "Black / M"
    await assert.rejects(
      () =>
        h.service.submitStockManageRequest('prod-tee-1', 'MC-107', {
          operationType: 'RESTOCK',
          items: [{ variantSku: 'BAD-SKU', color: 'Black', size: 'XXXL', addQuantity: 5 }],
        }),
      BadRequestException,
    );

    assert.deepEqual(h.stockByVariant, { 'v-blk-m': 10, 'v-blk-l': 5, 'v-wht-xl': 20 });
  });
});
