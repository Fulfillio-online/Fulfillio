import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { ProductRepository } from './product.repository';
import { InventoryRepository } from './inventory.repository';

describe('InventoryService & ProductRepository — images backfill & lifecycle webhooks', () => {
  it('updateProductImages updates stocked/published product media and variant images while enforcing merchant scope', async () => {
    const store = {
      product: {
        id: 'prod-stocked-1',
        merchantId: 'merch-107',
        baseSku: 'DHA-SKT-002',
        title: 'Corduroy Shacket | Moss',
        status: 'STOCK_STORED',
        lifecycleStatus: 'ACTIVE',
        imageUrl: null as string | null,
        images: [] as string[],
      },
      variants: [
        {
          id: 'var-1',
          productId: 'prod-stocked-1',
          sku: 'MC-107-DHA-SKT-002-MOS-M',
          title: 'Moss / M',
          imageUrl: null as string | null,
          attributes: { color: 'Moss', size: 'M' },
          inventoryItems: [{ quantityAvailable: 200 }],
        },
      ],
    };

    const mockPrisma: any = {
      product: {
        async findFirst({ where }: any) {
          const checkMerchant = !where?.AND || where.AND[0].merchantId === store.product.merchantId;
          if (!checkMerchant) return null;
          return {
            ...store.product,
            variants: store.variants.map((v) => ({ ...v })),
          };
        },
        async update({ data }: any) {
          if (data.imageUrl !== undefined) store.product.imageUrl = data.imageUrl;
          if (data.images !== undefined) store.product.images = data.images;
          return { ...store.product };
        },
      },
      productVariant: {
        async update({ where, data }: any) {
          const target = store.variants.find((v) => v.id === where.id);
          if (target && data.imageUrl !== undefined) {
            target.imageUrl = data.imageUrl;
          }
          return target;
        },
      },
    };

    const productRepo = new ProductRepository(mockPrisma);
    const invRepo = new InventoryRepository(mockPrisma, productRepo);
    const service = new InventoryService(invRepo);

    // Cross-tenant attempt fails with NotFoundException
    await assert.rejects(
      () =>
        service.updateProductImages('prod-stocked-1', 'merch-other', {
          imageUrl: 'https://cdn.example.com/shacket.jpg',
        }),
      NotFoundException,
    );

    // Unsafe URL is rejected
    await assert.rejects(
      () =>
        service.updateProductImages('prod-stocked-1', 'merch-107', {
          imageUrl: 'javascript:alert(1)',
        }),
      BadRequestException,
    );

    // Valid update succeeds even though product is STOCK_STORED with 200 pcs
    const updated = await service.updateProductImages('prod-stocked-1', 'merch-107', {
      imageUrl: 'https://cdn.example.com/shacket-main.jpg',
      images: [
        'https://cdn.example.com/shacket-main.jpg',
        'https://cdn.example.com/shacket-back.jpg',
      ],
      variantImages: [
        {
          variantCode: 'MOS-M',
          color: 'Moss',
          size: 'M',
          imageUrl: 'https://cdn.example.com/shacket-moss.jpg',
        },
      ],
    });

    assert.equal(updated?.imageUrl, 'https://cdn.example.com/shacket-main.jpg');
    assert.deepEqual((updated as any)?.images, [
      'https://cdn.example.com/shacket-main.jpg',
      'https://cdn.example.com/shacket-back.jpg',
      'https://cdn.example.com/shacket-moss.jpg',
    ]);
    assert.equal(
      store.variants[0].imageUrl,
      'https://cdn.example.com/shacket-moss.jpg',
    );
  });

  it('approveProduct, acceptStock, and rejectSubmission dispatch expected webhook events', async () => {
    const dispatched: Array<{ merchantId: string; event: string; data: Record<string, any> }> = [];
    const mockNotifications: any = {
      async dispatch(payload: any) {
        dispatched.push(payload);
      },
    };

    const makeProduct = (status: string, lifecycleStatus: string, qty: number) => ({
      id: 'prod-1',
      merchantId: 'merch-107',
      baseSku: 'DHA-SKT-002',
      status,
      lifecycleStatus,
      variants: [
        {
          id: 'var-1',
          sku: 'MC-107-DHA-SKT-002-MOS-M',
          title: 'Moss / M',
          attributes: { color: 'Moss', size: 'M' },
          inventoryItems: [{ quantityAvailable: qty }],
        },
      ],
    });

    const mockRepo: any = {
      async approveProduct(_id: string, data: any) {
        return data.acceptStockNow
          ? makeProduct('STOCK_STORED', 'ACTIVE', data.finalQty || 200)
          : makeProduct('APPROVED', 'APPROVED', 0);
      },
      async acceptStock(_id: string, data: any) {
        return makeProduct('STOCK_STORED', 'ACTIVE', data.quantity || 200);
      },
      async rejectSubmission() {
        return makeProduct('REJECTED', 'REJECTED', 0);
      },
    };

    const service = new InventoryService(mockRepo, mockNotifications);

    await service.approveProduct('prod-1', { binCode: 'A-01-01', acceptStockNow: false });
    await service.approveProduct('prod-1', {
      binCode: 'A-01-01',
      acceptStockNow: true,
      finalQty: 200,
    });
    await service.acceptStock('prod-1', { quantity: 200, binCode: 'A-01-01' });
    await service.rejectSubmission('prod-1', 'admin-1', 'Damaged sample');

    assert.deepEqual(
      dispatched.map((d) => d.event),
      ['product.approved', 'product.published', 'product.published', 'product.rejected'],
    );
    assert.equal(dispatched[0].data.totalStock, 0);
    assert.equal(dispatched[1].data.totalStock, 200);
    assert.equal(dispatched[2].data.status, 'STOCK_STORED');
    assert.equal(dispatched[3].data.reason, 'Damaged sample');
  });
});
