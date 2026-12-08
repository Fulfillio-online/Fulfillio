const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;
const SAFE_DATA_IMAGE_REGEX = /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_DATA_PDF_REGEX = /^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/i;

function isSafeRelativePath(trimmed: string, allowedPrefixes: string[]): boolean {
  if (!allowedPrefixes.some((prefix) => trimmed.startsWith(prefix))) {
    return false;
  }
  if (trimmed.startsWith('//') || trimmed.includes('..') || trimmed.includes('\\')) {
    return false;
  }
  return true;
}

function isSafeHttpUrl(trimmed: string): boolean {
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Sanitize URLs rendered inside `<a href>` / download links.
 * Permits only https:, http:, safe /uploads/... relative paths,
 * and strict base64 raster-image or PDF data URLs.
 * Returns null for javascript:, vbscript:, data:text/html, data:image/svg+xml, etc.
 */
export function sanitizeSafeHref(url?: string | null): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed)) return null;

  if (isSafeRelativePath(trimmed, ['/uploads/'])) {
    return trimmed;
  }
  if (SAFE_DATA_IMAGE_REGEX.test(trimmed) || SAFE_DATA_PDF_REGEX.test(trimmed)) {
    return trimmed;
  }
  if (isSafeHttpUrl(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Sanitize URLs rendered inside `<img src>` media elements.
 * Permits only https:, http:, safe /uploads/... or /images/... relative paths,
 * and strict base64 raster-image (png/jpeg/webp/gif) data URLs.
 * Rejects SVG, HTML, PDF, javascript:, vbscript:, etc.
 */
export function sanitizeSafeMediaSrc(url?: string | null): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed)) return null;

  if (isSafeRelativePath(trimmed, ['/uploads/', '/images/'])) {
    return trimmed;
  }
  if (SAFE_DATA_IMAGE_REGEX.test(trimmed)) {
    return trimmed;
  }
  if (isSafeHttpUrl(trimmed)) {
    return trimmed;
  }
  return null;
}
