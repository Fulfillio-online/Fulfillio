import {
  Injectable,
  CanActivate,
  ExecutionContext,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import { getJwtAccessSecret } from '../jwt-secret.util';
import { verifyActiveJwtSubject } from './jwt-subject-verifier.util';
import { isTokenJtiRevoked } from '../token-revocation.util';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers?.authorization;

    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or invalid Authorization header');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedException('Missing Bearer token');
    }

    let payload: any;
    try {
      payload = await this.jwtService.verifyAsync(token, {
        secret: getJwtAccessSecret(this.configService),
      });
    } catch {
      throw new UnauthorizedException('Token is expired or invalid');
    }

    if (payload?.type === 'refresh') {
      throw new UnauthorizedException('Refresh tokens cannot be used to access protected resources.');
    }

    if (payload?.jti && (await isTokenJtiRevoked(String(payload.jti), this.redis))) {
      throw new UnauthorizedException('Token has been revoked.');
    }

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
