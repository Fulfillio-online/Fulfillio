import * as crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const VERSION_PREFIX = 'v1:';

const DEV_FALLBACK_KEY = 'fulfillio-default-dev-courier-key-change-in-production';

/**
 * Derive the 32-byte AES-256 key using the exact same scheme as
 * apps/api/src/modules/shipping/crypto/credential-cipher.ts:
 * SHA-256(COURIER_ENCRYPTION_KEY || JWT_ACCESS_SECRET || JWT_SECRET).
 */
function getEncryptionKey(): Buffer {
  const configured = (
    process.env.COURIER_ENCRYPTION_KEY ||
    process.env.JWT_ACCESS_SECRET ||
    process.env.JWT_SECRET ||
    ''
  ).trim();

  if (
    process.env.NODE_ENV === 'production' &&
    (!configured ||
      configured === DEV_FALLBACK_KEY ||
      configured === 'change-me-in-production' ||
      configured.length < 24)
  ) {
    throw new Error(
      'FATAL: COURIER_ENCRYPTION_KEY (or strong JWT_ACCESS_SECRET/JWT_SECRET >= 24 chars) must be configured in production.',
    );
  }

  const rawSecret = configured || DEV_FALLBACK_KEY;
  return crypto.createHash('sha256').update(rawSecret).digest();
}

export function decryptJson<T = Record<string, any>>(ciphertext?: string | null): T {
  if (!ciphertext) return {} as T;

  if (!ciphertext.startsWith(VERSION_PREFIX)) {
    try {
      return JSON.parse(ciphertext) as T;
    } catch {
      return {} as T;
    }
  }

  // Let missing/weak production key errors surface instead of silently returning {}.
  const key = getEncryptionKey();

  try {
    const parts = ciphertext.slice(VERSION_PREFIX.length).split(':');
    if (parts.length !== 3) return {} as T;

    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(tagB64, 'base64');
    const encrypted = Buffer.from(dataB64, 'base64');

    if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
      return {} as T;
    }

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  } catch {
    return {} as T;
  }
}

export function decryptString(ciphertext?: string | null): string | null {
  if (!ciphertext) return null;
  const obj = decryptJson<{ v?: string }>(ciphertext);
  return typeof obj?.v === 'string' && obj.v.length > 0 ? obj.v : null;
}
