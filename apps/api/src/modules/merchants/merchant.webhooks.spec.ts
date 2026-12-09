import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as crypto from 'crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { MerchantService } from './merchant.service';
import { MerchantRepository } from './merchant.repository';
import {
  decryptString,
  encryptString,
  maskSecret,
} from '../../common/utils/credential-cipher.util';
import { getApiKeyCacheKey } from '../auth/guards/api-key-lookup.util';

function createWebhookTestHarness(initialMerchantOverrides: Record<string, any> = {}) {
  const merchants: Array<Record<string, any>> = [
    {
      id: 'uuid-mc-200',
      merchantCode: 'MC-200',
      businessName: 'Dhaka Goods Ltd',
      ownerName: 'Rahim Uddin',
      email: 'rahim@example.com',
      status: 'APPROVED',
      apiKeyHash: 'legacy-hash-1',
      webhookUrl: null,
      webhookSecret: null,
      baseHandlingFee: 50,
      monthlyStorageFee: 2500,
      users: [{ name: 'Rahim Uddin', email: 'rahim@example.com', role: 'MERCHANT' }],
      memoTemplates: [],
      _count: { orders: 0, products: 0, settlements: 0, inboundShipments: 0 },
      ...initialMerchantOverrides,
    },
  ];

  const activeApiKeys = [
    { merchantId: 'uuid-mc-200', keyHash: 'active-key-hash-a', isActive: true },
    { merchantId: 'uuid-mc-200', keyHash: 'active-key-hash-b', isActive: true },
    { merchantId: 'uuid-mc-200', keyHash: 'revoked-key-hash-c', isActive: false },
  ];

  const deliveryLogs: Array<Record<string, any>> = [];
  const deletedCacheKeys: string[] = [];
  let lastFindLogsArgs: any = null;

  const mockPrisma = {
    merchant: {
      findFirst: async ({ where }: any) => {
        const ors = where?.OR || [];
        for (const cond of ors) {
          if (cond.id) {
            const hit = merchants.find((m) => m.id === cond.id);
            if (hit) return hit;
          }
          if (cond.merchantCode?.equals) {
            const target = String(cond.merchantCode.equals).toUpperCase();
            const hit = merchants.find((m) => m.merchantCode.toUpperCase() === target);
            if (hit) return hit;
          }
          if (cond.email) {
            const hit = merchants.find((m) => m.email.toLowerCase() === cond.email.toLowerCase());
            if (hit) return hit;
          }
        }
        return null;
      },
      update: async ({ where, data }: any) => {
        const idx = merchants.findIndex((m) => m.id === where.id);
        if (idx < 0) throw new Error('Not found');
        merchants[idx] = { ...merchants[idx], ...data };
        return merchants[idx];
      },
    },
    merchantApiKey: {
      findMany: async ({ where }: any) =>
        activeApiKeys
          .filter(
            (k) =>
              k.merchantId === where.merchantId &&
              (where.isActive === undefined || k.isActive === where.isActive),
          )
          .map((k) => ({ keyHash: k.keyHash })),
    },
    webhookDeliveryLog: {
      findMany: async (args: any) => {
        lastFindLogsArgs = args;
        return deliveryLogs
          .filter((log) => log.merchantId === args.where.merchantId)
          .slice(0, args.take);
      },
      create: async ({ data }: any) => {
        const row = {
          id: `log-${deliveryLogs.length + 1}`,
          createdAt: new Date('2026-12-09T12:00:00.000Z'),
          updatedAt: new Date('2026-12-09T12:00:00.000Z'),
          nextRetryAt: null,
          ...data,
        };
        deliveryLogs.unshift(row);
        return row;
      },
    },
  } as any;

  const mockRedis = {
    del: async (key: string) => {
      deletedCacheKeys.push(key);
      return 1;
    },
  } as any;

  const repository = new MerchantRepository(mockPrisma);
  const service = new MerchantService(repository, mockRedis);

  return {
    merchants,
    deliveryLogs,
    deletedCacheKeys,
    getLastFindLogsArgs: () => lastFindLogsArgs,
    service,
  };
}

describe('MerchantService webhook configuration, secret lifecycle & test ping', () => {
  it('configureWebhook encrypts secret at rest with v1:, preserves secret unless rotateSecret=true, and invalidates caches', async () => {
    const { merchants, deletedCacheKeys, service } = createWebhookTestHarness();

    const first = await service.configureWebhook('MC-200', 'https://93.184.216.34/hooks');
    assert.equal(first.success, true);
    assert.equal(first.webhookUrl, 'https://93.184.216.34/hooks');
    assert.match(first.webhookSecret, /^whsec_[a-f0-9]{40}$/);
    assert.equal(first.webhookSecretMasked, maskSecret(first.webhookSecret));
    assert.equal(first.hasWebhookSecret, true);
    assert.equal(first.secretRotated, true);

    const persistedEncrypted = merchants[0].webhookSecret;
    assert.ok(persistedEncrypted.startsWith('v1:'));
    assert.equal(decryptString(persistedEncrypted), first.webhookSecret);

    assert.ok(deletedCacheKeys.includes(getApiKeyCacheKey('legacy-hash-1')));
    assert.ok(deletedCacheKeys.includes(getApiKeyCacheKey('active-key-hash-a')));
    assert.ok(deletedCacheKeys.includes(getApiKeyCacheKey('active-key-hash-b')));
    assert.ok(!deletedCacheKeys.includes(getApiKeyCacheKey('revoked-key-hash-c')));

    // Update URL without rotating secret
    const second = await service.configureWebhook(
      'MC-200',
      'https://93.184.216.34/hooks/v2',
      false,
    );
    assert.equal(second.webhookUrl, 'https://93.184.216.34/hooks/v2');
    assert.equal(second.webhookSecret, first.webhookSecret);
    assert.equal(second.secretRotated, false);
    assert.ok(merchants[0].webhookSecret.startsWith('v1:'));

    // Rotate secret explicitly
    const third = await service.configureWebhook(
      'MC-200',
      'https://93.184.216.34/hooks/v2',
      true,
    );
    assert.equal(third.secretRotated, true);
    assert.notEqual(third.webhookSecret, first.webhookSecret);
    assert.match(third.webhookSecret, /^whsec_[a-f0-9]{40}$/);
    assert.equal(decryptString(merchants[0].webhookSecret), third.webhookSecret);
  });

  it('getWebhookConfig returns masked secret only and never leaks plaintext', async () => {
    const plainSecret = 'whsec_1234567890abcdef1234567890abcdef12345678';
    const { service } = createWebhookTestHarness({
      webhookUrl: 'https://93.184.216.34/hooks',
      webhookSecret: encryptString(plainSecret),
    });

    const config = await service.getWebhookConfig('MC-200');
    assert.equal(config.webhookUrl, 'https://93.184.216.34/hooks');
    assert.equal(config.hasWebhookSecret, true);
    assert.equal(config.webhookSecretMasked, maskSecret(plainSecret));
    assert.equal((config as any).webhookSecret, undefined);

    const emptyHarness = createWebhookTestHarness();
    const emptyConfig = await emptyHarness.service.getWebhookConfig('MC-200');
    assert.deepEqual(emptyConfig, {
      webhookUrl: null,
      hasWebhookSecret: false,
      webhookSecretMasked: null,
    });
  });

  it('revealWebhookSecret decrypts v1: secrets, supports legacy plaintext, and throws 404 when unconfigured', async () => {
    const plainSecret = 'whsec_abcdef1234567890abcdef1234567890abcdef12';
    const v1Harness = createWebhookTestHarness({
      webhookSecret: encryptString(plainSecret),
    });
    const revealedV1 = await v1Harness.service.revealWebhookSecret('MC-200');
    assert.deepEqual(revealedV1, {
      webhookSecret: plainSecret,
      webhookSecretMasked: maskSecret(plainSecret),
    });

    const legacySecret = 'whsec_legacy_plaintext_secret_9999';
    const legacyHarness = createWebhookTestHarness({
      webhookSecret: legacySecret,
    });
    const revealedLegacy = await legacyHarness.service.revealWebhookSecret('MC-200');
    assert.deepEqual(revealedLegacy, {
      webhookSecret: legacySecret,
      webhookSecretMasked: maskSecret(legacySecret),
    });

    const missingHarness = createWebhookTestHarness({ webhookSecret: null });
    await assert.rejects(
      () => missingHarness.service.revealWebhookSecret('MC-200'),
      (err: any) => err instanceof NotFoundException,
    );
  });

  it('rotateWebhookSecret requires webhookUrl and saves new v1: encrypted secret', async () => {
    const missingUrlHarness = createWebhookTestHarness({ webhookUrl: null });
    await assert.rejects(
      () => missingUrlHarness.service.rotateWebhookSecret('MC-200'),
      (err: any) => err instanceof BadRequestException,
    );

    const oldSecret = 'whsec_oldsecret123456789012345678901234567890';
    const { merchants, deletedCacheKeys, service } = createWebhookTestHarness({
      webhookUrl: 'https://93.184.216.34/hooks',
      webhookSecret: encryptString(oldSecret),
    });

    const rotated = await service.rotateWebhookSecret('MC-200');
    assert.equal(rotated.success, true);
    assert.equal(rotated.webhookUrl, 'https://93.184.216.34/hooks');
    assert.equal(rotated.hasWebhookSecret, true);
    assert.notEqual(rotated.webhookSecret, oldSecret);
    assert.match(rotated.webhookSecret, /^whsec_[a-f0-9]{40}$/);
    assert.equal(rotated.webhookSecretMasked, maskSecret(rotated.webhookSecret));
    assert.ok(merchants[0].webhookSecret.startsWith('v1:'));
    assert.equal(decryptString(merchants[0].webhookSecret), rotated.webhookSecret);
    assert.ok(deletedCacheKeys.includes(getApiKeyCacheKey('active-key-hash-a')));
  });

  it('listWebhookLogs clamps limit 1..100 and serializes ISO dates', async () => {
    const { deliveryLogs, getLastFindLogsArgs, service } = createWebhookTestHarness();
    deliveryLogs.push({
      id: 'log-1',
      merchantId: 'uuid-mc-200',
      event: 'order.created',
      endpointUrl: 'https://93.184.216.34/hooks',
      attempts: 2,
      statusCode: 500,
      responseBody: 'Internal error',
      isSuccess: false,
      failedReason: 'HTTP 500',
      nextRetryAt: new Date('2026-12-09T12:05:00.000Z'),
      createdAt: new Date('2026-12-09T12:00:00.000Z'),
    });

    const logs = await service.listWebhookLogs('MC-200', 500);
    assert.equal(getLastFindLogsArgs().take, 100);
    assert.equal(logs.length, 1);
    assert.deepEqual(logs[0], {
      id: 'log-1',
      event: 'order.created',
      endpointUrl: 'https://93.184.216.34/hooks',
      attempts: 2,
      statusCode: 500,
      responseBody: 'Internal error',
      isSuccess: false,
      failedReason: 'HTTP 500',
      nextRetryAt: '2026-12-09T12:05:00.000Z',
      createdAt: '2026-12-09T12:00:00.000Z',
    });

    await service.listWebhookLogs('MC-200', 0);
    assert.equal(getLastFindLogsArgs().take, 1);
  });

  it('sendTestWebhookPing signs payload with decrypted secret and persists success & failure logs', async () => {
    const plainSecret = 'whsec_testpingsecret1234567890abcdef123456';
    const { deliveryLogs, service } = createWebhookTestHarness({
      webhookUrl: 'https://93.184.216.34/hooks',
      webhookSecret: encryptString(plainSecret),
    });

    const originalFetch = globalThis.fetch;
    try {
      let capturedHeaders: Record<string, string> = {};
      let capturedBody = '';
      globalThis.fetch = (async (_url: any, init: any) => {
        capturedHeaders = init.headers;
        capturedBody = init.body;
        return new Response('ok', { status: 200 });
      }) as typeof fetch;

      const okResult = await service.sendTestWebhookPing('MC-200');
      assert.equal(okResult.success, true);
      assert.equal(okResult.deliveryLog.isSuccess, true);
      assert.equal(okResult.deliveryLog.statusCode, 200);
      assert.equal(okResult.deliveryLog.responseBody, 'ok');
      assert.equal(okResult.deliveryLog.event, 'ping.test_event');
      assert.equal(capturedHeaders['X-Fulfillio-Event'], 'ping.test_event');

      const expectedSig = crypto
        .createHmac('sha256', plainSecret)
        .update(capturedBody)
        .digest('hex');
      assert.equal(capturedHeaders['X-Fulfillio-Signature'], expectedSig);

      // Non-2xx response
      globalThis.fetch = (async () => new Response('Bad Gateway', { status: 502 })) as typeof fetch;
      const httpFailResult = await service.sendTestWebhookPing('MC-200');
      assert.equal(httpFailResult.success, false);
      assert.equal(httpFailResult.deliveryLog.isSuccess, false);
      assert.equal(httpFailResult.deliveryLog.statusCode, 502);
      assert.match(httpFailResult.deliveryLog.failedReason || '', /502/);

      // Network / timeout error
      globalThis.fetch = (async () => {
        throw new Error('connect ETIMEDOUT');
      }) as typeof fetch;
      const networkFailResult = await service.sendTestWebhookPing('MC-200');
      assert.equal(networkFailResult.success, false);
      assert.equal(networkFailResult.deliveryLog.isSuccess, false);
      assert.equal(networkFailResult.deliveryLog.statusCode, null);
      assert.equal(networkFailResult.deliveryLog.failedReason, 'connect ETIMEDOUT');
      assert.equal(deliveryLogs.length, 3);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('updateMerchantStatusAndRates clears active MerchantApiKey caches when status changes', async () => {
    const { deletedCacheKeys, service } = createWebhookTestHarness();

    await service.updateMerchantStatusAndRates('MC-200', { status: 'SUSPENDED' });
    assert.ok(deletedCacheKeys.includes('auth:merchant:status:uuid-mc-200'));
    assert.ok(deletedCacheKeys.includes(getApiKeyCacheKey('legacy-hash-1')));
    assert.ok(deletedCacheKeys.includes(getApiKeyCacheKey('active-key-hash-a')));
    assert.ok(deletedCacheKeys.includes(getApiKeyCacheKey('active-key-hash-b')));
  });
});
