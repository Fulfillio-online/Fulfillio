import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  Optional,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { AuthRepository } from './auth.repository';
import { UserRole } from '@fulfillio/contracts';
import { getJwtAccessSecret, getJwtRefreshSecret } from './jwt-secret.util';
import { RedisService } from '../../redis/redis.service';
import { getApiKeyCacheKey } from './guards/api-key-lookup.util';
import {
  computeRemainingTokenTtlMs,
  isTokenJtiRevoked,
  parseExpiryToMs,
  revokeTokenJti,
} from './token-revocation.util';

const VALID_EXPIRY_REGEX = /^\d+\s*(ms|s|m|h|d|w|y)?$/i;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly authRepo: AuthRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  private resolveExpiry(
    configKeys: string[],
    envKey: string,
    fallback: string,
  ): string {
    for (const key of configKeys) {
      const val = this.configService?.get<string>(key);
      if (typeof val === 'string' && VALID_EXPIRY_REGEX.test(val.trim())) {
        return val.trim();
      }
    }
    const envVal = process.env[envKey];
    if (typeof envVal === 'string' && VALID_EXPIRY_REGEX.test(envVal.trim())) {
      return envVal.trim();
    }
    return fallback;
  }

  private assertActiveUserAndMerchant(user: any): void {
    if (user.isActive === false) {
      throw new ForbiddenException(
        'Your staff account is currently suspended. Please contact warehouse administration.',
      );
    }

    if (user.role === UserRole.MERCHANT || user.role === UserRole.RESELLER) {
      if (!user.merchant) {
        throw new ForbiddenException('Merchant profile is not linked to this account.');
      }
      if (user.merchant.status === 'PENDING') {
        throw new ForbiddenException(
          'Your merchant account is pending admin approval. Please wait for approval before signing in.',
        );
      }
      if (user.merchant.status === 'SUSPENDED' || user.merchant.status !== 'APPROVED') {
        throw new ForbiddenException(
          'Your merchant account is currently suspended. Please contact warehouse administration.',
        );
      }
    }
  }

  /**
   * Register a new merchant user & tenant profile with auto-generated Merchant Code (MC-101, MC-102...)
   */
  async registerMerchant(data: {
    businessName: string;
    ownerName?: string;
    email: string;
    phone?: string;
    password: string;
  }) {
    const existing = await this.authRepo.findUserByEmail(data.email);
    if (existing) {
      throw new ConflictException(`User with email '${data.email}' already exists.`);
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(data.password, salt);

    const result = await this.authRepo.registerMerchantWithUser({
      businessName: data.businessName,
      ownerName: data.ownerName,
      email: data.email,
      phone: data.phone,
      passwordHash,
    });

    return {
      ...result,
      message: 'Registration submitted. Account pending admin approval.',
    };
  }

  /**
   * Authenticate user with password (by email or staffCode) and return JWT
   */
  async login(emailOrCode: string, pass: string) {
    const user = await this.authRepo.findUserByEmailOrStaffCode(emailOrCode);
    if (!user) {
      throw new UnauthorizedException('Invalid credentials.');
    }

    const isValid = await bcrypt.compare(pass, user.passwordHash);
    if (!isValid) {
      throw new UnauthorizedException('Invalid credentials.');
    }

    this.assertActiveUserAndMerchant(user);

    await this.authRepo.touchLastActive(user.id).catch(() => {});

    return this.issueTokens(user);
  }

  /**
   * Fast 4-digit PIN authentication for Warehouse Handheld Operators
   */
  async loginWithWorkerPin(operatorCode: string, pin: string) {
    const cleanCode = (operatorCode || '').trim();
    const cleanPin = (pin || '').trim();
    if (!cleanCode || !cleanPin || cleanPin.length < 4) {
      throw new UnauthorizedException('Invalid operator code or PIN.');
    }

    const user = await this.authRepo.findOperatorByCodeOrEmail(cleanCode);
    if (!user || !user.workerPin) {
      throw new UnauthorizedException('Invalid operator code or PIN.');
    }

    const isProd =
      (this.configService?.get<string>('NODE_ENV') || process.env.NODE_ENV) === 'production';

    let pinValid = false;
    let usedPlaintextFallback = false;

    if (/^\$2[aby]\$/.test(user.workerPin)) {
      pinValid = await bcrypt.compare(cleanPin, user.workerPin);
    } else if (!isProd) {
      const providedBuf = Buffer.from(cleanPin, 'utf8');
      const storedBuf = Buffer.from(user.workerPin, 'utf8');
      pinValid =
        providedBuf.length === storedBuf.length &&
        crypto.timingSafeEqual(providedBuf, storedBuf);
      if (pinValid) {
        usedPlaintextFallback = true;
      }
    } else {
      throw new UnauthorizedException('Invalid operator code or PIN.');
    }

    if (!pinValid) {
      throw new UnauthorizedException('Invalid operator code or PIN.');
    }
    if (user.isActive === false) {
      throw new ForbiddenException('Your staff account is currently suspended.');
    }

    if (usedPlaintextFallback) {
      this.logger.warn(
        `Plaintext workerPin fallback used in non-production for operator '${user.staffCode || user.id}'; auto-rehashing to bcrypt.`,
      );
      const hashedPin = await bcrypt.hash(cleanPin, 10);
      await this.authRepo.updateWorkerPinHash?.(user.id, hashedPin).catch(() => {});
    }

    await this.authRepo.touchLastActive(user.id).catch(() => {});

    return this.issueTokens(user);
  }

  /**
   * Rotate refresh token and issue a fresh access/refresh token pair.
   */
  async refreshTokens(refreshToken: string) {
    const cleanToken = typeof refreshToken === 'string' ? refreshToken.trim() : '';
    if (!cleanToken) {
      throw new UnauthorizedException('Refresh token is required.');
    }

    let payload: any;
    try {
      payload = await this.jwtService.verifyAsync(cleanToken, {
        secret: getJwtRefreshSecret(this.configService),
      });
    } catch {
      throw new UnauthorizedException('Refresh token is expired or invalid.');
    }

    if (!payload?.sub || payload.type !== 'refresh') {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    if (payload.jti && (await isTokenJtiRevoked(String(payload.jti), this.redis))) {
      throw new UnauthorizedException('Refresh token has been revoked.');
    }

    const user = await this.authRepo.findUserById(String(payload.sub));
    if (!user) {
      throw new UnauthorizedException('User account no longer exists.');
    }

    this.assertActiveUserAndMerchant(user);

    if (payload.jti) {
      const refreshExpiry = this.resolveExpiry(
        ['JWT_REFRESH_EXPIRY', 'jwt.refreshExpiry'],
        'JWT_REFRESH_EXPIRY',
        '7d',
      );
      const fallbackTtlMs = parseExpiryToMs(refreshExpiry, 7 * 86_400_000);
      const remainingTtlMs = computeRemainingTokenTtlMs(payload, fallbackTtlMs);
      await revokeTokenJti(String(payload.jti), remainingTtlMs, this.redis);
    }

    await this.authRepo.touchLastActive?.(user.id).catch(() => {});

    return this.issueTokens(user);
  }

  /**
   * Revoke access and/or refresh token JTIs on logout.
   */
  async logout(input: { accessToken?: string; refreshToken?: string }) {
    let revokedCount = 0;

    const cleanAccess = typeof input?.accessToken === 'string' ? input.accessToken.trim() : '';
    if (cleanAccess) {
      try {
        const accessPayload: any = await this.jwtService.verifyAsync(cleanAccess, {
          secret: getJwtAccessSecret(this.configService),
          ignoreExpiration: true,
        });
        if (accessPayload?.jti && accessPayload?.type !== 'refresh') {
          const accessExpiry = this.resolveExpiry(
            ['JWT_ACCESS_EXPIRY', 'jwt.accessExpiry'],
            'JWT_ACCESS_EXPIRY',
            '15m',
          );
          const ttlMs = computeRemainingTokenTtlMs(
            accessPayload,
            parseExpiryToMs(accessExpiry, 15 * 60_000),
          );
          if (ttlMs > 0) {
            await revokeTokenJti(String(accessPayload.jti), ttlMs, this.redis);
            revokedCount += 1;
          }
        }
      } catch {
        // Ignore invalid/forged access token during best-effort logout
      }
    }

    const cleanRefresh = typeof input?.refreshToken === 'string' ? input.refreshToken.trim() : '';
    if (cleanRefresh) {
      try {
        const refreshPayload: any = await this.jwtService.verifyAsync(cleanRefresh, {
          secret: getJwtRefreshSecret(this.configService),
          ignoreExpiration: true,
        });
        if (refreshPayload?.jti && refreshPayload?.type !== 'access') {
          const refreshExpiry = this.resolveExpiry(
            ['JWT_REFRESH_EXPIRY', 'jwt.refreshExpiry'],
            'JWT_REFRESH_EXPIRY',
            '7d',
          );
          const ttlMs = computeRemainingTokenTtlMs(
            refreshPayload,
            parseExpiryToMs(refreshExpiry, 7 * 86_400_000),
          );
          if (ttlMs > 0) {
            await revokeTokenJti(String(refreshPayload.jti), ttlMs, this.redis);
            revokedCount += 1;
          }
        }
      } catch {
        // Ignore invalid/forged refresh token during best-effort logout
      }
    }

    return {
      success: true,
      revokedCount,
    };
  }

  private async issueTokens(user: any) {
    const accessExpiry = this.resolveExpiry(
      ['JWT_ACCESS_EXPIRY', 'jwt.accessExpiry'],
      'JWT_ACCESS_EXPIRY',
      '15m',
    );
    const refreshExpiry = this.resolveExpiry(
      ['JWT_REFRESH_EXPIRY', 'jwt.refreshExpiry'],
      'JWT_REFRESH_EXPIRY',
      '7d',
    );

    const basePayload = {
      sub: user.id,
      name: user.name,
      staffCode: user.staffCode || undefined,
      merchantId: user.merchantId,
      merchantCode: user.merchant?.merchantCode || undefined,
      email: user.email,
      role: user.role,
    };

    const accessToken = await this.jwtService.signAsync(
      { ...basePayload, type: 'access', jti: crypto.randomUUID() },
      {
        secret: getJwtAccessSecret(this.configService),
        expiresIn: accessExpiry as any,
      },
    );

    const refreshToken = await this.jwtService.signAsync(
      { ...basePayload, type: 'refresh', jti: crypto.randomUUID() },
      {
        secret: getJwtRefreshSecret(this.configService),
        expiresIn: refreshExpiry as any,
      },
    );

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        staffCode: user.staffCode || null,
        name: user.name,
        email: user.email,
        phone: user.phone || user.merchant?.phone || '',
        role: user.role,
        designation: user.designation || null,
        department: user.department || null,
        shift: user.shift || null,
        assignedStation: user.assignedStation || null,
        assignedZone: user.assignedZone || null,
        assignedBins: Array.isArray((user as any).assignedBins) ? (user as any).assignedBins : [],
        isActive: user.isActive !== false,
        merchantId: user.merchantId,
        merchantCode: user.merchant?.merchantCode || undefined,
        businessName: user.merchant?.businessName || user.name,
        merchantStatus: user.merchant?.status,
      },
    };
  }

  /**
   * Generate a scoped API key for a merchant store integration
   */
  async generateApiKey(merchantId?: string) {
    if (!merchantId) {
      throw new BadRequestException('A valid merchant account is required to generate an API key.');
    }
    const previousHash =
      typeof this.authRepo.getMerchantApiKeyHash === 'function'
        ? await this.authRepo.getMerchantApiKeyHash(merchantId).catch(() => null)
        : null;

    const rawKey = `ful_live_${crypto.randomBytes(24).toString('hex')}`;
    const apiKeyHash = crypto.createHash('sha256').update(rawKey).digest('hex');

    await this.authRepo.updateMerchantApiKey(merchantId, apiKeyHash);

    if (previousHash) {
      await this.redis?.del(getApiKeyCacheKey(previousHash));
    }

    return {
      apiKey: rawKey,
      prefix: rawKey.slice(0, 13),
      createdAt: new Date().toISOString(),
      note: 'Store this key safely; it will not be displayed again.',
    };
  }
}
