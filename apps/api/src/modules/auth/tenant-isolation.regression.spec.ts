import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as crypto from 'crypto';
import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { CourierProvider, OrderStatus, UserRole } from '@fulfillio/contracts';
import { JwtOrApiKeyGuard } from './guards/jwt-or-api-key.guard';
import { ApiKeyGuard } from './guards/api-key.guard';
import { ProductRepository } from '../inventory/product.repository';
import { InventoryLifecycleRepository } from '../inventory/inventory-lifecycle.repository';
import { IntegrationsRepository } from '../integrations/integrations.repository';
import { MemoEngineRepository } from '../memo-engine/memo-engine.repository';
import { OrderRepository } from '../orders/order.repository';
import { ShippingRepository } from '../shipping/shipping.repository';

function makeExecutionContext(request: any): any {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  };
}

describe('Tenant Isolation & Attribution Regressions (RC-1, RC-2, Webhook & Repo Scope)', () => {
  describe('RC-2: JwtOrApiKeyGuard & ApiKeyGuard header precedence', () => {
    const key101 = 'ful_live_mc101_regression_key_0001';
    const key107 = 'ful_live_mc107_regression_key_0007';
    const hash101 = crypto.createHash('sha256').update(key101).digest('hex');
    const hash107 = crypto.createHash('sha256').update(key107).digest('hex');

    const mockPrisma: any = {
      merchantApiKey: {
        findFirst: async ({ where }: any) => {
          if (where?.keyHash === hash101) {
            return {
              id: 'key-row-101',
              merchant: { id: 'uuid-mc-101', merchantCode: 'MC-101', status: 'APPROVED' },
            };
          }
          if (where?.keyHash === hash107) {
            return {
              id: 'key-row-107',
              merchant: { id: 'uuid-mc-107', merchantCode: 'MC-107', status: 'APPROVED' },
            };
          }
          return null;
        },
        update: async () => ({}),
      },
      merchant: {
        findFirst: async () => null,
        findUnique: async ({ where }: any) => {
          if (where?.id === 'uuid-mc-101') return { status: 'APPROVED' };
          if (where?.id === 'uuid-mc-107') return { status: 'APPROVED' };
          return null;
        },
      },
      user: {
        findUnique: async () => ({ isActive: true }),
      },
    };

    const mockJwtService: any = {
      verifyAsync: async (token: string) => {
        if (token === 'jwt-mc-101') {
          return {
            sub: 'usr-101',
            merchantId: 'uuid-mc-101',
            merchantCode: 'MC-101',
            role: UserRole.MERCHANT,
            type: 'access',
          };
        }
        if (token === 'jwt-super-admin') {
          return {
            sub: 'usr-admin',
            role: UserRole.SUPER_ADMIN,
            type: 'access',
          };
        }
        throw new Error('invalid token');
      },
    };

    const mockConfig: any = { get: () => 'test-secret' };
    const jwtOrApiKeyGuard = new JwtOrApiKeyGuard(mockJwtService, mockConfig, mockPrisma);
    const apiKeyGuard = new ApiKeyGuard(mockPrisma);

    it('prioritizes valid X-Fulfillio-Api-Key (mc-107) over valid MC-101 Bearer JWT', async () => {
      const req: any = {
        headers: {
          authorization: 'Bearer jwt-mc-101',
          'x-fulfillio-api-key': key107,
        },
      };
      const ok = await jwtOrApiKeyGuard.canActivate(makeExecutionContext(req));
      assert.equal(ok, true);
      assert.equal(req.authMethod, 'API_KEY');
      assert.equal(req.merchant.id, 'uuid-mc-107');
      assert.equal(req.merchant.merchantCode, 'MC-107');
      assert.equal(req.user.merchantId, 'uuid-mc-107');
      assert.equal(req.user.role, UserRole.MERCHANT);
    });

    it('prioritizes valid X-Fulfillio-Api-Key (mc-107) over valid SUPER_ADMIN Bearer JWT', async () => {
      const req: any = {
        headers: {
          authorization: 'Bearer jwt-super-admin',
          'x-fulfillio-api-key': key107,
        },
      };
      const ok = await jwtOrApiKeyGuard.canActivate(makeExecutionContext(req));
      assert.equal(ok, true);
      assert.equal(req.authMethod, 'API_KEY');
      assert.equal(req.merchant.id, 'uuid-mc-107');
      assert.equal(req.user.merchantId, 'uuid-mc-107');
      assert.equal(req.user.role, UserRole.MERCHANT);
    });

    it('rejects invalid X-Fulfillio-Api-Key even when a valid MC-101 Bearer JWT is also present', async () => {
      const req: any = {
        headers: {
          authorization: 'Bearer jwt-mc-101',
          'x-fulfillio-api-key': 'ful_live_invalid_key',
        },
      };
      await assert.rejects(
        () => jwtOrApiKeyGuard.canActivate(makeExecutionContext(req)),
        UnauthorizedException,
      );
    });

    it('falls back from whitespace-only x-fulfillio-api-key to valid x-api-key in both guards', async () => {
      const req1: any = {
        headers: {
          authorization: 'Bearer jwt-mc-101',
          'x-fulfillio-api-key': '   ',
          'x-api-key': key107,
        },
      };
      assert.equal(await jwtOrApiKeyGuard.canActivate(makeExecutionContext(req1)), true);
      assert.equal(req1.authMethod, 'API_KEY');
      assert.equal(req1.merchant.id, 'uuid-mc-107');

      const req2: any = {
        headers: {
          'x-fulfillio-api-key': '   ',
          'x-api-key': key107,
        },
      };
      assert.equal(await apiKeyGuard.canActivate(makeExecutionContext(req2)), true);
      assert.equal(req2.authMethod, 'API_KEY');
      assert.equal(req2.merchant.id, 'uuid-mc-107');
    });

    it('still authenticates pure Bearer JWT when no API key header is present', async () => {
      const req: any = {
        headers: {
          authorization: 'Bearer jwt-mc-101',
        },
      };
      assert.equal(await jwtOrApiKeyGuard.canActivate(makeExecutionContext(req)), true);
      assert.equal(req.authMethod, 'JWT');
      assert.equal(req.merchant.id, 'uuid-mc-101');
      assert.equal(req.user.merchantId, 'uuid-mc-101');
    });
  });

  describe('RC-1: Write repositories include merchant relation in returned records', () => {
    it('ProductRepository.createProductWithVariants includes merchant relation', async () => {
      let capturedInclude: any = null;
      const mockPrisma: any = {
        $executeRawUnsafe: async () => 0,
        product: {
          create: async (args: any) => {
            capturedInclude = args.include;
            return {
              id: 'prd-107',
              merchantId: args.data.merchantId,
              merchant: { id: 'uuid-mc-107', merchantCode: 'MC-107', businessName: 'Store 107' },
              variants: [],
            };
          },
        },
      };
      const repo = new ProductRepository(mockPrisma);
      const created = await repo.createProductWithVariants({
        merchantId: 'uuid-mc-107',
        title: 'Test Product',
        baseSku: 'TEE',
        defaultLocationId: 'loc-1',
        variants: [
          {
            sku: 'MC-107-TEE-BLK',
            barcode: '8940000000001',
            title: 'Black',
            price: 500,
          },
        ],
      });
      assert.ok(capturedInclude?.merchant?.select?.merchantCode);
      assert.equal(created.merchant.merchantCode, 'MC-107');
    });

    it('IntegrationsRepository.upsertWooCommerceProduct includes merchant on both update and upsert paths', async () => {
      let updateInclude: any = null;
      let upsertInclude: any = null;
      let hasExistingVariant = true;

      const mockPrisma: any = {
        merchant: {
          findUnique: async () => ({ id: 'uuid-mc-107', merchantCode: 'MC-107' }),
        },
        productVariant: {
          findFirst: async () => (hasExistingVariant ? { id: 'var-1', productId: 'prd-1' } : null),
          update: async () => ({}),
        },
        product: {
          update: async (args: any) => {
            updateInclude = args.include;
            return { id: 'prd-1', merchant: { id: 'uuid-mc-107', merchantCode: 'MC-107' }, variants: [] };
          },
          upsert: async (args: any) => {
            upsertInclude = args.include;
            return { id: 'prd-2', merchant: { id: 'uuid-mc-107', merchantCode: 'MC-107' }, variants: [] };
          },
        },
      };

      const repo = new IntegrationsRepository(mockPrisma);
      const updated = await repo.upsertWooCommerceProduct('uuid-mc-107', {
        externalId: 'wc-1',
        title: 'Woo Tee',
        sku: 'TEE',
        price: 400,
      });
      assert.ok(updateInclude?.merchant?.select?.merchantCode);
      assert.equal(updated.merchant.merchantCode, 'MC-107');

      hasExistingVariant = false;
      const upserted = await repo.upsertWooCommerceProduct('uuid-mc-107', {
        externalId: 'wc-2',
        title: 'Woo Hoodie',
        sku: 'HOODIE',
        price: 900,
      });
      assert.ok(upsertInclude?.merchant?.select?.merchantCode);
      assert.equal(upserted.merchant.merchantCode, 'MC-107');
    });

    it('MemoEngineRepository create, setDefaultById, and updateById include merchant', async () => {
      const capturedIncludes: Record<string, any> = {};
      const txMock: any = {
        memoTemplate: {
          updateMany: async () => ({ count: 1 }),
          update: async (args: any) => {
            const key = args.data.isDefault === true && Object.keys(args.data).length === 1 ? 'setDefault' : 'update';
            capturedIncludes[key] = args.include;
            return {
              id: args.where.id,
              merchant: { id: 'uuid-mc-107', merchantCode: 'MC-107', businessName: 'Store 107' },
            };
          },
        },
      };
      const mockPrisma: any = {
        memoTemplate: {
          create: async (args: any) => {
            capturedIncludes.create = args.include;
            return {
              id: 'memo-1',
              merchant: { id: 'uuid-mc-107', merchantCode: 'MC-107', businessName: 'Store 107' },
            };
          },
        },
        $transaction: async (fn: any) => fn(txMock),
      };

      const repo = new MemoEngineRepository(mockPrisma);
      await repo.create({
        merchantId: 'uuid-mc-107',
        memoCode: 'MEMO-107',
        name: '107 Slip',
        isDefault: true,
        layout: {} as any,
      });
      await repo.setDefaultById('uuid-mc-107', 'memo-1');
      await repo.updateById('uuid-mc-107', 'memo-1', { name: 'Updated 107 Slip' });

      assert.ok(capturedIncludes.create?.merchant?.select?.merchantCode);
      assert.ok(capturedIncludes.setDefault?.merchant?.select?.merchantCode);
      assert.ok(capturedIncludes.update?.merchant?.select?.merchantCode);
    });

    it('OrderRepository createOrderWithItems (primary & fallback) and updateStatus include merchant', async () => {
      const capturedIncludes: any[] = [];
      let failFirstCreate = false;
      const mockPrisma: any = {
        order: {
          create: async (args: any) => {
            if (failFirstCreate) {
              failFirstCreate = false;
              throw new Error('simulated extended column error');
            }
            capturedIncludes.push(args.include);
            return {
              id: 'ord-1',
              merchant: { id: 'uuid-mc-107', merchantCode: 'MC-107', businessName: 'Store 107' },
              items: [],
            };
          },
          update: async (args: any) => {
            capturedIncludes.push(args.include);
            return {
              id: args.where.id,
              merchant: { id: 'uuid-mc-107', merchantCode: 'MC-107', businessName: 'Store 107' },
              items: [],
            };
          },
        },
      };

      const repo = new OrderRepository(mockPrisma);
      const baseOrderData: any = {
        merchantId: 'uuid-mc-107',
        customerName: 'Buyer',
        customerPhone: '01700000000',
        customerAddress: 'Dhaka',
        status: OrderStatus.PENDING,
        customerRiskScore: 0,
        customerRiskLevel: 'LOW',
        totalAmount: 500,
        codAmount: 500,
        items: [{ sku: 'MC-107-TEE-BLK', quantity: 1, unitPrice: 500 }],
      };

      await repo.createOrderWithItems(baseOrderData);
      failFirstCreate = true;
      await repo.createOrderWithItems(baseOrderData);
      await repo.updateStatus('ord-1', OrderStatus.PACKED);

      assert.equal(capturedIncludes.length, 3);
      for (const inc of capturedIncludes) {
        assert.ok(inc?.merchant?.select?.merchantCode);
      }
    });
  });

  describe('Security Hardening: Courier webhook collision & Inventory repo tenant scoping', () => {
    it('ShippingRepository.findOrderByCourierRefs prioritizes consignmentId/trackingCode and fails closed on ambiguous externalOrderId', async () => {
      const orders = [
        {
          id: 'ord-101',
          merchantId: 'uuid-mc-101',
          courierProvider: CourierProvider.STEADFAST,
          consignmentId: 'CNS-101',
          trackingCode: 'TRK-101',
          externalOrderId: 'WC-1001',
          items: [],
        },
        {
          id: 'ord-107',
          merchantId: 'uuid-mc-107',
          courierProvider: CourierProvider.STEADFAST,
          consignmentId: 'CNS-107',
          trackingCode: 'TRK-107',
          externalOrderId: 'WC-1001',
          items: [],
        },
      ];

      const matchesWhere = (order: any, where: any) => {
        if (where.courierProvider && order.courierProvider !== where.courierProvider) return false;
        if (where.consignmentId && order.consignmentId !== where.consignmentId) return false;
        if (where.trackingCode && order.trackingCode !== where.trackingCode) return false;
        if (where.id && order.id !== where.id) return false;
        if (where.externalOrderId && order.externalOrderId !== where.externalOrderId) return false;
        return true;
      };

      const mockPrisma: any = {
        order: {
          findFirst: async ({ where }: any) => orders.find((o) => matchesWhere(o, where)) ?? null,
          findMany: async ({ where, take }: any) => {
            const matched = orders.filter((o) => matchesWhere(o, where));
            return typeof take === 'number' ? matched.slice(0, take) : matched;
          },
        },
      };

      const repo = new ShippingRepository(mockPrisma);

      // 1. consignmentId resolves exact order even when externalOrderId collides
      const byConsignment = await repo.findOrderByCourierRefs({
        provider: CourierProvider.STEADFAST,
        consignmentId: 'CNS-107',
        invoice: 'WC-1001',
      });
      assert.equal(byConsignment?.id, 'ord-107');

      // 2. trackingCode resolves exact order even when externalOrderId collides
      const byTracking = await repo.findOrderByCourierRefs({
        provider: CourierProvider.STEADFAST,
        trackingCode: 'TRK-107',
        invoice: 'WC-1001',
      });
      assert.equal(byTracking?.id, 'ord-107');

      // 3. Ambiguous externalOrderId across MC-101 & MC-107 without consignmentId/trackingCode fails closed (null)
      const originalWarn = console.warn;
      console.warn = () => {};
      try {
        const ambiguous = await repo.findOrderByCourierRefs({
          provider: CourierProvider.STEADFAST,
          invoice: 'WC-1001',
        });
        assert.equal(ambiguous, null);
      } finally {
        console.warn = originalWarn;
      }

      // 4. Unique externalOrderId resolves cleanly
      orders.shift();
      const uniqueInvoice = await repo.findOrderByCourierRefs({
        provider: CourierProvider.STEADFAST,
        invoice: 'WC-1001',
      });
      assert.equal(uniqueInvoice?.id, 'ord-107');
    });

    it('ProductRepository.updateProductStatus & checkOrderEligibility enforce merchantId isolation', async () => {
      const products = [
        {
          id: 'prd-101',
          merchantId: 'uuid-mc-101',
          baseSku: 'SHARED-BASE',
          title: '101 Product',
          status: 'DRAFT',
          lifecycleStatus: 'ACTIVE',
          isSuspended: false,
          variants: [{ id: 'var-101', sku: 'MC-101-SHARED-BASE', inventoryItems: [{ quantityAvailable: 5 }] }],
        },
      ];

      const mockPrisma: any = {
        $executeRawUnsafe: async () => 0,
        product: {
          findFirst: async ({ where }: any) => {
            return (
              products.find((p) => {
                if (where.merchantId && p.merchantId !== where.merchantId) return false;
                if (Array.isArray(where.OR)) {
                  return where.OR.some((c: any) => (c.id && p.id === c.id) || (c.baseSku && p.baseSku === c.baseSku));
                }
                return true;
              }) ?? null
            );
          },
          findUnique: async ({ where }: any) => products.find((p) => p.id === where.id) ?? null,
        },
        productVariant: {
          findFirst: async () => null,
        },
      };

      const repo = new ProductRepository(mockPrisma);

      await assert.rejects(
        () => repo.updateProductStatus('SHARED-BASE', 'PENDING_APPROVAL', 'uuid-mc-107'),
        BadRequestException,
      );

      const crossEligibility = await repo.checkOrderEligibility('prd-101', 1, 'uuid-mc-107');
      assert.equal(crossEligibility.eligible, false);
      assert.equal(crossEligibility.reason, 'Product not found');

      const ownEligibility = await repo.checkOrderEligibility('prd-101', 1, 'uuid-mc-101');
      assert.equal(ownEligibility.eligible, true);
    });

    it('InventoryLifecycleRepository cancelApprovalRequest, requestEditAccess, and cancelRevision reject cross-tenant merchantId', async () => {
      const products = [
        { id: 'prd-101', merchantId: 'uuid-mc-101', baseSku: 'BASE-101', title: '101 Item' },
      ];
      const txMock: any = {
        product: {
          findUnique: async ({ where }: any) => products.find((p) => p.id === where.id) ?? null,
          findFirst: async ({ where }: any) =>
            products.find(
              (p) => p.baseSku === where.baseSku && (!where.merchantId || p.merchantId === where.merchantId),
            ) ?? null,
          update: async () => {
            throw new Error('cross-tenant update must not be reached');
          },
        },
      };
      const mockPrisma: any = {
        $transaction: async (fn: any) => fn(txMock),
      };

      const lifecycleRepo = new InventoryLifecycleRepository(mockPrisma, {} as any);

      await assert.rejects(
        () => lifecycleRepo.cancelApprovalRequest('prd-101', 'uuid-mc-107'),
        NotFoundException,
      );
      await assert.rejects(
        () => lifecycleRepo.requestEditAccess('prd-101', 'uuid-mc-107', 'Need edit'),
        NotFoundException,
      );
      await assert.rejects(
        () => lifecycleRepo.cancelRevision('prd-101', 'uuid-mc-107'),
        NotFoundException,
      );
    });
  });
});
