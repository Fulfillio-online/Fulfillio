import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';

export const API_KEY_CACHE_TTL_MS = 30_000;

export function getApiKeyCacheKey(hashedKey: string): string {
  return `auth:apikey:${hashedKey}`;
}

export const SAFE_API_KEY_MERCHANT_SELECT = {
  id: true,
  merchantCode: true,
  businessName: true,
  status: true,
  webhookUrl: true,
  webhookSecret: true,
  baseHandlingFee: true,
  monthlyStorageFee: true,
  apiKeyHash: true,
} as const;

export async function resolveApprovedMerchantByApiKeyHash(
  hashedKey: string,
  prisma: PrismaService,
  redis?: RedisService,
): Promise<Record<string, any> | null> {
  const cacheKey = getApiKeyCacheKey(hashedKey);

  try {
    const cachedRaw = await redis?.get(cacheKey);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      if (parsed && typeof parsed === 'object' && parsed.id && parsed.status === 'APPROVED') {
        if (parsed.apiKeyExpiresAt && new Date(parsed.apiKeyExpiresAt).getTime() <= Date.now()) {
          await redis?.del?.(cacheKey).catch(() => {});
          return null;
        }
        return parsed;
      }
    }
  } catch {
    // Ignore cache deserialization / Redis read errors and fall back to PostgreSQL
  }

  const keyRow = await prisma.merchantApiKey?.findFirst?.({
    where: {
      keyHash: hashedKey,
      isActive: true,
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      merchant: { status: 'APPROVED' },
    },
    select: {
      id: true,
      expiresAt: true,
      merchant: { select: SAFE_API_KEY_MERCHANT_SELECT },
    },
  });

  if (keyRow?.merchant) {
    prisma.merchantApiKey
      ?.update?.({
        where: { id: keyRow.id },
        data: { lastUsedAt: new Date() },
      })
      ?.catch?.(() => {});

    let ttlMs = API_KEY_CACHE_TTL_MS;
    if (keyRow.expiresAt) {
      const remainingMs = new Date(keyRow.expiresAt).getTime() - Date.now();
      if (remainingMs <= 0) {
        return null;
      }
      ttlMs = Math.min(API_KEY_CACHE_TTL_MS, remainingMs);
    }

    const cachePayload = {
      ...keyRow.merchant,
      ...(keyRow.expiresAt ? { apiKeyExpiresAt: new Date(keyRow.expiresAt).toISOString() } : {}),
    };

    try {
      await redis?.set(cacheKey, JSON.stringify(cachePayload), ttlMs);
    } catch {
      // Never fail API key authentication if Redis write throws
    }

    return keyRow.merchant;
  }

  const merchant = await prisma.merchant.findFirst({
    where: {
      apiKeyHash: hashedKey,
      status: 'APPROVED',
    },
    select: SAFE_API_KEY_MERCHANT_SELECT,
  });

  if (merchant) {
    try {
      await redis?.set(cacheKey, JSON.stringify(merchant), API_KEY_CACHE_TTL_MS);
    } catch {
      // Never fail API key authentication if Redis write throws
    }
  }

  return merchant;
}
