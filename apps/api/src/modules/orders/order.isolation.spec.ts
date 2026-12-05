import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { OrderService } from './order.service';
import { OrderRepository } from './order.repository';
import { InventoryService } from '../inventory/inventory.service';
import { InventoryRepository } from '../inventory/inventory.repository';

describe('OrderService Multi-Tenant Isolation & Atomic Transaction Rollback', () => {
  it('(a) isolates variants by merchantId when two merchants share the same baseSku and rejects cross-merchant variant lookup', async () => {
    const merchants = [
      { id: 'm-101', merchantCode: 'MC-101', businessName: "Sabbir's Store", email: 'mc101@test.com' },
      { id: 'm-bottik', merchantCode: 'MC-205', businessName: 'Bottik Fashion', email: 'bottik@test.com' },
    ];

    const variants = [
      {
        id: 'var-mc101-panjabi-m',
        productId: 'prod-mc101-1',
        sku: 'MC-101-PANJABI-BLK-M',
        title: 'Black / M',
        attributes: { color: 'Black', size: 'M' },
        price: 1200,
        product: {
          id: 'prod-mc101-1',
          merchantId: 'm-101',
          title: 'Cotton Panjabi (MC-101)',
          baseSku: 'PANJABI-01',
        },
      },
      {
        id: 'var-bottik-panjabi-m',
        productId: 'prod-bottik-1',
        sku: 'MC-205-PANJABI-BLK-M',
        title: 'Black / M',
        attributes: { color: 'Black', size: 'M' },
        price: 1450,
        product: {
          id: 'prod-bottik-1',
          merchantId: 'm-bottik',
          title: 'Bottik Premium Panjabi',
          baseSku: 'PANJABI-01', // Same baseSku as MC-101!
        },
      },
    ];

    const matchesVariantWhere = (v: any, where: any): boolean => {
      if (!where) return true;
      if (where.product?.merchantId && v.product?.merchantId !== where.product.merchantId) {
        return false;
      }
      if (where.sku && v.sku !== where.sku) {
        return false;
      }
      if (Array.isArray(where.OR)) {
        return where.OR.some((cond: any) => {
          if (cond.id && v.id === cond.id) return true;
          if (cond.sku && v.sku === cond.sku) return true;
          if (cond.productId && v.productId === cond.productId) return true;
          if (cond.product?.id && v.productId === cond.product.id) {
            return !cond.product.merchantId || v.product.merchantId === cond.product.merchantId;
          }
          if (cond.product?.baseSku && v.product?.baseSku === cond.product.baseSku) {
            return !cond.product.merchantId || v.product.merchantId === cond.product.merchantId;
          }
          return false;
        });
      }
      return true;
    };

    let createdOrderPayload: any = null;
    let reservedItems: any[] = [];

    const mockPrisma: any = {
      merchant: {
        findFirst: async ({ where }: any) => {
          const conds = where?.OR || [where];
          return (
            merchants.find((m) =>
              conds.some(
                (c: any) =>
                  (c?.id && m.id === c.id) ||
                  (c?.merchantCode && m.merchantCode === c.merchantCode) ||
                  (c?.email && m.email === c.email),
              ),
            ) || null
          );
        },
      },
      productVariant: {
        findFirst: async ({ where }: any) => {
          // Enforce that OrderService ALWAYS passes merchantId scope
          assert.ok(where?.product?.merchantId, 'productVariant.findFirst must scope by product.merchantId');
          return variants.find((v) => matchesVariantWhere(v, where)) || null;
        },
        findMany: async ({ where }: any) => {
          assert.ok(where?.product?.merchantId, 'productVariant.findMany must scope by product.merchantId');
          return variants.filter((v) => matchesVariantWhere(v, where));
        },
      },
      $transaction: async (fn: any) => fn(mockPrisma),
    };

    const mockOrderRepo: any = {
      countCustomerOrders: async () => 0,
      createOrderWithItems: async (data: any) => {
        createdOrderPayload = data;
        return { id: 'ORD-BOTTIK-1', ...data };
      },
    };

    const mockInventoryService: any = {
      reserveStockForOrder: async (items: any[]) => {
        reservedItems = items;
        return true;
      },
    };

    const service = new OrderService(
      mockOrderRepo,
      mockInventoryService,
      {} as any,
      mockPrisma,
    );

    // 1. Bottik Fashion orders by shared baseSku 'PANJABI-01' -> MUST resolve Bottik's variant, NOT MC-101's
    await service.createOrder('MC-205', {
      customerName: 'Ayesha Akter',
      customerPhone: '01711223344',
      customerAddress: 'Uttara, Dhaka',
      memoCode: 'MEMO-BOTTIK',
      items: [
        {
          sku: 'PANJABI-01',
          variantLabel: 'Black / M',
          quantity: 2,
          unitPrice: 1450,
        },
      ],
    });

    assert.equal(createdOrderPayload.merchantId, 'm-bottik');
    assert.equal(createdOrderPayload.items[0].variantId, 'var-bottik-panjabi-m');
    assert.deepEqual(reservedItems, [{ variantId: 'var-bottik-panjabi-m', quantity: 2 }]);

    // 2. Bottik Fashion attempts to order using MC-101's variantId -> MUST throw BadRequestException (no cross-merchant leak)
    await assert.rejects(
      () =>
        service.createOrder('MC-205', {
          customerName: 'Cross Tenant Probe',
          customerPhone: '01711223344',
          customerAddress: 'Uttara, Dhaka',
          memoCode: 'MEMO-BOTTIK',
          items: [
            {
              variantId: 'var-mc101-panjabi-m',
              sku: 'MC-101-PANJABI-BLK-M',
              title: 'Cotton Panjabi (MC-101)',
              quantity: 1,
              unitPrice: 1200,
            },
          ],
        }),
      (err: any) => {
        assert.ok(err instanceof BadRequestException);
        assert.match(err.message, /MC-101-PANJABI-BLK-M|Cotton Panjabi/);
        return true;
      },
    );
  });

  it('(b) rolls back reserved stock atomically when order insert fails inside prisma.$transaction()', async () => {
    const merchant = {
      id: 'm-bottik',
      merchantCode: 'MC-205',
      businessName: 'Bottik Fashion',
      email: 'bottik@test.com',
    };

    const variant = {
      id: 'var-bottik-1',
      productId: 'prod-bottik-1',
      sku: 'MC-205-DRESS-RED-L',
      title: 'Red / L',
      price: 1800,
      attributes: { color: 'Red', size: 'L', declaredStock: 10, stock: 10 },
      product: {
        id: 'prod-bottik-1',
        merchantId: 'm-bottik',
        title: 'Bottik Silk Dress',
        baseSku: 'DRESS-01',
      },
    };

    // Simulated database state with transactional snapshot/rollback
    let committedStock = { id: 'inv-1', variantId: 'var-bottik-1', quantityAvailable: 10, quantityReserved: 0 };
    let committedAuditLogs: any[] = [];
    let transactionCount = 0;

    const mockPrisma: any = {
      merchant: {
        findFirst: async () => merchant,
      },
      productVariant: {
        findFirst: async () => variant,
      },
      order: {
        count: async () => 0,
      },
      $transaction: async (fn: (tx: any) => Promise<any>) => {
        transactionCount += 1;
        // Take a snapshot of DB state before transaction begins
        const workingStock = { ...committedStock };
        const workingAuditLogs = [...committedAuditLogs];

        const tx: any = {
          $queryRaw: async () => [
            { id: workingStock.id, quantity_available: workingStock.quantityAvailable },
          ],
          $executeRaw: async (_strings: TemplateStringsArray, take: number) => {
            workingStock.quantityAvailable -= Number(take);
            workingStock.quantityReserved += Number(take);
            return 1;
          },
          productVariant: {
            findUnique: async () => ({ attributes: variant.attributes }),
            update: async () => ({}),
          },
          inventoryAuditLog: {
            create: async ({ data }: any) => {
              workingAuditLogs.push(data);
              return data;
            },
          },
          order: {
            create: async () => {
              // Simulate a DB failure during order insert AFTER stock reservation succeeded
              throw new Error('Simulated PostgreSQL constraint failure on order insert');
            },
          },
        };

        try {
          const result = await fn(tx);
          // Commit only if fn succeeds
          committedStock = workingStock;
          committedAuditLogs = workingAuditLogs;
          return result;
        } catch (err) {
          // Automatic rollback: discard workingStock and workingAuditLogs
          throw err;
        }
      },
    };

    const orderRepo = new OrderRepository(mockPrisma);
    const inventoryRepo = new InventoryRepository(mockPrisma);
    const inventoryService = new InventoryService(inventoryRepo);
    const service = new OrderService(orderRepo, inventoryService, {} as any, mockPrisma);

    await assert.rejects(
      () =>
        service.createOrder('MC-205', {
          customerName: 'Rollback Test Customer',
          customerPhone: '01799887766',
          customerAddress: 'Mirpur, Dhaka',
          memoCode: 'MEMO-BOTTIK',
          allowBackorder: false,
          items: [
            {
              variantId: 'var-bottik-1',
              quantity: 3,
              unitPrice: 1800,
            },
          ],
        }),
      /Simulated PostgreSQL constraint failure/,
    );

    // Must have executed inside a SINGLE prisma.$transaction()
    assert.equal(transactionCount, 1);
    // Stock reservation & audit log MUST be completely rolled back
    assert.equal(committedStock.quantityAvailable, 10);
    assert.equal(committedStock.quantityReserved, 0);
    assert.equal(committedAuditLogs.length, 0);
  });

  it('(c) throws NotFoundException when an explicit merchant identifier does not exist instead of falling back to MC-101', async () => {
    let findFirstCalls = 0;

    const mockPrisma: any = {
      merchant: {
        findFirst: async ({ where }: any) => {
          findFirstCalls += 1;
          // MC-101 exists in DB, but MC-999 does not
          if (where?.merchantCode === 'MC-101') {
            return { id: 'm-101', merchantCode: 'MC-101', businessName: "Sabbir's Store" };
          }
          return null;
        },
        create: async () => {
          throw new Error('Must NOT auto-create MC-101 when explicit merchant is missing');
        },
      },
    };

    const service = new OrderService(
      { countCustomerOrders: async () => 0 } as any,
      {} as any,
      {} as any,
      mockPrisma,
    );

    await assert.rejects(
      () => service.resolveMerchant('MC-999-MISSING'),
      (err: any) => {
        assert.ok(err instanceof NotFoundException);
        assert.match(err.message, /MC-999-MISSING/);
        return true;
      },
    );

    // Should have queried only once for MC-999-MISSING and never queried MC-101 fallback
    assert.equal(findFirstCalls, 1);
  });
});
