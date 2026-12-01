import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

const DEV_FALLBACK_ACCESS_SECRET = 'fulfillio_dev_only_access_secret_do_not_use_in_prod';
const DEV_FALLBACK_REFRESH_SECRET = 'fulfillio_dev_only_refresh_secret_do_not_use_in_prod';

const KNOWN_WEAK_SECRETS = new Set([
  'change-me-in-production',
  'fulfillio_super_secret_access_key_change_in_production',
  'fulfillio_super_secret_refresh_key_change_in_production',
  DEV_FALLBACK_ACCESS_SECRET,
  DEV_FALLBACK_REFRESH_SECRET,
]);

let ephemeralProdAccessSecret: string | null = null;
let ephemeralProdRefreshSecret: string | null = null;
let warnedAccess = false;
let warnedRefresh = false;

/**
 * Resolves the JWT access token signing secret.
 * Never falls back to a publicly known hardcoded string in production:
 * if JWT_ACCESS_SECRET is missing in production, generates a 384-bit CSPRNG secret per process
 * (or fails closed when STRICT_JWT_SECRETS=true).
 */
export function getJwtAccessSecret(configService?: ConfigService): string {
  const configured = (
    configService?.get<string>('JWT_ACCESS_SECRET') ||
    process.env.JWT_ACCESS_SECRET ||
    configService?.get<string>('JWT_SECRET') ||
    process.env.JWT_SECRET ||
    ''
  ).trim();

  const isProd = (configService?.get<string>('NODE_ENV') || process.env.NODE_ENV) === 'production';
  const strict = process.env.STRICT_JWT_SECRETS === 'true';

  if (configured && (!isProd || (!KNOWN_WEAK_SECRETS.has(configured) && configured.length >= 24))) {
    return configured;
  }

  if (isProd) {
    if (strict) {
      throw new Error(
        '[Security] JWT_ACCESS_SECRET must be configured with a strong secret (>= 24 chars) in production.',
      );
    }
    if (configured) {
      if (!warnedAccess) {
        warnedAccess = true;
        console.error(
          '[Security CRITICAL] JWT_ACCESS_SECRET is using a weak/placeholder value in production! Rotate it immediately to a strong random 32+ char secret.',
        );
      }
      return configured;
    }
    if (!ephemeralProdAccessSecret) {
      ephemeralProdAccessSecret = crypto.randomBytes(48).toString('hex');
      console.error(
        '[Security CRITICAL] JWT_ACCESS_SECRET is unset in production! Generated an ephemeral random secret for this process (sessions will reset on restart). Set JWT_ACCESS_SECRET in your deployment environment.',
      );
    }
    return ephemeralProdAccessSecret;
  }

  if (!warnedAccess) {
    warnedAccess = true;
    console.warn(
      '[Security] JWT_ACCESS_SECRET is not set; using development-only fallback secret. Configure JWT_ACCESS_SECRET before deploying.',
    );
  }
  return configured || DEV_FALLBACK_ACCESS_SECRET;
}

/**
 * Resolves the JWT refresh token signing secret.
 */
export function getJwtRefreshSecret(configService?: ConfigService): string {
  const configured = (
    configService?.get<string>('JWT_REFRESH_SECRET') ||
    process.env.JWT_REFRESH_SECRET ||
    ''
  ).trim();

  const isProd = (configService?.get<string>('NODE_ENV') || process.env.NODE_ENV) === 'production';
  const strict = process.env.STRICT_JWT_SECRETS === 'true';

  if (configured && (!isProd || (!KNOWN_WEAK_SECRETS.has(configured) && configured.length >= 24))) {
    return configured;
  }

  if (isProd) {
    if (strict) {
      throw new Error(
        '[Security] JWT_REFRESH_SECRET must be configured with a strong secret (>= 24 chars) in production.',
      );
    }
    if (configured) {
      if (!warnedRefresh) {
        warnedRefresh = true;
        console.error(
          '[Security CRITICAL] JWT_REFRESH_SECRET is using a weak/placeholder value in production! Rotate it immediately to a strong random 32+ char secret.',
        );
      }
      return configured;
    }
    if (!ephemeralProdRefreshSecret) {
      ephemeralProdRefreshSecret = crypto.randomBytes(48).toString('hex');
      console.error(
        '[Security CRITICAL] JWT_REFRESH_SECRET is unset in production! Generated an ephemeral random secret for this process. Set JWT_REFRESH_SECRET in your deployment environment.',
      );
    }
    return ephemeralProdRefreshSecret;
  }

  if (!warnedRefresh) {
    warnedRefresh = true;
    console.warn(
      '[Security] JWT_REFRESH_SECRET is not set; using development-only fallback secret. Configure JWT_REFRESH_SECRET before deploying.',
    );
  }
  return configured || DEV_FALLBACK_REFRESH_SECRET;
}
