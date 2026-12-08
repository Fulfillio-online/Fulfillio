import { Injectable, NestMiddleware, Optional, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import { resolveApprovedMerchantByApiKeyHash } from '../guards/api-key-lookup.util';

/**
 * Global middleware that resolves X-Fulfillio-Api-Key / X-Api-Key headers
 * into req.merchant and req.user for multi-tenant merchant API access.
 *
 * - If no API key header is present, passes through untouched (JWT / portal flows unaffected).
 * - If an API key header is present, validates SHA-256 hash against APPROVED merchants.
 */
@Injectable()
export class ApiKeyContextMiddleware implements NestMiddleware {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  async use(req: any, _res: any, next: () => void) {
    const rawKey = req.headers?.['x-fulfillio-api-key'] || req.headers?.['x-api-key'];
    const apiKey = Array.isArray(rawKey) ? rawKey[0] : rawKey;

    if (!apiKey || typeof apiKey !== 'string' || !apiKey.trim()) {
      return next();
    }

    const hashedKey = crypto.createHash('sha256').update(apiKey.trim()).digest('hex');

    const merchant = await resolveApprovedMerchantByApiKeyHash(hashedKey, this.prisma, this.redis);

    if (!merchant) {
      throw new UnauthorizedException('Invalid or inactive X-Fulfillio-Api-Key');
    }

    req.merchant = merchant;
    req.authMethod = 'API_KEY';
    if (!req.user) {
      req.user = {
        merchantId: merchant.id,
        merchantCode: merchant.merchantCode,
        role: 'MERCHANT',
      };
    }

    return next();
  }
}
