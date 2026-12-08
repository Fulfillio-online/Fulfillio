import { BadRequestException } from '@nestjs/common';
import * as net from 'net';
import { isBlockedInternalHostname, isPrivateOrReservedIp } from './webhook-url.util';

export interface UrlSafetyOptions {
  allowDataImage?: boolean;
  allowDataPdf?: boolean;
  allowRelativeUploads?: boolean;
  allowHttpInDev?: boolean;
}

export interface ExternalEndpointSafetyOptions {
  allowHttpLocalhostInDev?: boolean;
}

const SAFE_DATA_IMAGE_REGEX =
  /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/]+=*$/i;
const SAFE_DATA_PDF_REGEX =
  /^data:application\/pdf;base64,[A-Za-z0-9+/]+=*$/i;
const CONTROL_CHAR_REGEX = /[\u0000-\u001f\u007f]/;
const PLAIN_TEXT_CONTROL_CHARS_NO_NEWLINE = /[\u0000-\u001f\u007f]/g;
const PLAIN_TEXT_CONTROL_CHARS_KEEP_NEWLINE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/**
 * Strips NUL bytes and unsafe ASCII control characters from plain-text inputs.
 */
export function sanitizePlainText(
  raw: unknown,
  options?: { preserveNewlines?: boolean },
): string {
  if (raw === null || raw === undefined) return '';
  const pattern = options?.preserveNewlines
    ? PLAIN_TEXT_CONTROL_CHARS_KEEP_NEWLINE
    : PLAIN_TEXT_CONTROL_CHARS_NO_NEWLINE;
  return String(raw).replace(pattern, '').trim();
}

function isSafeRelativeUploadPath(raw: string): boolean {
  if (!raw.startsWith('/uploads/')) return false;
  if (raw.startsWith('//') || raw.includes('\\')) return false;

  const pathOnly = raw.split(/[?#]/)[0];
  const segments = pathOnly.split('/').filter(Boolean);
  if (segments.length < 2 || segments[0] !== 'uploads') return false;

  for (const seg of segments) {
    let decoded = seg;
    try {
      decoded = decodeURIComponent(seg);
    } catch {
      return false;
    }
    if (decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\')) {
      return false;
    }
  }
  return true;
}

/**
 * Validates web links, media URLs, and uploaded document URLs against XSS / unsafe schemes.
 * - Allows https:// URLs (excluding embedded credentials & link-local metadata/internal hosts).
 * - Allows http:// URLs ONLY in non-production when allowHttpInDev !== false (excluding unsafe/private hosts).
 * - Optionally allows safe /uploads/... relative paths when opts.allowRelativeUploads is true.
 * - Allows strict base64 raster images (png/jpeg/webp/gif) when allowDataImage !== false,
 *   and base64 PDFs (application/pdf) when allowDataPdf !== false.
 * - Rejects javascript:, vbscript:, data:text/html, data:image/svg+xml, file:, blob:, etc.
 */
export function isSafeWebOrMediaUrl(raw: string, opts?: UrlSafetyOptions): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed)) return false;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:text/html') ||
    lower.startsWith('data:image/svg+xml')
  ) {
    return false;
  }

  if (trimmed.startsWith('/')) {
    return opts?.allowRelativeUploads === true && isSafeRelativeUploadPath(trimmed);
  }

  if (lower.startsWith('data:')) {
    const allowDataImage = opts?.allowDataImage !== false;
    const allowDataPdf = opts?.allowDataPdf !== false;
    if (allowDataImage && SAFE_DATA_IMAGE_REGEX.test(trimmed)) {
      return true;
    }
    if (allowDataPdf && SAFE_DATA_PDF_REGEX.test(trimmed)) {
      return true;
    }
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.username || parsed.password) {
    return false;
  }

  const isProd = process.env.NODE_ENV === 'production';
  const allowHttpInDev = !isProd && opts?.allowHttpInDev !== false;

  if (parsed.protocol === 'https:') {
    // Allowed below after host check
  } else if (parsed.protocol === 'http:' && allowHttpInDev) {
    // Allowed below after host check
  } else {
    return false;
  }

  const hostname = parsed.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');
  if (!hostname) return false;

  // Always block cloud metadata & internal/private hosts on media/web URLs
  if (isBlockedInternalHostname(hostname)) {
    return false;
  }
  if (net.isIP(hostname) !== 0 && isPrivateOrReservedIp(hostname)) {
    return false;
  }

  return true;
}

export function assertSafeWebOrMediaUrl(
  raw: string,
  fieldName = 'url',
  opts?: UrlSafetyOptions,
): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed || !isSafeWebOrMediaUrl(trimmed, opts)) {
    throw new BadRequestException(
      `${fieldName} must be a safe HTTPS URL${opts?.allowRelativeUploads ? ', /uploads/ path,' : ''} or allowed raster/PDF base64 data URL.`,
    );
  }
  return trimmed;
}

/**
 * Synchronous SSRF guard for external service base URLs (e.g. Courier integration baseUrl)
 * reusing webhook-url.util.ts hostname and private/loopback/link-local IP checks.
 */
export function assertSafeExternalEndpointUrl(
  raw: string,
  fieldName = 'url',
  opts?: ExternalEndpointSafetyOptions,
): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed)) {
    throw new BadRequestException(`${fieldName} is required and must be a valid URL.`);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException(`Invalid ${fieldName} format. Must be a valid HTTPS URL.`);
  }

  if (parsed.username || parsed.password) {
    throw new BadRequestException(`${fieldName} must not contain embedded credentials.`);
  }

  const hostname = parsed.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');
  if (!hostname) {
    throw new BadRequestException(`Invalid ${fieldName} format. Must be a valid HTTPS URL.`);
  }
  const isProd = process.env.NODE_ENV === 'production';
  const isLocalhostHost =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';

  if (
    !isProd &&
    opts?.allowHttpLocalhostInDev === true &&
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    isLocalhostHost
  ) {
    return parsed.toString();
  }

  if (parsed.protocol !== 'https:') {
    throw new BadRequestException(`${fieldName} must use the HTTPS protocol (https://).`);
  }

  if (isBlockedInternalHostname(hostname)) {
    throw new BadRequestException(
      `${fieldName} cannot point to localhost or internal network hosts.`,
    );
  }

  if (net.isIP(hostname) !== 0 && isPrivateOrReservedIp(hostname)) {
    throw new BadRequestException(
      `${fieldName} cannot target private, loopback, or link-local IP addresses.`,
    );
  }

  return parsed.toString();
}
