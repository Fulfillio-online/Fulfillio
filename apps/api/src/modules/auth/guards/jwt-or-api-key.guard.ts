import {
  Injectable,
  CanActivate,
  ExecutionContext,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { UserRole } from '@fulfillio/contracts';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import { getJwtAccessSecret } from '../jwt-secret.util';
import { verifyActiveJwtSubject } from './jwt-subject-verifier.util';
import { isTokenJtiRevoked } from '../token-revocation.util';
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
export class JwtOrApiKeyGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers?.authorization;
    const apiKey = extractApiKeyHeader(request.headers);

    // 1. Explicit Merchant API Key always takes precedence over any ambient Bearer JWT
    if (apiKey) {
      const hashedKey = crypto.createHash('sha256').update(apiKey).digest('hex');
      const merchant = await resolveApprovedMerchantByApiKeyHash(hashedKey, this.prisma, this.redis);

      if (!merchant) {
        throw new UnauthorizedException('Invalid or inactive X-Fulfillio-Api-Key.');
      }

      request.merchant = merchant;
      request.user = {
        merchantId: merchant.id,
        merchantCode: merchant.merchantCode,
        role: UserRole.MERCHANT,
      };
      request.authMethod = 'API_KEY';
      return true;
    }

    // 2. Fall back to cryptographically verified JWT Bearer token when no API key is provided
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) {
        let payload: any = null;
        try {
          payload = await this.jwtService.verifyAsync(token, {
            secret: getJwtAccessSecret(this.configService),
          });
        } catch {
          throw new UnauthorizedException('Bearer token is expired or invalid.');
        }

        if (payload) {
          if (payload.type === 'refresh') {
            throw new UnauthorizedException('Refresh tokens cannot be used to access protected resources.');
          }
          if (payload.jti && (await isTokenJtiRevoked(String(payload.jti), this.redis))) {
            throw new UnauthorizedException('Token has been revoked.');
          }
          // Verify that deactivated users or suspended merchants cannot reuse old JWTs
          await verifyActiveJwtSubject(payload, this.prisma, this.redis);

          request.user = payload;
          request.authMethod = 'JWT';
          if (payload.merchantId) {
            request.merchant = {
              id: payload.merchantId,
              merchantCode: payload.merchantCode,
            };
          }
          return true;
        }
      }
    }

    throw new UnauthorizedException(
      'Authentication required. Provide a valid Bearer JWT token or X-Fulfillio-Api-Key header.',
    );
  }
}
