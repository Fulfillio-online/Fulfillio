import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as crypto from 'crypto';
import {
  BadRequestException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { UserRole } from '@fulfillio/contracts';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { GenerateApiKeyDto } from './dto/auth.dto';
import {
  API_KEY_CACHE_TTL_MS,
  getApiKeyCacheKey,
  resolveApprovedMerchantByApiKeyHash,
} from './guards/api-key-lookup.util';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { JwtOrApiKeyGuard } from './guards/jwt-or-api-key.guard';

interface InMemoryKeyRow {
  id: string;
  merchantId: string;
  name: string;
  keyPrefix: string;
  keyLast4: string;
  keyHash: string;
  encryptedKey: string;
  isActive: boolean;
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function createHarness() {
  const merchants = new Map<string, { id: string; merchantCode: string; status: string; apiKeyHash: string | null }>([
    ['mrc-1', { id: 'mrc-1', merchantCode: 'MC-101', status: 'APPROVED', apiKeyHash: null }],
    ['mrc-2', { id: 'mrc-2', merchantCode: 'MC-202', status: 'APPROVED', apiKeyHash: 'legacy-hash-2' }],
  ]);

  const keys = new Map<string, InMemoryKeyRow>();
  let seq = 0;

  const redisStore = new Map<string, { value: string; ttlMs?: number }>();
  const deletedCacheKeys: string[] = [];

  const fakeRedis: any = {
    get: async (k: string) => redisStore.get(k)?.value ?? null,
    set: async (k: string, v: string, ttlMs?: number) => {
      redisStore.set(k, { value: v, ttlMs });
      return true;
    },
    del: async (k: string) => {
      deletedCacheKeys.push(k);
      redisStore.delete(k);
      return 1;
    },
  };

  const fakeRepo: any = {
    resolveMerchantByIdOrCode: async (idOrCode: string) => {
      const clean = idOrCode.trim().toLowerCase();
      for (const m of merchants.values()) {
        if (m.id.toLowerCase() === clean || m.merchantCode.toLowerCase() === clean) {
          return { ...m };
        }
      }
      return null;
    },
    listMerchantApiKeys: async (merchantId: string) => {
      return Array.from(keys.values())
        .filter((k) => k.merchantId === merchantId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    },
    countActiveMerchantApiKeys: async (merchantId: string) => {
      const now = Date.now();
      return Array.from(keys.values()).filter(
        (k) =>
          k.merchantId === merchantId &&
          k.isActive &&
          !k.revokedAt &&
          (!k.expiresAt || k.expiresAt.getTime() > now),
      ).length;
    },
    createMerchantApiKey: async (data: {
      merchantId: string;
      name: string;
      keyPrefix: string;
      keyLast4: string;
      keyHash: string;
      encryptedKey: string;
      expiresAt: Date | null;
    }) => {
      seq += 1;
      const now = new Date(Date.now() + seq);
      const row: InMemoryKeyRow = {
        id: `key-${seq}`,
        merchantId: data.merchantId,
        name: data.name,
        keyPrefix: data.keyPrefix,
        keyLast4: data.keyLast4,
        keyHash: data.keyHash,
        encryptedKey: data.encryptedKey,
        isActive: true,
        expiresAt: data.expiresAt,
        lastUsedAt: null,
        revokedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      keys.set(row.id, row);
      return { ...row };
    },
    findMerchantApiKeyById: async (merchantId: string, keyId: string) => {
      const row = keys.get(keyId);
      if (!row || row.merchantId !== merchantId) return null;
      return { ...row };
    },
    rotateMerchantApiKey: async (
      merchantId: string,
      keyId: string,
      data: { keyPrefix: string; keyLast4: string; keyHash: string; encryptedKey: string },
    ) => {
      const row = keys.get(keyId);
      if (!row || row.merchantId !== merchantId) throw new Error('Not found');
      Object.assign(row, data, { updatedAt: new Date() });
      return { ...row };
    },
    revokeMerchantApiKey: async (merchantId: string, keyId: string) => {
      const row = keys.get(keyId);
      if (!row || row.merchantId !== merchantId) throw new Error('Not found');
      row.isActive = false;
      row.revokedAt = new Date();
      row.updatedAt = new Date();
      return { ...row };
    },
    deleteMerchantApiKey: async (merchantId: string, keyId: string) => {
      const row = keys.get(keyId);
      if (!row || row.merchantId !== merchantId) throw new Error('Not found');
      keys.delete(keyId);
      return { ...row };
    },
  };

  const authService = new AuthService(fakeRepo, {} as any, { get: () => undefined } as any, fakeRedis);

  return {
    authService,
    merchants,
    keys,
    redisStore,
    deletedCacheKeys,
    fakeRedis,
  };
}

describe('Multi-Key Merchant API Key Lifecycle & Authentication', () => {
  it('validates GenerateApiKeyDto with name and expiresInDays options', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    const valid = await pipe.transform(
      { name: 'Shopify Store', expiresInDays: 90 },
      { type: 'body', metatype: GenerateApiKeyDto },
    );
    assert.equal(valid.name, 'Shopify Store');
    assert.equal(valid.expiresInDays, 90);

    const noExpiry = await pipe.transform(
      { name: 'Permanent Key', expiresInDays: null },
      { type: 'body', metatype: GenerateApiKeyDto },
    );
    assert.equal(noExpiry.expiresInDays, null);

    await assert.rejects(
      () =>
        pipe.transform(
          { name: 'Bad Expiry', expiresInDays: 7 },
          { type: 'body', metatype: GenerateApiKeyDto },
        ),
      BadRequestException,
    );
  });

  it('enforces JwtAuthGuard + RolesGuard (and never JwtOrApiKeyGuard) on all api-key controller routes', () => {
    const handlers = [
      AuthController.prototype.listApiKeys,
      AuthController.prototype.generateApiKey,
      AuthController.prototype.revealApiKey,
      AuthController.prototype.rotateApiKey,
      AuthController.prototype.revokeApiKey,
      AuthController.prototype.deleteApiKey,
    ];

    for (const handler of handlers) {
      const guards = Reflect.getMetadata(GUARDS_METADATA, handler) || [];
      assert.equal(guards.includes(JwtAuthGuard), true, `${handler.name} must use JwtAuthGuard`);
      assert.equal(guards.includes(RolesGuard), true, `${handler.name} must use RolesGuard`);
      assert.equal(guards.includes(JwtOrApiKeyGuard), false, `${handler.name} must not use JwtOrApiKeyGuard`);

      const roles = Reflect.getMetadata(ROLES_KEY, handler) || [];
      assert.equal(roles.includes(UserRole.MERCHANT), true);
      assert.equal(roles.includes(UserRole.RESELLER), true);
      assert.equal(roles.includes(UserRole.SUPER_ADMIN), true);
    }
  });

  it('creates keys with default naming and expiry, lists safely without keyHash/encryptedKey, and reveals encrypted secret', async () => {
    const { authService, keys } = createHarness();

    const first = await authService.generateApiKey('MC-101');
    assert.equal(first.name, 'Production Key #1');
    assert.ok(first.apiKey.startsWith('ful_live_'));
    assert.equal(first.prefix, first.apiKey.slice(0, 13));
    assert.equal(first.maskedKey, `${first.keyPrefix}••••••••${first.keyLast4}`);
    assert.equal(first.status, 'ACTIVE');
    assert.equal(first.expiresAt, null);

    const second = await authService.generateApiKey('mrc-1', {
      name: 'WooCommerce Prod',
      expiresInDays: 30,
    });
    assert.equal(second.name, 'WooCommerce Prod');
    assert.ok(second.expiresAt);
    const diffDays = (new Date(second.expiresAt).getTime() - Date.now()) / 86_400_000;
    assert.ok(diffDays > 29.9 && diffDays <= 30.01);

    const list = await authService.listApiKeys('mc-101');
    assert.equal(list.items.length, 2);
    assert.equal(list.activeCount, 2);
    assert.equal(list.maxActiveKeys, 10);
    assert.equal(list.legacyKeyActive, false);

    for (const item of list.items) {
      assert.equal((item as any).keyHash, undefined);
      assert.equal((item as any).encryptedKey, undefined);
    }

    const revealed = await authService.revealApiKey('mrc-1', second.id);
    assert.equal(revealed.apiKey, second.apiKey);
    assert.equal(revealed.name, 'WooCommerce Prod');
    assert.equal(revealed.status, 'ACTIVE');
    assert.notEqual(keys.get(second.id)?.encryptedKey, second.apiKey);
  });

  it('enforces max 10 active API keys per merchant and permits creating a new key after revoking one', async () => {
    const { authService } = createHarness();

    const createdIds: string[] = [];
    for (let i = 0; i < 10; i++) {
      const k = await authService.generateApiKey('mrc-1');
      createdIds.push(k.id);
    }

    await assert.rejects(
      () => authService.generateApiKey('mrc-1', { name: '11th Key' }),
      BadRequestException,
    );

    await authService.revokeApiKey('mrc-1', createdIds[0]);
    const replacement = await authService.generateApiKey('mrc-1', { name: 'Replacement Key' });
    assert.equal(replacement.status, 'ACTIVE');
  });

  it('enforces strict cross-tenant isolation across reveal, rotate, revoke, and delete', async () => {
    const { authService } = createHarness();

    const merchantOneKey = await authService.generateApiKey('mrc-1', { name: 'Tenant 1 Secret' });

    await assert.rejects(
      () => authService.revealApiKey('mrc-2', merchantOneKey.id),
      NotFoundException,
    );
    await assert.rejects(
      () => authService.rotateApiKey('mrc-2', merchantOneKey.id),
      NotFoundException,
    );
    await assert.rejects(
      () => authService.revokeApiKey('mrc-2', merchantOneKey.id),
      NotFoundException,
    );
    await assert.rejects(
      () => authService.deleteApiKey('mrc-2', merchantOneKey.id),
      NotFoundException,
    );
  });

  it('rotates, revokes, and deletes keys while invalidating Redis cache and blocking operations on revoked keys', async () => {
    const { authService, keys, redisStore, deletedCacheKeys } = createHarness();

    const created = await authService.generateApiKey('mrc-1', { name: 'Lifecycle Key' });
    const oldHash = keys.get(created.id)!.keyHash;
    redisStore.set(getApiKeyCacheKey(oldHash), { value: JSON.stringify({ id: 'mrc-1', status: 'APPROVED' }) });

    const rotated = await authService.rotateApiKey('mrc-1', created.id);
    assert.notEqual(rotated.apiKey, created.apiKey);
    assert.equal(deletedCacheKeys.includes(getApiKeyCacheKey(oldHash)), true);

    const revealedAfterRotate = await authService.revealApiKey('mrc-1', created.id);
    assert.equal(revealedAfterRotate.apiKey, rotated.apiKey);

    const newHash = keys.get(created.id)!.keyHash;
    redisStore.set(getApiKeyCacheKey(newHash), { value: JSON.stringify({ id: 'mrc-1', status: 'APPROVED' }) });

    const revoked = await authService.revokeApiKey('mrc-1', created.id);
    assert.equal(revoked.status, 'REVOKED');
    assert.equal(revoked.isActive, false);
    assert.equal(deletedCacheKeys.includes(getApiKeyCacheKey(newHash)), true);

    await assert.rejects(() => authService.revealApiKey('mrc-1', created.id), BadRequestException);
    await assert.rejects(() => authService.rotateApiKey('mrc-1', created.id), BadRequestException);

    redisStore.set(getApiKeyCacheKey(newHash), { value: JSON.stringify({ id: 'mrc-1', status: 'APPROVED' }) });
    const deleted = await authService.deleteApiKey('mrc-1', created.id);
    assert.deepEqual(deleted, { deleted: true, id: created.id });
    assert.equal(keys.has(created.id), false);
    assert.equal(redisStore.has(getApiKeyCacheKey(newHash)), false);
  });

  it('resolves active MerchantApiKey (updating lastUsedAt & caching with expiry cap), rejects expired/revoked, and supports legacy fallback', async () => {
    const activeRaw = 'ful_live_active_multi_key_123456';
    const activeHash = crypto.createHash('sha256').update(activeRaw).digest('hex');
    const expiredRaw = 'ful_live_expired_multi_key_123456';
    const expiredHash = crypto.createHash('sha256').update(expiredRaw).digest('hex');
    const legacyRaw = 'ful_live_legacy_merchant_key_123456';
    const legacyHash = crypto.createHash('sha256').update(legacyRaw).digest('hex');

    const soonExpiry = new Date(Date.now() + 5_000);
    let lastUsedUpdatedId: string | null = null;
    const redisStore = new Map<string, { value: string; ttlMs?: number }>();
    const fakeRedis: any = {
      get: async (k: string) => redisStore.get(k)?.value ?? null,
      set: async (k: string, v: string, ttlMs?: number) => {
        redisStore.set(k, { value: v, ttlMs });
        return true;
      },
      del: async (k: string) => {
        redisStore.delete(k);
        return 1;
      },
    };

    const fakePrisma: any = {
      merchantApiKey: {
        findFirst: async ({ where }: any) => {
          if (where?.keyHash === activeHash) {
            return {
              id: 'mak-1',
              expiresAt: soonExpiry,
              merchant: { id: 'mrc-1', merchantCode: 'MC-101', status: 'APPROVED' },
            };
          }
          return null;
        },
        update: async ({ where }: any) => {
          lastUsedUpdatedId = where.id;
          return {};
        },
      },
      merchant: {
        findFirst: async ({ where }: any) => {
          if (where?.apiKeyHash === legacyHash && where?.status === 'APPROVED') {
            return { id: 'mrc-legacy', merchantCode: 'MC-999', status: 'APPROVED' };
          }
          return null;
        },
      },
    };

    // 1. Active key resolves, updates lastUsedAt, and caps cache TTL at remaining expiry (< API_KEY_CACHE_TTL_MS)
    const resolvedActive = await resolveApprovedMerchantByApiKeyHash(activeHash, fakePrisma, fakeRedis);
    assert.equal(resolvedActive?.id, 'mrc-1');
    assert.equal(lastUsedUpdatedId, 'mak-1');

    const cachedEntry = redisStore.get(getApiKeyCacheKey(activeHash));
    assert.ok(cachedEntry);
    assert.ok((cachedEntry.ttlMs ?? 0) > 0 && (cachedEntry.ttlMs ?? 0) <= 5_000);
    assert.ok((cachedEntry.ttlMs ?? 0) < API_KEY_CACHE_TTL_MS);

    // 2. Cached entry that has passed apiKeyExpiresAt deletes cache key and returns null
    redisStore.set(getApiKeyCacheKey(expiredHash), {
      value: JSON.stringify({
        id: 'mrc-1',
        status: 'APPROVED',
        apiKeyExpiresAt: new Date(Date.now() - 1_000).toISOString(),
      }),
    });
    const resolvedExpiredFromCache = await resolveApprovedMerchantByApiKeyHash(
      expiredHash,
      fakePrisma,
      fakeRedis,
    );
    assert.equal(resolvedExpiredFromCache, null);
    assert.equal(redisStore.has(getApiKeyCacheKey(expiredHash)), false);

    // 3. Expired/revoked DB miss returns null
    const resolvedMissing = await resolveApprovedMerchantByApiKeyHash(expiredHash, fakePrisma, fakeRedis);
    assert.equal(resolvedMissing, null);

    // 4. Legacy Merchant.apiKeyHash fallback resolves even if merchantApiKey is undefined
    const legacyOnlyPrisma: any = {
      merchant: fakePrisma.merchant,
    };
    const resolvedLegacy = await resolveApprovedMerchantByApiKeyHash(legacyHash, legacyOnlyPrisma);
    assert.equal(resolvedLegacy?.id, 'mrc-legacy');
  });
});
