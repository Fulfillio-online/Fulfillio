import { UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';

const STATUS_CACHE_TTL_MS = 30_000;

/**
 * Shared active-subject verification for both JwtAuthGuard and JwtOrApiKeyGuard.
 * Ensures deactivated/deleted staff/users (isActive === false) and non-APPROVED merchants
 * are rejected immediately even if they hold an unexpired JWT.
 */
export async function verifyActiveJwtSubject(
  payload: any,
  prisma?: PrismaService,
  redis?: RedisService,
): Promise<void> {
  if (!prisma) return;

  const userId = typeof payload?.sub === 'string' ? payload.sub.trim() : '';
  const merchantId = typeof payload?.merchantId === 'string' ? payload.merchantId.trim() : '';

  // A. Check user active status (and refresh role if returned)
  if (userId) {
    const userCacheKey = `auth:user:active:${userId}`;
    let cachedUserState = await redis?.get(userCacheKey);

    if (!cachedUserState && typeof prisma?.user?.findUnique === 'function') {
      const user: any = await prisma.user.findUnique({
        where: { id: userId },
        select: { isActive: true, role: true },
      });
      if (!user) {
        cachedUserState = 'NOT_FOUND';
      } else if (user.isActive === false) {
        cachedUserState = 'INACTIVE';
      } else {
        cachedUserState = user.role ? `ACTIVE:${user.role}` : 'ACTIVE';
      }
      await redis?.set(userCacheKey, cachedUserState, STATUS_CACHE_TTL_MS);
    }

    if (cachedUserState === 'INACTIVE') {
      throw new UnauthorizedException(
        'Your account has been deactivated. Please contact an administrator.',
      );
    }
    if (cachedUserState === 'NOT_FOUND') {
      throw new UnauthorizedException('User account no longer exists.');
    }
    if (cachedUserState && cachedUserState.startsWith('ACTIVE:')) {
      const liveRole = cachedUserState.slice('ACTIVE:'.length).trim();
      if (liveRole) {
        payload.role = liveRole;
      }
    }
  }

  // B. Check merchant approval status (must be APPROVED)
  if (merchantId) {
    const merchantCacheKey = `auth:merchant:status:${merchantId}`;
    let cachedMerchantStatus = await redis?.get(merchantCacheKey);

    if (!cachedMerchantStatus && typeof prisma?.merchant?.findUnique === 'function') {
      const merchant = await prisma.merchant.findUnique({
        where: { id: merchantId },
        select: { status: true },
      });
      cachedMerchantStatus = merchant ? String(merchant.status) : 'NOT_FOUND';
      await redis?.set(merchantCacheKey, cachedMerchantStatus, STATUS_CACHE_TTL_MS);
    }

    if (cachedMerchantStatus && cachedMerchantStatus !== 'APPROVED') {
      throw new UnauthorizedException(
        cachedMerchantStatus === 'NOT_FOUND'
          ? 'Merchant account not found.'
          : 'Merchant account is suspended or pending approval.',
      );
    }
  }
}
