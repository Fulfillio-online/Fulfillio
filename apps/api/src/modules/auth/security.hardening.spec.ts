import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as crypto from 'crypto';
import { ForbiddenException, HttpException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { OrderStatus, UserRole } from '@fulfillio/contracts';
import { JwtOrApiKeyGuard } from './guards/jwt-or-api-key.guard';
import { AuthService } from './auth.service';
import { validateOutboundWebhookUrl } from '../../common/utils/webhook-url.util';
import { RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { MerchantController } from '../merchants/merchant.controller';
import { OrderController } from '../orders/order.controller';
import { MemoEngineService } from '../memo-engine/memo-engine.service';
import { ShippingService } from '../shipping/shipping.service';

function makeExecutionContext(request: any, response: any = { headers: {} as Record<string, string> }) {
  if (!response.setHeader) {
    response.setHeader = (k: string, v: string) => {
      response.headers[k] = v;
    };
  }
  return {
    getType: () => 'http',
    getHandler: () => (() => {}),
    getClass: () => class DummyController {},
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as any;
}

describe('Fulfillio API Security Hardening', () => {
  describe('JwtOrApiKeyGuard authentication enforcement', () => {
    const validKey = 'ful_live_test_key_1234567890abcdef';
    const validKeyHash = crypto.createHash('sha256').update(validKey).digest('hex');

    const mockPrisma: any = {
      merchant: {
        findFirst: async ({ where }: any) => {
          if (where?.apiKeyHash === validKeyHash && where?.status === 'APPROVED') {
            return { id: 'mrc-1', merchantCode: 'MC-101', status: 'APPROVED' };
          }
          return null;
        },
      },
    };
    const mockJwtService: any = {
      verifyAsync: async (token: string) => {
        if (token === 'valid-jwt') {
          return { sub: 'usr-1', merchantId: 'mrc-2', merchantCode: 'MC-202', role: UserRole.MERCHANT };
        }
        throw new Error('invalid signature');
      },
    };
    const mockConfig: any = { get: () => 'dev-secret' };
    const guard = new JwtOrApiKeyGuard(mockJwtService, mockConfig, mockPrisma);

    it('rejects unauthenticated requests even if x-merchant-code MC-101 is supplied', async () => {
      const req = { headers: { 'x-merchant-code': 'MC-101' }, query: { merchantCode: 'MC-101' }, body: {} };
      await assert.rejects(() => guard.canActivate(makeExecutionContext(req)), UnauthorizedException);
    });

    it('rejects invalid Bearer JWT tokens without falling back', async () => {
      const req = { headers: { authorization: 'Bearer forged.jwt.sig', 'x-merchant-code': 'MC-101' } };
      await assert.rejects(() => guard.canActivate(makeExecutionContext(req)), UnauthorizedException);
    });

    it('rejects unknown or inactive API keys', async () => {
      const req = { headers: { 'x-fulfillio-api-key': 'ful_live_invalid_key' } };
      await assert.rejects(() => guard.canActivate(makeExecutionContext(req)), UnauthorizedException);
    });

    it('authenticates valid SHA-256 API key and marks authMethod as API_KEY', async () => {
      const req: any = { headers: { 'x-fulfillio-api-key': validKey } };
      const ok = await guard.canActivate(makeExecutionContext(req));
      assert.equal(ok, true);
      assert.equal(req.authMethod, 'API_KEY');
      assert.equal(req.merchant.id, 'mrc-1');
      assert.equal(req.user.merchantId, 'mrc-1');
    });

    it('authenticates valid Bearer JWT and marks authMethod as JWT', async () => {
      const req: any = { headers: { authorization: 'Bearer valid-jwt' } };
      const ok = await guard.canActivate(makeExecutionContext(req));
      assert.equal(ok, true);
      assert.equal(req.authMethod, 'JWT');
      assert.equal(req.user.merchantId, 'mrc-2');
    });

    it('rejects old valid JWT when merchant is SUSPENDED or PENDING and caches status in Redis', async () => {
      const redisStore = new Map<string, string>();
      let merchantDbLookups = 0;
      let userDbLookups = 0;

      const fakeRedis: any = {
        isAvailable: () => true,
        get: async (k: string) => redisStore.get(k) ?? null,
        set: async (k: string, v: string) => {
          redisStore.set(k, v);
          return true;
        },
      };

      const statusPrisma: any = {
        user: {
          findUnique: async ({ where }: any) => {
            userDbLookups += 1;
            if (where.id === 'usr-suspended-mrc') return { isActive: true };
            if (where.id === 'usr-deactivated') return { isActive: false };
            if (where.id === 'usr-active') return { isActive: true };
            return null;
          },
        },
        merchant: {
          findUnique: async ({ where }: any) => {
            merchantDbLookups += 1;
            if (where.id === 'mrc-suspended') return { status: 'SUSPENDED' };
            if (where.id === 'mrc-pending') return { status: 'PENDING' };
            if (where.id === 'mrc-approved') return { status: 'APPROVED' };
            return null;
          },
        },
      };

      const statusJwt: any = {
        verifyAsync: async (token: string) => {
          if (token === 'jwt-suspended-merchant') {
            return { sub: 'usr-suspended-mrc', merchantId: 'mrc-suspended', role: UserRole.MERCHANT };
          }
          if (token === 'jwt-pending-merchant') {
            return { sub: 'usr-active', merchantId: 'mrc-pending', role: UserRole.MERCHANT };
          }
          if (token === 'jwt-deactivated-staff') {
            return { sub: 'usr-deactivated', role: UserRole.WAREHOUSE_OPERATOR };
          }
          if (token === 'jwt-approved-merchant') {
            return { sub: 'usr-active', merchantId: 'mrc-approved', role: UserRole.MERCHANT };
          }
          throw new Error('invalid');
        },
      };

      const hardenedGuard = new JwtOrApiKeyGuard(statusJwt, mockConfig, statusPrisma, fakeRedis);

      // 1. Suspended merchant is rejected with 401
      await assert.rejects(
        () =>
          hardenedGuard.canActivate(
            makeExecutionContext({ headers: { authorization: 'Bearer jwt-suspended-merchant' } }),
          ),
        UnauthorizedException,
      );

      // 2. Pending merchant is rejected with 401
      await assert.rejects(
        () =>
          hardenedGuard.canActivate(
            makeExecutionContext({ headers: { authorization: 'Bearer jwt-pending-merchant' } }),
          ),
        UnauthorizedException,
      );

      // 3. Deactivated staff user is rejected with 401
      await assert.rejects(
        () =>
          hardenedGuard.canActivate(
            makeExecutionContext({ headers: { authorization: 'Bearer jwt-deactivated-staff' } }),
          ),
        UnauthorizedException,
      );

      // 4. Approved merchant passes and subsequent call hits Redis cache instead of DB
      const dbBeforeApproved = merchantDbLookups;
      const userBeforeApproved = userDbLookups;
      const req1: any = { headers: { authorization: 'Bearer jwt-approved-merchant' } };
      const req2: any = { headers: { authorization: 'Bearer jwt-approved-merchant' } };
      assert.equal(await hardenedGuard.canActivate(makeExecutionContext(req1)), true);
      assert.equal(merchantDbLookups, dbBeforeApproved + 1);
      // usr-active was already cached during step 2, so userDbLookups didn't increment
      assert.equal(userDbLookups, userBeforeApproved);

      assert.equal(await hardenedGuard.canActivate(makeExecutionContext(req2)), true);
      // Second call uses Redis cache — zero additional DB queries
      assert.equal(merchantDbLookups, dbBeforeApproved + 1);
      assert.equal(userDbLookups, userBeforeApproved);
    });
  });

  describe('SSRF webhook URL validation', () => {
    it('blocks HTTP, localhost, cloud metadata, and RFC1918 private IPs', async () => {
      const blockedUrls = [
        'http://example.com/webhook',
        'https://localhost/webhook',
        'https://127.0.0.1/webhook',
        'https://169.254.169.254/latest/meta-data/',
        'https://10.0.0.5/internal',
        'https://192.168.1.1/router',
        'https://172.16.0.10/admin',
        'https://[::1]/webhook',
        'https://metadata.google.internal/computeMetadata/v1/',
        'https://user:pass@example.com/webhook',
      ];
      for (const bad of blockedUrls) {
        await assert.rejects(
          () => validateOutboundWebhookUrl(bad, { skipDnsLookup: true }),
          /webhookUrl|Invalid/i,
          `Expected '${bad}' to be rejected`,
        );
      }
    });

    it('accepts valid public HTTPS webhook URLs', async () => {
      const safe = await validateOutboundWebhookUrl('https://shop.example.com/webhooks/fulfillio', {
        skipDnsLookup: true,
      });
      assert.equal(safe, 'https://shop.example.com/webhooks/fulfillio');
    });
  });

  describe('RateLimitGuard enforcement', () => {
    it('enforces per-route limits and returns 429 with Retry-After when exceeded', async () => {
      const reflector = {
        getAllAndOverride: (key: string) => {
          if (key === 'rate_limit_options') {
            return { limit: 2, windowMs: 60_000, scope: 'test:login' };
          }
          return false;
        },
      } as unknown as Reflector;

      const guard = new RateLimitGuard(reflector);
      const req = { method: 'POST', path: '/api/auth/login', ip: '203.0.113.10', headers: {} };
      const res: any = { headers: {} };

      assert.equal(await guard.canActivate(makeExecutionContext(req, res)), true);
      assert.equal(res.headers['X-RateLimit-Remaining'], '1');
      assert.equal(await guard.canActivate(makeExecutionContext(req, res)), true);
      assert.equal(res.headers['X-RateLimit-Remaining'], '0');

      await assert.rejects(
        () => Promise.resolve(guard.canActivate(makeExecutionContext(req, res))),
        (err: any) => err instanceof HttpException && err.getStatus() === 429,
      );
      assert.ok(Number(res.headers['Retry-After']) >= 1);
    });

    it('shares rate-limit counters across multiple guard instances via Redis INCR + PEXPIRE', async () => {
      const reflector = {
        getAllAndOverride: (key: string) => {
          if (key === 'rate_limit_options') {
            return { limit: 2, windowMs: 30_000, scope: 'test:redis-shared' };
          }
          return false;
        },
      } as unknown as Reflector;

      const counters = new Map<string, { count: number; ttlMs: number }>();
      const sharedRedis: any = {
        incrWithPexpire: async (key: string, windowMs: number) => {
          const cur = counters.get(key) || { count: 0, ttlMs: windowMs };
          cur.count += 1;
          counters.set(key, cur);
          return { count: cur.count, ttlMs: cur.ttlMs };
        },
      };

      const instanceA = new RateLimitGuard(reflector, sharedRedis);
      const instanceB = new RateLimitGuard(reflector, sharedRedis);
      const req = { method: 'POST', path: '/api/orders', ip: '198.51.100.42', headers: {} };
      const resA: any = { headers: {} };
      const resB: any = { headers: {} };

      assert.equal(await instanceA.canActivate(makeExecutionContext(req, resA)), true);
      assert.equal(resA.headers['X-RateLimit-Remaining'], '1');

      assert.equal(await instanceB.canActivate(makeExecutionContext(req, resB)), true);
      assert.equal(resB.headers['X-RateLimit-Remaining'], '0');

      // Third request on Instance A is blocked because Redis counter is shared
      await assert.rejects(
        () => instanceA.canActivate(makeExecutionContext(req, resA)),
        (err: any) => err instanceof HttpException && err.getStatus() === 429,
      );
    });
  });

  describe('Tenant isolation, API-key PII redaction, and RBAC checks', () => {
    it('redacts raw NID/KYC docs and payout account numbers when MerchantController.getProfile is called via API_KEY', async () => {
      const mockMerchantService: any = {
        getProfile: async (id: string) => ({
          id,
          merchantCode: 'MC-202',
          businessName: 'Tenant Two',
          storeName: 'Tenant Two',
          status: 'APPROVED',
          verified: true,
          baseHandlingFee: 30,
          monthlyStorageFee: 1000,
          webhookUrl: 'https://tenant2.example.com/wh',
          kycData: {
            nidNumber: '1990123456789',
            nidDocUrl: '/uploads/nid.png',
            verificationStatus: 'VERIFIED',
          },
          payoutAccount: {
            accountNumber: '01799999999',
            status: 'VERIFIED',
          },
        }),
      };
      const controller = new MerchantController(mockMerchantService);

      const apiKeyRes: any = await controller.getProfile(
        { user: { merchantId: 'mrc-202', role: UserRole.MERCHANT }, authMethod: 'API_KEY' },
        'MC-101', // spoofed query should be ignored
      );

      assert.equal(apiKeyRes.id, 'mrc-202');
      assert.equal(apiKeyRes.kycData, undefined);
      assert.equal(apiKeyRes.payoutAccount, undefined);
      assert.equal(apiKeyRes.kycStatus, 'VERIFIED');
      assert.equal(apiKeyRes.payoutStatus, 'VERIFIED');
    });

    it('blocks merchants from marking orders DELIVERED via PATCH /orders/:id/status and caps /orders/bulk at 500', async () => {
      const mockOrderService: any = {
        resolveMerchant: async (id: string) => ({ id }),
        updateOrderStatus: async () => ({}),
        bulkCreateOrders: async () => ({}),
      };
      const controller = new OrderController(mockOrderService);
      const merchantReq = { user: { merchantId: 'mrc-1', role: UserRole.MERCHANT }, authMethod: 'API_KEY' };

      await assert.rejects(
        () => controller.updateStatus(merchantReq, 'ord-1', OrderStatus.DELIVERED),
        ForbiddenException,
      );

      const oversized = Array.from({ length: 501 }, () => ({
        customerName: 'X',
        customerPhone: '01700000001',
        customerAddress: 'Dhaka',
        memoCode: 'MEMO-DEFAULT',
        items: [],
      }));
      await assert.rejects(
        () => controller.bulkCreateOrders(merchantReq, { orders: oversized }),
        /maximum of 500 orders/i,
      );
    });

    it('prevents cross-tenant PII leak in MemoEngineService.compileInvoice', async () => {
      const mockRepo: any = {
        findOrderWithItemsAndMerchant: async () => ({
          id: 'ord-victim',
          merchantId: 'mrc-victim',
          customerName: 'Victim Customer',
          customerPhone: '01700000001',
          customerAddress: 'Secret Home Address',
          items: [],
          merchant: { businessName: 'Victim Store', phone: '01800000000' },
        }),
      };
      const service = new MemoEngineService(mockRepo);

      await assert.rejects(
        () => service.compileInvoice('ord-victim', 'mrc-attacker'),
        NotFoundException,
      );
    });

    it('blocks cross-tenant courier recall & tracking history and omits codAmount from public tracking', async () => {
      const mockRepo: any = {
        findOrderForBooking: async () => ({
          id: 'ord-victim',
          merchantId: 'mrc-victim',
          courierProvider: 'STEADFAST',
        }),
        getOrderByTrackingCode: async () => ({
          trackingCode: 'SF-12345',
          consignmentId: 'CN-999',
          courierTrackingLink: 'https://steadfast.com.bd/t/SF-12345',
          status: 'DISPATCHED',
          courierDeliveryStatus: 'in_transit',
          courierProvider: 'STEADFAST',
          merchant: { businessName: 'Example Store' },
          city: 'Dhaka',
          codAmount: 2500,
          updatedAt: new Date('2026-11-30T10:00:00Z'),
        }),
      };
      const shippingService = new ShippingService(mockRepo, {} as any, {} as any);

      await assert.rejects(
        () => shippingService.getOrderTrackingHistory('ord-victim', 'mrc-attacker'),
        NotFoundException,
      );
      await assert.rejects(
        () => shippingService.createCourierReturnRequest('ord-victim', 'hijack', 'mrc-attacker'),
        NotFoundException,
      );

      const pub: any = await shippingService.getPublicTracking('SF-12345');
      assert.equal(pub.trackingCode, 'SF-12345');
      assert.equal(pub.codAmount, undefined);
      assert.equal(pub.consignmentId, undefined);
    });

    it('rejects warehouse worker PIN login when user.workerPin is null', async () => {
      const mockAuthRepo: any = {
        findOperatorByCodeOrEmail: async () => ({
          id: 'op-1',
          email: 'op@fulfillio.online',
          role: UserRole.WAREHOUSE_OPERATOR,
          workerPin: null,
        }),
      };
      const authService = new AuthService(mockAuthRepo, {} as any, { get: () => 'dev' } as any);

      await assert.rejects(
        () => authService.loginWithWorkerPin('op@fulfillio.online', '1234'),
        UnauthorizedException,
      );
    });
  });
});
