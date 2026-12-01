import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { UserRole } from '@fulfillio/contracts';
import { PrismaService } from '../../../prisma/prisma.service';
import { getJwtAccessSecret } from '../jwt-secret.util';

@Injectable()
export class JwtOrApiKeyGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers?.authorization;
    const rawApiKey = request.headers?.['x-fulfillio-api-key'] || request.headers?.['x-api-key'];
    const apiKey = Array.isArray(rawApiKey) ? rawApiKey[0] : rawApiKey;

    // 1. Try cryptographically verified JWT Bearer token
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) {
        try {
          const payload = await this.jwtService.verifyAsync(token, {
            secret: getJwtAccessSecret(this.configService),
          });
          request.user = payload;
          request.authMethod = 'JWT';
          if (payload.merchantId) {
            request.merchant = {
              id: payload.merchantId,
              merchantCode: payload.merchantCode,
            };
          }
          return true;
        } catch {
          // If no API key was supplied alongside an invalid JWT, reject immediately
          if (!apiKey || typeof apiKey !== 'string' || !apiKey.trim()) {
            throw new UnauthorizedException('Bearer token is expired or invalid.');
          }
        }
      }
    }

    // 2. Try SHA-256 verified Merchant API Key
    if (typeof apiKey === 'string' && apiKey.trim()) {
      const hashedKey = crypto.createHash('sha256').update(apiKey.trim()).digest('hex');
      const merchant = await this.prisma.merchant.findFirst({
        where: {
          apiKeyHash: hashedKey,
          status: 'APPROVED',
        },
      });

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

    throw new UnauthorizedException(
      'Authentication required. Provide a valid Bearer JWT token or X-Fulfillio-Api-Key header.',
    );
  }
}
