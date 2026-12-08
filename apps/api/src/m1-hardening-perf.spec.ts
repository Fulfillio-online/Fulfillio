import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as crypto from 'crypto';
import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { of, lastValueFrom } from 'rxjs';
import { CourierProvider, MemoPaperSize, OrderStatus, UserRole } from '@fulfillio/contracts';
import { HealthController } from './health.controller';
import { InventoryService } from './modules/inventory/inventory.service';
import { OrderService } from './modules/orders/order.service';
import { OrderController } from './modules/orders/order.controller';
import { RATE_LIMIT_KEY } from './common/decorators/rate-limit.decorator';
import { ShippingService } from './modules/shipping/shipping.service';
import { ApiKeyGuard } from './modules/auth/guards/api-key.guard';
import { ApiKeyContextMiddleware } from './modules/auth/middleware/api-key-context.middleware';
import {
  getApiKeyCacheKey,
  resolveApprovedMerchantByApiKeyHash,
} from './modules/auth/guards/api-key-lookup.util';
import { AuthService } from './modules/auth/auth.service';
import { MerchantService } from './modules/merchants/merchant.service';
import { LoggingInterceptor, redactSensitiveUrlQuery } from './common/interceptors/logging.interceptor';
import { PackingController } from './modules/packing/packing.controller';
import { PackingService } from './modules/packing/packing.service';
import { BillingPayoutsService } from './modules/billing/billing-payouts.service';
import { BillingRepository } from './modules/billing/billing.repository';
import { StaffRepository } from './modules/staff/staff.repository';
import { ReturnsRepository } from './modules/returns/returns.repository';
import { ReturnsService } from './modules/returns/returns.service';
import { CompletePayoutRequestDto } from './modules/billing/dto/billing.dto';
import { UpdateMerchantProfileDto } from './modules/merchants/dto/merchant.dto';
import { MemoHeaderDto } from './modules/memo-engine/dto/memo-engine.dto';
import {
  assertSafeOutboundEndpointUrl,
  sanitizeInvoiceMediaUrl,
} from '../../worker/src/utils/url-safety';
import { compileInvoiceHtml } from '../../worker/src/templates/invoice.html';

describe('Milestone M1 — Security, Performance & Quality Hardening Suite', () => {
  describe('HealthController DB Connectivity Check', () => {
    it('supports zero-arg instantiation and returns healthy payload', async () => {
      const ctrl = new HealthController();
      const res: any = await ctrl.check();
      assert.equal(res.status, 'ok');
      assert.equal(res.service, 'fulfillio-api');
      assert.equal(res.db, 'ok');
      assert.ok(typeof res.timestamp === 'string');
    });

    it('runs SELECT 1 when Prisma is injected and returns 503 degraded on DB error', async () => {
      let queryCalls = 0;
      const healthyCtrl = new HealthController({
        $queryRaw: async () => {
          queryCalls += 1;
          return [{ '?column?': 1 }];
        },
      } as any);

      let setStatus: number | undefined;
      const okRes = await healthyCtrl.check({
        status: (code: number) => {
          setStatus = code;
        },
      });
      assert.equal(queryCalls, 1);
      assert.equal(setStatus, undefined);
      assert.equal(okRes.status, 'ok');
      assert.equal(okRes.db, 'ok');

      const failingCtrl = new HealthController({
        $queryRaw: async () => {
          throw new Error('ECONNREFUSED');
        },
      } as any);

      let failStatus: number | undefined;
      const failRes = await failingCtrl.check({
        status: (code: number) => {
          failStatus = code;
        },
      });
      assert.equal(failStatus, 503);
      assert.equal(failRes.status, 'degraded');
      assert.equal(failRes.service, 'fulfillio-api');
      assert.equal(failRes.db, 'down');
    });
  });

  describe('InventoryService Input Sanitization & Media URL Validation', () => {
    function makeInventoryService() {
      let capturedCreate: any = null;
      let capturedUpdate: any = null;
      const repo: any = {
        findMerchantById: async () => ({ id: 'm-1', merchantCode: 'MC-101' }),
        findProductByMerchantAndBaseSku: async () => null,
        upsertLocation: async () => ({ id: 'loc-1', binCode: 'A-01-01' }),
        createProductWithVariants: async (data: any) => {
          capturedCreate = data;
          return data;
        },
        updateProductWithVariants: async (_id: string, data: any) => {
          capturedUpdate = data;
          return data;
        },
      };
      return {
        service: new InventoryService(repo),
        getCapturedCreate: () => capturedCreate,
        getCapturedUpdate: () => capturedUpdate,
      };
    }

    it('rejects javascript:, vbscript:, data:text/html, and data:image/svg+xml in both create and update', async () => {
      const { service } = makeInventoryService();
      const badUrls = [
        'javascript:alert(1)',
        'vbscript:msgbox(1)',
        'data:text/html,<script>alert(1)</script>',
        'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+',
      ];

      for (const bad of badUrls) {
        await assert.rejects(
          () =>
            service.createProductWithVariants('m-1', {
              title: 'Test Shirt',
              baseSku: 'TS-01',
              imageUrl: bad,
              variants: [{ title: 'Black', variantCode: 'BLK', price: 500 }],
            }),
          BadRequestException,
        );
        await assert.rejects(
          () =>
            service.createProductWithVariants('m-1', {
              title: 'Test Shirt',
              baseSku: 'TS-01',
              images: [bad],
              variants: [{ title: 'Black', variantCode: 'BLK', price: 500 }],
            }),
          BadRequestException,
        );
        await assert.rejects(
          () =>
            service.updateProductWithVariants('prod-1', 'm-1', {
              title: 'Updated Shirt',
              variants: [{ title: 'Black', variantCode: 'BLK', price: 500, imageUrl: bad }],
            }),
          BadRequestException,
        );
      }
    });

    it('strips NUL bytes and control characters in both create and update while allowing safe URLs', async () => {
      const { service, getCapturedCreate, getCapturedUpdate } = makeInventoryService();
      const safeDataPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';

      await service.createProductWithVariants('m-1', {
        title: 'Clean\0 Shirt\u0007',
        description: 'Line 1\nLine\0 2',
        baseSku: 'TS-02',
        imageUrl: 'https://cdn.example.com/shirt.png',
        variants: [{ title: 'Red\0', variantCode: 'RED', price: 600, imageUrl: safeDataPng }],
      });
      assert.equal(getCapturedCreate().title, 'Clean Shirt');
      assert.equal(getCapturedCreate().description, 'Line 1\nLine 2');
      assert.equal(getCapturedCreate().variants[0].title, 'Red');

      await service.updateProductWithVariants('prod-1', 'm-1', {
        title: 'Updated\0 Shirt\u001F',
        description: 'Updated\0\nDesc',
        imageUrl: '/uploads/products/shirt.webp',
        images: [safeDataPng],
        variants: [{ title: 'Blue\0', variantCode: 'BLU', price: 700 }],
      });
      assert.equal(getCapturedUpdate().title, 'Updated Shirt');
      assert.equal(getCapturedUpdate().description, 'Updated\nDesc');
      assert.equal(getCapturedUpdate().imageUrl, '/uploads/products/shirt.webp');
      assert.equal(getCapturedUpdate().variants[0].title, 'Blue');
    });
  });

  describe('OrderService Fraud SSRF Check & OrderController RateLimit', () => {
    it('blocks unsafe BD_COURIER_FRAUD_API_URL targets before calling fetch and uses redirect:error for valid HTTPS', async () => {
      const origFetch = globalThis.fetch;
      const origUrl = process.env.BD_COURIER_FRAUD_API_URL;
      const origKey = process.env.BD_COURIER_FRAUD_API_KEY;
      const fetchCalls: Array<{ url: string; init: any }> = [];

      globalThis.fetch = (async (url: any, init: any) => {
        fetchCalls.push({ url: String(url), init });
        return { ok: true, json: async () => ({ courierData: {} }) } as any;
      }) as any;

      try {
        process.env.BD_COURIER_FRAUD_API_KEY = 'secret-key';
        const svc = new OrderService(
          { countCustomerOrders: async () => 0 } as any,
          {} as any,
          {} as any,
          {} as any,
        );

        for (const unsafe of [
          'http://169.254.169.254/latest/meta-data/',
          'https://127.0.0.1:8080/fraud',
          'https://10.0.0.8/fraud',
          'http://bdcourier.com/api/courier-check',
        ]) {
          process.env.BD_COURIER_FRAUD_API_URL = unsafe;
          await svc.evaluateCustomerFraudRatio('01711000111');
        }
        assert.equal(fetchCalls.length, 0);

        process.env.BD_COURIER_FRAUD_API_URL = 'https://bdcourier.com/api/courier-check';
        await svc.evaluateCustomerFraudRatio('01711000111');
        assert.equal(fetchCalls.length, 1);
        assert.equal(fetchCalls[0].url, 'https://bdcourier.com/api/courier-check');
        assert.equal(fetchCalls[0].init.redirect, 'error');
        assert.ok(fetchCalls[0].init.signal instanceof AbortSignal);
      } finally {
        globalThis.fetch = origFetch;
        if (origUrl === undefined) delete process.env.BD_COURIER_FRAUD_API_URL;
        else process.env.BD_COURIER_FRAUD_API_URL = origUrl;
        if (origKey === undefined) delete process.env.BD_COURIER_FRAUD_API_KEY;
        else process.env.BD_COURIER_FRAUD_API_KEY = origKey;
      }
    });

    it('applies @RateLimit({ limit: 30, windowMs: 60_000, scope: "orders:fraud-check" }) on checkFraudRatio', () => {
      const meta = Reflect.getMetadata(RATE_LIMIT_KEY, OrderController.prototype.checkFraudRatio);
      assert.deepEqual(meta, {
        limit: 30,
        windowMs: 60_000,
        scope: 'orders:fraud-check',
      });
    });
  });

  describe('ShippingService Outbound SSRF & Empty WebhookSecret Guard', () => {
    it('re-validates stored row.baseUrl on outbound calls and rejects empty webhookSecret on processCourierWebhook', async () => {
      let adapterCalled = false;
      const mockRepo: any = {
        findIntegrationByProvider: async () => ({
          id: 'int-1',
          provider: CourierProvider.STEADFAST,
          status: 'CONNECTED',
          isSandbox: false,
          baseUrl: 'http://169.254.169.254/latest/meta-data/',
          encryptedCredentials: null,
          webhookSecret: '',
        }),
      };
      const service = new ShippingService(
        mockRepo,
        {
          getAdapter: () => ({
            testConnection: async () => {
              adapterCalled = true;
              return { success: true };
            },
            verifyWebhook: () => ({ valid: true }),
            parseWebhook: () => ({ notificationType: 'delivery_status' }),
          }),
        } as any,
        {} as any,
      );

      await assert.rejects(() => service.testConnection(CourierProvider.STEADFAST), BadRequestException);
      assert.equal(adapterCalled, false);

      await assert.rejects(
        () => service.processCourierWebhook(CourierProvider.STEADFAST, {}, '{}', {}),
        UnauthorizedException,
      );
    });
  });

  describe('ApiKey Cache, Safe Projection & Eviction', () => {
    it('caches API key lookup with safe select and evicts on rotation and status/rate updates', async () => {
      const rawKey = 'ful_live_test_key_123456';
      const hashedKey = crypto.createHash('sha256').update(rawKey).digest('hex');
      const redisStore = new Map<string, string>();
      const deletedKeys: string[] = [];
      let dbQueries = 0;
      let capturedSelect: any = null;

      const mockRedis: any = {
        get: async (k: string) => redisStore.get(k) ?? null,
        set: async (k: string, v: string) => {
          redisStore.set(k, v);
          return true;
        },
        del: async (k: string) => {
          deletedKeys.push(k);
          return redisStore.delete(k);
        },
      };

      const mockPrisma: any = {
        merchant: {
          findFirst: async ({ select }: any) => {
            dbQueries += 1;
            capturedSelect = select;
            return {
              id: 'mrc-1',
              merchantCode: 'MC-101',
              businessName: 'Store One',
              status: 'APPROVED',
              webhookUrl: null,
              webhookSecret: null,
              baseHandlingFee: 50,
              monthlyStorageFee: 2500,
              apiKeyHash: hashedKey,
            };
          },
        },
      };

      const guard = new ApiKeyGuard(mockPrisma, mockRedis);
      const makeCtx = () =>
        ({
          switchToHttp: () => ({
            getRequest: () => ({ headers: { 'x-fulfillio-api-key': rawKey } }),
          }),
        }) as any;

      assert.equal(await guard.canActivate(makeCtx()), true);
      assert.equal(dbQueries, 1);
      assert.equal(capturedSelect.kycData, undefined);
      assert.equal(capturedSelect.payoutAccount, undefined);
      assert.ok(redisStore.has(getApiKeyCacheKey(hashedKey)));

      // Second call hits Redis cache without querying Prisma
      assert.equal(await guard.canActivate(makeCtx()), true);
      assert.equal(dbQueries, 1);

      // Middleware shares the same cached entry
      const middleware = new ApiKeyContextMiddleware(mockPrisma, mockRedis);
      const req: any = { headers: { 'x-api-key': rawKey } };
      await middleware.use(req, {}, () => {});
      assert.equal(req.merchant.id, 'mrc-1');
      assert.equal(dbQueries, 1);

      // AuthService.generateApiKey evicts old hash
      const authService = new AuthService(
        {
          getMerchantApiKeyHash: async () => hashedKey,
          updateMerchantApiKey: async () => ({}),
        } as any,
        {} as any,
        {} as any,
        mockRedis,
      );
      await authService.generateApiKey('mrc-1');
      assert.equal(redisStore.has(getApiKeyCacheKey(hashedKey)), false);

      // MerchantService.updateMerchantStatusAndRates evicts both status key and apiKey cache key
      redisStore.set(getApiKeyCacheKey('new-hash'), JSON.stringify({ id: 'mrc-1', status: 'APPROVED' }));
      redisStore.set('auth:merchant:status:mrc-1', 'APPROVED');
      const merchantService = new MerchantService(
        {
          update: async () => ({
            id: 'mrc-1',
            status: 'SUSPENDED',
            apiKeyHash: 'new-hash',
          }),
        } as any,
        mockRedis,
      );
      await merchantService.updateMerchantStatusAndRates('mrc-1', { status: 'SUSPENDED' });
      assert.ok(deletedKeys.includes('auth:merchant:status:mrc-1'));
      assert.ok(deletedKeys.includes(getApiKeyCacheKey('new-hash')));
    });
  });

  describe('LoggingInterceptor Query Redaction', () => {
    it('redacts sensitive query parameter values while preserving safe parameters', async () => {
      const redacted = redactSensitiveUrlQuery(
        '/api/orders?page=1&token=secretJwt&apiKey=ful_123&password=pw&pin=1234&refreshToken=rt&status=PENDING',
      );
      assert.equal(
        redacted,
        '/api/orders?page=1&token=[REDACTED]&apiKey=[REDACTED]&password=[REDACTED]&pin=[REDACTED]&refreshToken=[REDACTED]&status=PENDING',
      );

      const interceptor = new LoggingInterceptor();
      const logged: string[] = [];
      (interceptor as any).logger = { log: (msg: string) => logged.push(msg) };

      const ctx: any = {
        switchToHttp: () => ({
          getRequest: () => ({ method: 'GET', url: '/api/auth/verify?secret=topsecret&ok=1' }),
          getResponse: () => ({ statusCode: 200 }),
        }),
      };
      await lastValueFrom(interceptor.intercept(ctx, { handle: () => of({ ok: true }) }));
      assert.equal(logged.length, 1);
      assert.ok(logged[0].includes('secret=[REDACTED]'));
      assert.equal(logged[0].includes('topsecret'), false);
    });
  });

  describe('PackingController 404 & PackingQueue Projection', () => {
    it('delegates getOrderForPacking to PackingService and throws NotFoundException when missing', async () => {
      const packingService = new PackingService(
        { order: { findUnique: async () => null } } as any,
        {} as any,
        {} as any,
      );
      const ctrl = new PackingController(packingService, {} as any);
      await assert.rejects(() => ctrl.getOrderForPacking('missing-ord'), NotFoundException);
    });

    it('bounds PackingService.getPackingQueue with take:250 and minimal product select', async () => {
      let capturedArgs: any = null;
      const packingService = new PackingService(
        {
          order: {
            findMany: async (args: any) => {
              capturedArgs = args;
              return [];
            },
          },
        } as any,
        {} as any,
        {} as any,
      );
      await packingService.getPackingQueue();
      assert.equal(capturedArgs.take, 250);
      assert.deepEqual(capturedArgs.include.items.include.variant.include.product, {
        select: { title: true },
      });
    });
  });

  describe('Billing Projections, GroupBy, Staff Projection & Returns Fallback', () => {
    it('uses groupBy in listPayoutRequests without duplicate findAllPayoutRequests and excludes proofDocumentUrl in aggregates', async () => {
      let findAllCalls = 0;
      const mockRepo: any = {
        findAllPayoutRequests: async () => {
          findAllCalls += 1;
          return [
            {
              id: 'pr-1',
              requestCode: 'PR-1',
              merchantId: 'm-1',
              amount: 500,
              method: 'BKASH',
              provider: 'bKash',
              accountNumber: '01711',
              status: 'PAID',
              proofDocumentUrl: 'data:image/png;base64,AAA',
              requestedAt: new Date(),
              merchant: { merchantCode: 'MC-101', businessName: 'Store' },
            },
          ];
        },
      };
      const mockPrisma: any = {
        payoutRequest: {
          groupBy: async () => [{ status: 'PAID', _count: { _all: 1 }, _sum: { amount: 500 } }],
        },
      };
      const payoutsService = new BillingPayoutsService(mockRepo, mockPrisma, {} as any);
      const listRes = await payoutsService.listPayoutRequests();
      assert.equal(findAllCalls, 1);
      assert.equal(listRes.items[0].proofDocumentUrl, 'data:image/png;base64,AAA');
      assert.equal(listRes.stats.paidRequests, 1);
      assert.equal(listRes.stats.totalPaidAmount, 500);

      let capturedPayoutSelect: any = null;
      const billingRepo = new BillingRepository({
        orderEarning: { findMany: async () => [] },
        payoutRequest: {
          findMany: async ({ select }: any) => {
            capturedPayoutSelect = select;
            return [];
          },
        },
        settlement: { findMany: async () => [] },
        merchant: { findMany: async () => [] },
      } as any);
      await billingRepo.getBillingAggregates();
      assert.ok(capturedPayoutSelect);
      assert.equal(capturedPayoutSelect.proofDocumentUrl, undefined);
    });

    it('omits passwordHash and workerPin in StaffRepository.findMany and aligns ReturnsService.getReturnStats empty fallback', async () => {
      let capturedStaffSelect: any = null;
      const staffRepo = new StaffRepository({
        user: {
          findMany: async ({ select }: any) => {
            capturedStaffSelect = select;
            return [];
          },
        },
      } as any);
      await staffRepo.findMany();
      assert.ok(capturedStaffSelect);
      assert.equal(capturedStaffSelect.passwordHash, undefined);
      assert.equal(capturedStaffSelect.workerPin, undefined);

      const returnsSvc = new ReturnsService(
        { resolveMerchantId: async () => undefined } as any,
        {} as any,
      );
      const emptyStats = await returnsSvc.getReturnStats('UNKNOWN-MERCHANT');
      assert.deepEqual(emptyStats, {
        totalReturnedOrders: 0,
        totalCancelledOrders: 0,
        totalDispatchedOrders: 0,
        totalRestockedUnits: 0,
        totalQuarantineUnits: 0,
        returnRate: 0,
      });
    });
  });

  describe('Worker SSRF Parity, Invoice Logo Sanitization & DTO Bounds', () => {
    it('blocks RFC1918, loopback, ULA, metadata IPs in production even when allowHttp is true', async () => {
      const origEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        for (const bad of [
          'https://10.0.0.5/api',
          'https://172.16.0.1/api',
          'https://192.168.1.1/api',
          'https://127.0.0.1/api',
          'https://[::1]/api',
          'https://[fc00::1]/api',
          'https://169.254.169.254/latest/meta-data/',
          'https://metadata.google.internal/computeMetadata/v1/',
          'http://portal.packzy.com/api/v1',
        ]) {
          await assert.rejects(() =>
            assertSafeOutboundEndpointUrl(bad, { allowHttp: false, skipDnsLookup: true }),
          );
        }

        // Even with allowHttp: true (ALLOW_INSECURE_COURIER_HTTP=true), private/metadata IPs stay blocked
        await assert.rejects(() =>
          assertSafeOutboundEndpointUrl('http://10.0.0.5/api', { allowHttp: true, skipDnsLookup: true }),
        );
        const okHttp = await assertSafeOutboundEndpointUrl('http://1.1.1.1/api', {
          allowHttp: true,
          skipDnsLookup: true,
        });
        assert.equal(okHttp, 'http://1.1.1.1/api');
      } finally {
        process.env.NODE_ENV = origEnv;
      }
    });

    it('sanitizes logoUrl in invoice.html.ts (rejecting SVG/javascript while keeping safe raster data URL)', () => {
      assert.equal(sanitizeInvoiceMediaUrl('data:image/svg+xml;base64,PHN2Zz4='), '');
      assert.equal(sanitizeInvoiceMediaUrl('javascript:alert(1)'), '');

      const htmlBadLogo = compileInvoiceHtml({
        orderId: 'ORD-1',
        memoCode: 'MEMO-DEFAULT',
        template: {
          paperSize: MemoPaperSize.A4,
          header: { showLogo: true, storeName: 'Store', logoUrl: 'data:image/svg+xml;base64,PHN2Zz4=' },
          fields: {
            showBarcode: false,
            showCourierSlip: false,
            showCustomerNotes: true,
            showSKU: true,
            showUnitPrice: true,
            showTaxTotal: false,
          },
          footer: {},
        },
        merchant: { name: 'Store' },
        customer: { name: 'A', phone: '017', address: 'Dhaka' },
        items: [{ productTitle: 'Tee', sku: 'S-1', quantity: 1, unitPrice: 100, total: 100 }],
        financials: { totalAmount: 100, codAmount: 100 },
        compiledAt: '2026-12-08',
      });
      assert.equal(htmlBadLogo.includes('<img'), false);

      const safePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';
      const htmlGoodLogo = compileInvoiceHtml({
        orderId: 'ORD-2',
        memoCode: 'MEMO-DEFAULT',
        template: {
          paperSize: MemoPaperSize.A4,
          header: { showLogo: true, storeName: 'Store', logoUrl: safePng },
          fields: {
            showBarcode: false,
            showCourierSlip: false,
            showCustomerNotes: true,
            showSKU: true,
            showUnitPrice: true,
            showTaxTotal: false,
          },
          footer: {},
        },
        merchant: { name: 'Store' },
        customer: { name: 'A', phone: '017', address: 'Dhaka' },
        items: [{ productTitle: 'Tee', sku: 'S-1', quantity: 1, unitPrice: 100, total: 100 }],
        financials: { totalAmount: 100, codAmount: 100 },
        compiledAt: '2026-12-08',
      });
      assert.ok(htmlGoodLogo.includes(`<img src="${safePng}"`));
    });

    it('enforces @MaxLength bounds on logoUrl, avatarUrl, and proofDocumentUrl DTOs', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      });

      await assert.rejects(
        () =>
          pipe.transform(
            { logoUrl: 'a'.repeat(2_000_001) },
            { type: 'body', metatype: MemoHeaderDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          pipe.transform(
            { avatarUrl: 'a'.repeat(2_000_001) },
            { type: 'body', metatype: UpdateMerchantProfileDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          pipe.transform(
            { trxId: 'TRX-1', proofDocumentUrl: 'a'.repeat(10_000_001) },
            { type: 'body', metatype: CompletePayoutRequestDto },
          ),
        BadRequestException,
      );
    });
  });

  describe('Gate 2 Regressions: READ COMMITTED TOCTOU & Redis/Webhook Eviction Polish', () => {
    it('blocks second concurrent caller in markOrderReturned when FOR UPDATE reveals RETURNED status', async () => {
      let committedStatus = 'DISPATCHED';
      let updateCalls = 0;
      let lockQueue = Promise.resolve();
      let bothReadInitial!: () => void;
      let initialReads = 0;
      const barrier = new Promise<void>((resolve) => {
        bothReadInitial = resolve;
      });

      const txMock: any = {
        order: {
          findFirst: async () => {
            const snapshot = committedStatus;
            initialReads += 1;
            if (initialReads === 2) {
              bothReadInitial();
            }
            return {
              id: 'ord-race-1',
              merchantId: 'm-1',
              status: snapshot,
              isRestocked: false,
              items: [{ variantId: 'var-1', quantity: 2 }],
            };
          },
          update: async ({ data }: any) => {
            updateCalls += 1;
            committedStatus = data.status;
            return {
              id: 'ord-race-1',
              merchantId: 'm-1',
              status: committedStatus,
              items: [{ variantId: 'var-1', quantity: 2 }],
            };
          },
        },
        $queryRaw: async () => {
          // Ensure both concurrent callers pass the pre-lock initial findFirst before locking
          await barrier;
          let release!: () => void;
          const prev = lockQueue;
          lockQueue = new Promise<void>((r) => {
            release = r;
          });
          await prev;
          const postLockStatus = committedStatus;
          // Hold lock briefly until update or error finishes
          setTimeout(() => release(), 5);
          return [{ id: 'ord-race-1', status: postLockStatus }];
        },
        inventoryAuditLog: {
          findFirst: async () => null,
        },
      };

      const repo = new ReturnsRepository(txMock);
      const [first, second] = await Promise.allSettled([
        repo.markOrderReturned('ord-race-1', txMock),
        repo.markOrderReturned('ord-race-1', txMock),
      ]);

      const fulfilled = [first, second].filter((r) => r.status === 'fulfilled');
      const rejected = [first, second].filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

      assert.equal(fulfilled.length, 1);
      assert.equal(rejected.length, 1);
      assert.ok(rejected[0].reason instanceof BadRequestException);
      assert.equal(updateCalls, 1);
    });

    it('survives redis.set errors in resolveApprovedMerchantByApiKeyHash and evicts API key cache on configureWebhook', async () => {
      const merchant = await resolveApprovedMerchantByApiKeyHash(
        'hash-123',
        {
          merchant: {
            findFirst: async () => ({
              id: 'mrc-1',
              merchantCode: 'MC-101',
              businessName: 'Store',
              status: 'APPROVED',
              apiKeyHash: 'hash-123',
            }),
          },
        } as any,
        {
          get: async () => null,
          set: async () => {
            throw new Error('Redis READONLY error');
          },
        } as any,
      );
      assert.equal(merchant?.id, 'mrc-1');

      const deletedKeys: string[] = [];
      const merchantService = new MerchantService(
        {
          update: async (_id: string, data: any) => ({
            id: 'mrc-1',
            apiKeyHash: 'hash-123',
            ...data,
          }),
        } as any,
        {
          del: async (k: string) => {
            deletedKeys.push(k);
            return true;
          },
        } as any,
      );
      await merchantService.configureWebhook('mrc-1', 'https://93.184.216.34/webhooks/fulfillio');
      assert.ok(deletedKeys.includes(getApiKeyCacheKey('hash-123')));
    });
  });
});
