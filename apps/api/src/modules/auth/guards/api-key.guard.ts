import { Injectable, CanActivate, ExecutionContext, Optional, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import { UserRole } from '@fulfillio/contracts';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import { resolveApprovedMerchantByApiKeyHash } from './api-key-lookup.util';

function extractApiKeyHeader(headers: Record<string, any> | undefined): string | null {
  for (const headerName of ['x-fulfillio-api-key', 'x-api-key'] as const) {
    const raw = headers?.[headerName];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed) return trimmed;
    }
  }
  return null;
}

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const apiKey = extractApiKeyHeader(request.headers);

    if (!apiKey) {
      throw new UnauthorizedException('Missing X-Fulfillio-Api-Key header');
    }

    // Hash incoming key using SHA-256
    const hashedKey = crypto.createHash('sha256').update(apiKey).digest('hex');

    const merchant = await resolveApprovedMerchantByApiKeyHash(hashedKey, this.prisma, this.redis);

    if (!merchant) {
      throw new UnauthorizedException('Invalid or inactive API Key');
    }

    // Attach authenticated merchant to request context
    request.merchant = merchant;
    request.user = {
      merchantId: merchant.id,
      merchantCode: merchant.merchantCode,
      role: UserRole.MERCHANT,
    };
    request.authMethod = 'API_KEY';
    return true;
  }
}
