import { ConfigService } from '@nestjs/config';

const DEV_FALLBACK_ACCESS_SECRET = 'fulfillio_dev_only_access_secret_do_not_use_in_prod';
const DEV_FALLBACK_REFRESH_SECRET = 'fulfillio_dev_only_refresh_secret_do_not_use_in_prod';

const KNOWN_WEAK_SECRETS = new Set([
  'change-me-in-production',
  'fulfillio_super_secret_access_key_change_in_production',
  'fulfillio_super_secret_refresh_key_change_in_production',
  DEV_FALLBACK_ACCESS_SECRET,
  DEV_FALLBACK_REFRESH_SECRET,
]);

let warnedAccess = false;
let warnedRefresh = false;

function isStrictSecretMode(configService?: ConfigService): boolean {
  const isProd =
    (configService?.get<string>('NODE_ENV') || process.env.NODE_ENV) === 'production';
  const strictEnv =
    (configService?.get<string>('STRICT_JWT_SECRETS') || process.env.STRICT_JWT_SECRETS) ===
    'true';
  return isProd || strictEnv;
}

/**
 * Resolves the JWT access token signing secret.
 * Never falls back to a hardcoded string in production or when STRICT_JWT_SECRETS=true.
 */
export function getJwtAccessSecret(configService?: ConfigService): string {
  const configured = (
    configService?.get<string>('JWT_ACCESS_SECRET') ||
    process.env.JWT_ACCESS_SECRET ||
    configService?.get<string>('JWT_SECRET') ||
    process.env.JWT_SECRET ||
    ''
  ).trim();

  const strict = isStrictSecretMode(configService);

  if (configured && (!strict || (!KNOWN_WEAK_SECRETS.has(configured) && configured.length >= 24))) {
    return configured;
  }

  if (strict) {
    throw new Error(
      '[Security] JWT_ACCESS_SECRET must be configured with a strong non-placeholder secret (>= 24 chars) in production or when STRICT_JWT_SECRETS=true.',
    );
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
 * Never falls back to a hardcoded string in production or when STRICT_JWT_SECRETS=true.
 */
export function getJwtRefreshSecret(configService?: ConfigService): string {
  const configured = (
    configService?.get<string>('JWT_REFRESH_SECRET') ||
    process.env.JWT_REFRESH_SECRET ||
    ''
  ).trim();

  const strict = isStrictSecretMode(configService);

  if (configured && (!strict || (!KNOWN_WEAK_SECRETS.has(configured) && configured.length >= 24))) {
    return configured;
  }

  if (strict) {
    throw new Error(
      '[Security] JWT_REFRESH_SECRET must be configured with a strong non-placeholder secret (>= 24 chars) in production or when STRICT_JWT_SECRETS=true.',
    );
  }

  if (!warnedRefresh) {
    warnedRefresh = true;
    console.warn(
      '[Security] JWT_REFRESH_SECRET is not set; using development-only fallback secret. Configure JWT_REFRESH_SECRET before deploying.',
    );
  }
  return configured || DEV_FALLBACK_REFRESH_SECRET;
}
