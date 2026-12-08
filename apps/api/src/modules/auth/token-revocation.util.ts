import { RedisService } from '../../redis/redis.service';

const REVOKED_JTI_PREFIX = 'auth:revoked:jti:';
const MAX_FALLBACK_REVOKED_JTIS = 10_000;
const fallbackRevokedJtis = new Map<string, number>();
let lastPrunedAt = 0;

function pruneExpiredRevocations(now: number): void {
  const periodic = now - lastPrunedAt >= 60_000;
  const overCap = fallbackRevokedJtis.size >= MAX_FALLBACK_REVOKED_JTIS;
  if (!periodic && !overCap) return;

  lastPrunedAt = now;
  for (const [jti, expiresAt] of fallbackRevokedJtis.entries()) {
    if (expiresAt <= now) {
      fallbackRevokedJtis.delete(jti);
    }
  }

  if (fallbackRevokedJtis.size >= MAX_FALLBACK_REVOKED_JTIS) {
    const excess =
      fallbackRevokedJtis.size - Math.floor(MAX_FALLBACK_REVOKED_JTIS * 0.8);
    let evicted = 0;
    for (const jti of fallbackRevokedJtis.keys()) {
      fallbackRevokedJtis.delete(jti);
      evicted += 1;
      if (evicted >= excess) break;
    }
  }
}

export function parseExpiryToMs(expiry: string | undefined, fallbackMs: number): number {
  const raw = String(expiry || '').trim();
  const match = raw.match(/^(\d+)\s*(ms|s|m|h|d|w|y)?$/i);
  if (!match) return fallbackMs;

  const value = Number(match[1]);
  const unit = (match[2] || 's').toLowerCase();
  const multipliers: Record<string, number> = {
    ms: 1,
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
    w: 7 * 86_400_000,
    y: 365 * 86_400_000,
  };
  return Math.max(1_000, value * (multipliers[unit] || 1_000));
}

export function computeRemainingTokenTtlMs(
  payload: { exp?: number } | null | undefined,
  fallbackMs: number,
): number {
  if (typeof payload?.exp === 'number' && Number.isFinite(payload.exp)) {
    const remaining = payload.exp * 1000 - Date.now();
    return remaining > 0 ? remaining : 0;
  }
  return fallbackMs;
}

export async function revokeTokenJti(
  jti: string,
  ttlMs: number,
  redis?: RedisService,
): Promise<void> {
  const cleanJti = typeof jti === 'string' ? jti.trim() : '';
  if (!cleanJti || ttlMs <= 0) return;

  const storedInRedis = await redis?.set(`${REVOKED_JTI_PREFIX}${cleanJti}`, '1', ttlMs);
  if (!storedInRedis) {
    const now = Date.now();
    pruneExpiredRevocations(now);
    fallbackRevokedJtis.set(cleanJti, now + ttlMs);
  }
}

export async function isTokenJtiRevoked(
  jti?: string | null,
  redis?: RedisService,
): Promise<boolean> {
  const cleanJti = typeof jti === 'string' ? jti.trim() : '';
  if (!cleanJti) return false;

  const now = Date.now();
  const fallbackExpiresAt = fallbackRevokedJtis.get(cleanJti);
  if (fallbackExpiresAt !== undefined) {
    if (fallbackExpiresAt > now) {
      return true;
    }
    fallbackRevokedJtis.delete(cleanJti);
  }

  const redisValue = await redis?.get(`${REVOKED_JTI_PREFIX}${cleanJti}`);
  return redisValue === '1';
}

export function clearFallbackRevokedJtisForTest(): void {
  fallbackRevokedJtis.clear();
  lastPrunedAt = 0;
}
