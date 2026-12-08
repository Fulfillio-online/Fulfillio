import 'reflect-metadata';
import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as bcrypt from 'bcrypt';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@fulfillio/contracts';
import {
  isCourierRole,
  isStaffRole,
  isSuperAdminRole,
  requireScopedMerchant,
  resolveOptionalScopedMerchant,
} from '../../common/utils/tenant-scope.util';
import {
  assertSafeExternalEndpointUrl,
  assertSafeWebOrMediaUrl,
  isSafeWebOrMediaUrl,
} from '../../common/utils/url-safety.util';
import {
  isBlockedInternalHostname,
  validateOutboundWebhookUrl,
} from '../../common/utils/webhook-url.util';
import { HttpExceptionFilter } from '../../common/filters/http-exception.filter';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { JwtOrApiKeyGuard } from './guards/jwt-or-api-key.guard';
import { getJwtAccessSecret, getJwtRefreshSecret } from './jwt-secret.util';
import { clearFallbackRevokedJtisForTest } from './token-revocation.util';
import { RegisterMerchantDto } from './dto/auth.dto';
import { CreateStaffBodyDto } from '../staff/dto/staff.dto';
import { StaffController } from '../staff/staff.controller';

function makeExecutionContext(request: any) {
  return {
    getType: () => 'http',
    getHandler: () => (() => {}),
    getClass: () => class DummyController {},
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
    }),
  } as any;
}

describe('Milestone M1 Security Hardening Suite', () => {
  afterEach(() => {
    clearFallbackRevokedJtisForTest();
  });

  describe('F-001: Role separation & tenant-scope.util.ts', () => {
    it('includes ONLY SUPER_ADMIN and WAREHOUSE_OPERATOR in isStaffRole and isolates COURIER_AGENT', () => {
      assert.equal(isStaffRole(UserRole.SUPER_ADMIN), true);
      assert.equal(isStaffRole(UserRole.WAREHOUSE_OPERATOR), true);
      assert.equal(isStaffRole(UserRole.COURIER_AGENT), false);
      assert.equal(isStaffRole(UserRole.MERCHANT), false);
      assert.equal(isStaffRole(UserRole.RESELLER), false);
      assert.equal(isStaffRole(null), false);

      assert.equal(isCourierRole(UserRole.COURIER_AGENT), true);
      assert.equal(isCourierRole(UserRole.WAREHOUSE_OPERATOR), false);
      assert.equal(isSuperAdminRole(UserRole.SUPER_ADMIN), true);
    });

    it('prevents COURIER_AGENT from bypassing tenant scope in resolveOptionalScopedMerchant and requireScopedMerchant', () => {
      const courierWithoutMerchant = {
        user: { sub: 'courier-1', role: UserRole.COURIER_AGENT },
      };
      assert.throws(
        () => resolveOptionalScopedMerchant(courierWithoutMerchant, 'mrc-victim'),
        ForbiddenException,
      );
      assert.throws(
        () => requireScopedMerchant(courierWithoutMerchant, 'mrc-victim'),
        ForbiddenException,
      );

      const courierWithOwnMerchant = {
        user: { sub: 'courier-2', role: UserRole.COURIER_AGENT, merchantId: 'mrc-own' },
      };
      assert.equal(
        resolveOptionalScopedMerchant(courierWithOwnMerchant, 'mrc-victim'),
        'mrc-own',
      );
      assert.equal(
        requireScopedMerchant(courierWithOwnMerchant, 'mrc-victim'),
        'mrc-own',
      );

      const warehouseOp = {
        user: { sub: 'op-1', role: UserRole.WAREHOUSE_OPERATOR },
      };
      assert.equal(resolveOptionalScopedMerchant(warehouseOp, 'mrc-target'), 'mrc-target');
      assert.equal(requireScopedMerchant(warehouseOp, 'mrc-target'), 'mrc-target');
    });

    it('allows MERCHANT, RESELLER, and SUPER_ADMIN on AuthController.generateApiKey', () => {
      const roles = Reflect.getMetadata(ROLES_KEY, AuthController.prototype.generateApiKey);
      assert.ok(Array.isArray(roles));
      assert.equal(roles.includes(UserRole.MERCHANT), true);
      assert.equal(roles.includes(UserRole.RESELLER), true);
      assert.equal(roles.includes(UserRole.SUPER_ADMIN), true);
      assert.equal(roles.includes(UserRole.COURIER_AGENT), false);
      assert.equal(roles.includes(UserRole.WAREHOUSE_OPERATOR), false);
    });

    it('excludes COURIER_AGENT from StaffController read/audit/orders endpoints', () => {
      const staffEndpoints = [
        StaffController.prototype.listStaff,
        StaffController.prototype.getProductFulfillmentAudit,
        StaffController.prototype.getStaffProfile,
        StaffController.prototype.getStaffOrders,
      ];

      for (const handler of staffEndpoints) {
        const roles = Reflect.getMetadata(ROLES_KEY, handler);
        assert.ok(Array.isArray(roles), `Expected @Roles metadata on ${handler.name}`);
        assert.equal(roles.includes(UserRole.SUPER_ADMIN), true);
        assert.equal(roles.includes(UserRole.WAREHOUSE_OPERATOR), true);
        assert.equal(
          roles.includes(UserRole.COURIER_AGENT),
          false,
          `COURIER_AGENT must not be permitted on StaffController.${handler.name}`,
        );
        assert.equal(roles.includes(UserRole.MERCHANT), false);
        assert.equal(roles.includes(UserRole.RESELLER), false);
      }
    });
  });

  describe('F-002: URL Safety & SSRF Helper (url-safety.util.ts)', () => {
    it('rejects XSS and unsafe protocols in isSafeWebOrMediaUrl / assertSafeWebOrMediaUrl', () => {
      const unsafeUrls = [
        'javascript:alert(1)',
        'JAVASCRIPT:alert(document.domain)',
        'java\tscript:alert(1)',
        'vbscript:msgbox(1)',
        'data:text/html,<script>alert(1)</script>',
        'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+',
        'file:///etc/passwd',
        '//attacker.example/uploads/x.png',
        '/uploads/../etc/passwd',
        'https://169.254.169.254/latest/meta-data/',
        'https://localhost/logo.png',
        'https://user:pass@example.com/logo.png',
      ];

      for (const bad of unsafeUrls) {
        assert.equal(
          isSafeWebOrMediaUrl(bad, { allowRelativeUploads: true }),
          false,
          `Expected '${bad}' to be rejected`,
        );
        assert.throws(
          () => assertSafeWebOrMediaUrl(bad, 'logoUrl', { allowRelativeUploads: true }),
          BadRequestException,
        );
      }
    });

    it('accepts safe https URLs, allowed base64 raster/PDF data URLs, and opt-in /uploads/ paths', () => {
      assert.equal(
        assertSafeWebOrMediaUrl('https://cdn.example.com/assets/logo.png', 'logoUrl'),
        'https://cdn.example.com/assets/logo.png',
      );
      assert.equal(
        isSafeWebOrMediaUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=='),
        true,
      );
      assert.equal(
        isSafeWebOrMediaUrl('data:application/pdf;base64,JVBERi0xLjQK'),
        true,
      );
      assert.equal(isSafeWebOrMediaUrl('/uploads/kyc-nid.png'), false);
      assert.equal(
        isSafeWebOrMediaUrl('/uploads/kyc-nid.png', { allowRelativeUploads: true }),
        true,
      );
      assert.equal(
        isSafeWebOrMediaUrl('data:image/png;base64,iVBORw0KGgo=', { allowDataImage: false }),
        false,
      );
      assert.equal(
        isSafeWebOrMediaUrl('data:application/pdf;base64,JVBERi0xLjQK', { allowDataPdf: false }),
        false,
      );
    });

    it('blocks private, loopback, metadata IPs and non-HTTPS endpoints in assertSafeExternalEndpointUrl', () => {
      const blocked = [
        'http://portal.packzy.com/api/v1',
        'http://169.254.169.254/latest/meta-data/',
        'https://169.254.169.254/latest/meta-data/',
        'https://127.0.0.1:8080/api',
        'https://10.0.0.5/internal',
        'https://192.168.1.10/api',
        'https://172.16.0.2/api',
        'https://localhost/api',
        'https://[::ffff:169.254.169.254]/meta',
        'https://metadata.google.internal/computeMetadata/v1/',
        'https://user:pass@portal.packzy.com/api/v1',
      ];

      for (const bad of blocked) {
        assert.throws(
          () => assertSafeExternalEndpointUrl(bad, 'baseUrl'),
          BadRequestException,
          `Expected '${bad}' to be blocked`,
        );
      }

      assert.equal(
        assertSafeExternalEndpointUrl('https://portal.packzy.com/api/v1', 'baseUrl'),
        'https://portal.packzy.com/api/v1',
      );
    });

    it('blocks trailing-dot internal/localhost/metadata hostnames and empty-after-strip hosts across all URL/SSRF guards', async () => {
      const trailingDotBypassUrls = [
        'https://localhost./api',
        'https://localhost../api',
        'https://metadata.google.internal./computeMetadata/v1/',
        'https://host.docker.internal./secret',
        'https://internal.service.local./api',
        'https://internal.service.internal./api',
        'https://sub.localhost./api',
        'https://./api',
        'https://../api',
      ];

      assert.equal(isBlockedInternalHostname('localhost.'), true);
      assert.equal(isBlockedInternalHostname('metadata.google.internal.'), true);
      assert.equal(isBlockedInternalHostname('host.docker.internal.'), true);
      assert.equal(isBlockedInternalHostname('internal.service.local.'), true);
      assert.equal(isBlockedInternalHostname('...'), true);
      assert.equal(isBlockedInternalHostname(''), true);

      for (const bad of trailingDotBypassUrls) {
        assert.equal(
          isSafeWebOrMediaUrl(bad),
          false,
          `Expected isSafeWebOrMediaUrl('${bad}') to be false`,
        );
        assert.throws(
          () => assertSafeWebOrMediaUrl(bad, 'logoUrl'),
          BadRequestException,
          `Expected assertSafeWebOrMediaUrl('${bad}') to throw`,
        );
        assert.throws(
          () => assertSafeExternalEndpointUrl(bad, 'baseUrl'),
          BadRequestException,
          `Expected assertSafeExternalEndpointUrl('${bad}') to throw`,
        );
        await assert.rejects(
          () => validateOutboundWebhookUrl(bad, { skipDnsLookup: true }),
          BadRequestException,
          `Expected validateOutboundWebhookUrl('${bad}') to reject`,
        );
      }
    });
  });

  describe('F-006 & F-024: RESELLER login check, Refresh/Logout Rotation, Guard Rejection & STRICT_JWT_SECRETS', () => {
    const accessSecret = 'test_access_secret_key_that_is_at_least_32_chars_long';
    const refreshSecret = 'test_refresh_secret_key_that_is_at_least_32_chars_long';

    function makeConfig(overrides: Record<string, string> = {}) {
      const map: Record<string, string> = {
        NODE_ENV: 'test',
        JWT_ACCESS_SECRET: accessSecret,
        JWT_REFRESH_SECRET: refreshSecret,
        JWT_ACCESS_EXPIRY: '15m',
        JWT_REFRESH_EXPIRY: '7d',
        ...overrides,
      };
      return {
        get: (key: string) => map[key],
      } as any;
    }

    it('rejects PENDING and SUSPENDED RESELLER accounts on login with 403 Forbidden', async () => {
      const passwordHash = await bcrypt.hash('StrongPass123!', 10);
      let merchantStatus = 'PENDING';
      const mockRepo: any = {
        findUserByEmailOrStaffCode: async () => ({
          id: 'usr-reseller-1',
          name: 'Reseller Owner',
          email: 'reseller@example.com',
          passwordHash,
          role: UserRole.RESELLER,
          isActive: true,
          merchantId: 'mrc-res-1',
          merchant: { id: 'mrc-res-1', merchantCode: 'MC-501', status: merchantStatus },
        }),
        touchLastActive: async () => ({}),
      };

      const authService = new AuthService(mockRepo, new JwtService({}), makeConfig());

      await assert.rejects(
        () => authService.login('reseller@example.com', 'StrongPass123!'),
        ForbiddenException,
      );

      merchantStatus = 'SUSPENDED';
      await assert.rejects(
        () => authService.login('reseller@example.com', 'StrongPass123!'),
        ForbiddenException,
      );

      merchantStatus = 'APPROVED';
      const loggedIn = await authService.login('reseller@example.com', 'StrongPass123!');
      assert.ok(loggedIn.accessToken);
      assert.ok(loggedIn.refreshToken);
      assert.equal(loggedIn.user.role, UserRole.RESELLER);
    });

    it('issues 15m access / 7d refresh typed tokens, rotates refresh tokens, and revokes JTIs on logout (offline Redis fallback)', async () => {
      const passwordHash = await bcrypt.hash('StrongPass123!', 10);
      const userRecord: any = {
        id: 'usr-1',
        name: 'Sabbir Ahmed',
        email: 'sabbir@example.com',
        passwordHash,
        role: UserRole.MERCHANT,
        isActive: true,
        merchantId: 'mrc-1',
        merchant: { id: 'mrc-1', merchantCode: 'MC-101', businessName: 'Store', status: 'APPROVED' },
      };
      const mockRepo: any = {
        findUserByEmailOrStaffCode: async () => userRecord,
        findUserById: async (id: string) => (id === userRecord.id ? userRecord : null),
        touchLastActive: async () => ({}),
      };
      const mockPrisma: any = {
        user: {
          findUnique: async () => ({ isActive: true, role: UserRole.MERCHANT }),
        },
        merchant: {
          findUnique: async () => ({ status: 'APPROVED' }),
        },
      };

      const jwt = new JwtService({});
      const cfg = makeConfig();
      const authService = new AuthService(mockRepo, jwt, cfg);
      const jwtAuthGuard = new JwtAuthGuard(jwt, cfg, mockPrisma);
      const jwtOrApiKeyGuard = new JwtOrApiKeyGuard(jwt, cfg, mockPrisma);

      const loginRes = await authService.login('sabbir@example.com', 'StrongPass123!');
      const accessDecoded: any = jwt.decode(loginRes.accessToken);
      const refreshDecoded: any = jwt.decode(loginRes.refreshToken);

      assert.equal(accessDecoded.type, 'access');
      assert.equal(refreshDecoded.type, 'refresh');
      assert.ok(accessDecoded.jti);
      assert.ok(refreshDecoded.jti);
      assert.equal(accessDecoded.exp - accessDecoded.iat, 15 * 60);
      assert.equal(refreshDecoded.exp - refreshDecoded.iat, 7 * 24 * 3600);

      // Refresh token MUST be rejected by JwtAuthGuard and JwtOrApiKeyGuard (even if signed with access secret in a misconfiguration, type=refresh fails)
      const refreshSignedWithAccessSecret = await jwt.signAsync(
        { sub: 'usr-1', role: UserRole.MERCHANT, type: 'refresh', jti: 'jti-ref-misused' },
        { secret: accessSecret, expiresIn: '15m' },
      );
      await assert.rejects(
        () =>
          jwtAuthGuard.canActivate(
            makeExecutionContext({ headers: { authorization: `Bearer ${refreshSignedWithAccessSecret}` } }),
          ),
        UnauthorizedException,
      );
      await assert.rejects(
        () =>
          jwtOrApiKeyGuard.canActivate(
            makeExecutionContext({ headers: { authorization: `Bearer ${refreshSignedWithAccessSecret}` } }),
          ),
        UnauthorizedException,
      );

      // Access token cannot be passed to /auth/refresh
      await assert.rejects(
        () => authService.refreshTokens(loginRes.accessToken),
        UnauthorizedException,
      );

      // Valid access token succeeds on guard
      assert.equal(
        await jwtAuthGuard.canActivate(
          makeExecutionContext({ headers: { authorization: `Bearer ${loginRes.accessToken}` } }),
        ),
        true,
      );

      // Rotate refresh token
      const rotated = await authService.refreshTokens(loginRes.refreshToken);
      assert.notEqual(rotated.refreshToken, loginRes.refreshToken);

      // Replaying old rotated refresh token is rejected
      await assert.rejects(
        () => authService.refreshTokens(loginRes.refreshToken),
        UnauthorizedException,
      );

      // Logout revokes new access and refresh JTIs
      const logoutRes = await authService.logout({
        accessToken: rotated.accessToken,
        refreshToken: rotated.refreshToken,
      });
      assert.equal(logoutRes.success, true);
      assert.equal(logoutRes.revokedCount, 2);

      // Revoked access token is rejected by both guards
      await assert.rejects(
        () =>
          jwtAuthGuard.canActivate(
            makeExecutionContext({ headers: { authorization: `Bearer ${rotated.accessToken}` } }),
          ),
        UnauthorizedException,
      );
      await assert.rejects(
        () =>
          jwtOrApiKeyGuard.canActivate(
            makeExecutionContext({ headers: { authorization: `Bearer ${rotated.accessToken}` } }),
          ),
        UnauthorizedException,
      );

      // Revoked refresh token is rejected by refreshTokens
      await assert.rejects(
        () => authService.refreshTokens(rotated.refreshToken),
        UnauthorizedException,
      );
    });

    it('enforces STRICT_JWT_SECRETS=true in non-production environments', () => {
      const prevStrict = process.env.STRICT_JWT_SECRETS;
      const prevAccess = process.env.JWT_ACCESS_SECRET;
      const prevJwt = process.env.JWT_SECRET;
      const prevRefresh = process.env.JWT_REFRESH_SECRET;
      const prevNodeEnv = process.env.NODE_ENV;

      try {
        process.env.NODE_ENV = 'development';
        process.env.STRICT_JWT_SECRETS = 'true';
        process.env.JWT_ACCESS_SECRET = 'short-weak';
        process.env.JWT_SECRET = '';
        process.env.JWT_REFRESH_SECRET = 'change-me-in-production';

        assert.throws(() => getJwtAccessSecret(), /STRICT_JWT_SECRETS=true/);
        assert.throws(() => getJwtRefreshSecret(), /STRICT_JWT_SECRETS=true/);

        process.env.JWT_ACCESS_SECRET = 'strong_access_secret_value_over_24_chars';
        process.env.JWT_REFRESH_SECRET = 'strong_refresh_secret_value_over_24_chars';
        assert.equal(getJwtAccessSecret(), 'strong_access_secret_value_over_24_chars');
        assert.equal(getJwtRefreshSecret(), 'strong_refresh_secret_value_over_24_chars');
      } finally {
        process.env.STRICT_JWT_SECRETS = prevStrict;
        process.env.JWT_ACCESS_SECRET = prevAccess;
        process.env.JWT_SECRET = prevJwt;
        process.env.JWT_REFRESH_SECRET = prevRefresh;
        process.env.NODE_ENV = prevNodeEnv;
      }
    });

    it('enforces @MinLength(8) on CreateStaffBodyDto and RegisterMerchantDto', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      });

      await assert.rejects(
        () =>
          pipe.transform(
            {
              name: 'Short Pass Staff',
              email: 'staff@fulfillio.online',
              password: '1234567',
            },
            { type: 'body', metatype: CreateStaffBodyDto },
          ),
        BadRequestException,
      );

      await assert.rejects(
        () =>
          pipe.transform(
            {
              businessName: 'My Store',
              email: 'owner@example.com',
              password: '1234567',
            },
            { type: 'body', metatype: RegisterMerchantDto },
          ),
        BadRequestException,
      );

      const validStaff = await pipe.transform(
        {
          name: 'Valid Staff',
          email: 'valid@fulfillio.online',
          password: 'ValidPass123',
        },
        { type: 'body', metatype: CreateStaffBodyDto },
      );
      assert.equal(validStaff.password, 'ValidPass123');
    });

    it('auto-rehashes plaintext workerPin in non-prod and blocks plaintext workerPin in production', async () => {
      let rehashedPin: string | null = null;
      const mockRepo: any = {
        findOperatorByCodeOrEmail: async () => ({
          id: 'op-plain',
          staffCode: 'STF-099',
          name: 'Legacy Operator',
          email: 'legacy@fulfillio.online',
          role: UserRole.WAREHOUSE_OPERATOR,
          isActive: true,
          workerPin: '4321',
        }),
        updateWorkerPinHash: async (_id: string, hash: string) => {
          rehashedPin = hash;
        },
        touchLastActive: async () => ({}),
      };

      const jwt = new JwtService({});
      const nonProdService = new AuthService(mockRepo, jwt, makeConfig({ NODE_ENV: 'development' }));
      const devLogin = await nonProdService.loginWithWorkerPin('STF-099', '4321');
      assert.ok(devLogin.accessToken);
      assert.ok(rehashedPin && /^\$2[aby]\$/.test(rehashedPin));

      const prodService = new AuthService(mockRepo, jwt, makeConfig({ NODE_ENV: 'production' }));
      await assert.rejects(
        () => prodService.loginWithWorkerPin('STF-099', '4321'),
        UnauthorizedException,
      );
    });
  });

  describe('F-023: HttpExceptionFilter Query-String Stripping', () => {
    it('strips query parameters from error response path while keeping timestamp', () => {
      const filter = new HttpExceptionFilter();
      let capturedBody: any = null;
      const host = {
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'GET',
            url: '/api/orders/missing?apiKey=ful_live_secret&token=abc',
          }),
          getResponse: () => ({
            status: () => ({
              json: (body: any) => {
                capturedBody = body;
              },
            }),
          }),
        }),
      } as any;

      filter.catch(new NotFoundException('Order not found'), host);
      assert.equal(capturedBody.path, '/api/orders/missing');
      assert.equal(capturedBody.path.includes('?'), false);
      assert.ok(typeof capturedBody.timestamp === 'string' && capturedBody.timestamp.length > 0);
    });
  });
});
