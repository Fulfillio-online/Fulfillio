import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { AuthRepository } from './auth.repository';
import { UserRole } from '@fulfillio/contracts';
import { getJwtAccessSecret, getJwtRefreshSecret } from './jwt-secret.util';

@Injectable()
export class AuthService {
  constructor(
    private readonly authRepo: AuthRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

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

    if (user.isActive === false) {
      throw new ForbiddenException(
        'Your staff account is currently suspended. Please contact warehouse administration.',
      );
    }

    if (user.role === UserRole.MERCHANT && user.merchant) {
      if (user.merchant.status === 'PENDING') {
        throw new ForbiddenException(
          'Your merchant account is pending admin approval. Please wait for approval before signing in.',
        );
      }
      if (user.merchant.status === 'SUSPENDED') {
        throw new ForbiddenException(
          'Your merchant account is currently suspended. Please contact warehouse administration.',
        );
      }
    }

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

    let pinValid = false;
    if (/^\$2[aby]\$/.test(user.workerPin)) {
      pinValid = await bcrypt.compare(cleanPin, user.workerPin);
    } else {
      const providedBuf = Buffer.from(cleanPin, 'utf8');
      const storedBuf = Buffer.from(user.workerPin, 'utf8');
      pinValid =
        providedBuf.length === storedBuf.length &&
        crypto.timingSafeEqual(providedBuf, storedBuf);
    }

    if (!pinValid) {
      throw new UnauthorizedException('Invalid operator code or PIN.');
    }
    if (user.isActive === false) {
      throw new ForbiddenException('Your staff account is currently suspended.');
    }

    await this.authRepo.touchLastActive(user.id).catch(() => {});

    return this.issueTokens(user);
  }

  private async issueTokens(user: any) {
    const payload = {
      sub: user.id,
      name: user.name,
      staffCode: user.staffCode || undefined,
      merchantId: user.merchantId,
      merchantCode: user.merchant?.merchantCode || undefined,
      email: user.email,
      role: user.role,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: getJwtAccessSecret(this.configService),
      expiresIn: '7d',
    });

    const refreshToken = await this.jwtService.signAsync(payload, {
      secret: getJwtRefreshSecret(this.configService),
      expiresIn: '7d',
    });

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
    const rawKey = `ful_live_${crypto.randomBytes(24).toString('hex')}`;
    const apiKeyHash = crypto.createHash('sha256').update(rawKey).digest('hex');

    await this.authRepo.updateMerchantApiKey(merchantId, apiKeyHash);

    return {
      apiKey: rawKey,
      prefix: rawKey.slice(0, 13),
      createdAt: new Date().toISOString(),
      note: 'Store this key safely; it will not be displayed again.',
    };
  }
}
