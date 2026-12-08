import * as dns from 'dns/promises';
import * as net from 'net';

const BLOCKED_INTERNAL_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  'host.docker.internal',
  'gateway.docker.internal',
]);

const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;
const SAFE_RASTER_DATA_IMAGE_REGEX =
  /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/]+=*$/i;

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // Link-local / Cloud metadata 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark range
  return false;
}

function parseIpv6ToGroups(ip: string): number[] | null {
  let clean = ip.toLowerCase();
  const zoneIdx = clean.indexOf('%');
  if (zoneIdx !== -1) clean = clean.slice(0, zoneIdx);

  const lastColon = clean.lastIndexOf(':');
  if (lastColon !== -1 && clean.slice(lastColon + 1).includes('.')) {
    const v4Part = clean.slice(lastColon + 1);
    if (net.isIP(v4Part) !== 4) return null;
    const octets = v4Part.split('.').map(Number);
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    clean = `${clean.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = clean.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) return null;
  if (halves.length === 2 && missing < 0) return null;

  const fullParts = [...left, ...Array(Math.max(0, missing)).fill('0'), ...right];
  if (fullParts.length !== 8) return null;

  const groups: number[] = [];
  for (const part of fullParts) {
    if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
    groups.push(parseInt(part, 16));
  }
  return groups;
}

function groupsToIpv4(hi: number, lo: number): string {
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const groups = parseIpv6ToGroups(ip);
  if (!groups) return true;
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;

  // :: and ::1
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0 && g6 === 0 && (g7 === 0 || g7 === 1)) {
    return true;
  }
  // IPv4-mapped ::ffff:0:0/96 & IPv4-compatible ::0:0/96
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && (g5 === 0xffff || g5 === 0)) {
    return isPrivateOrReservedIpv4(groupsToIpv4(g6, g7));
  }
  // NAT64 64:ff9b::/96
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    return isPrivateOrReservedIpv4(groupsToIpv4(g6, g7));
  }
  // 6to4 2002::/16
  if (g0 === 0x2002) {
    return isPrivateOrReservedIpv4(groupsToIpv4(g1, g2));
  }
  // ULA fc00::/7
  if ((g0 & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10 & site-local fec0::/10
  if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) return true;
  // Multicast ff00::/8
  if ((g0 & 0xff00) === 0xff00) return true;
  // Documentation 2001:db8::/32
  if (g0 === 0x2001 && g1 === 0x0db8) return true;
  return false;
}

export function isBlockedInternalHostname(hostname: string): boolean {
  const clean = String(hostname || '')
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');
  return (
    !clean ||
    BLOCKED_INTERNAL_HOSTS.has(clean) ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    clean.endsWith('.localhost')
  );
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateOrReservedIpv4(ip);
  if (version === 6) return isPrivateOrReservedIpv6(ip);
  return true;
}

export interface OutboundEndpointSafetyOptions {
  label?: string;
  allowHttp?: boolean;
  allowHttpLocalhostInDev?: boolean;
  skipDnsLookup?: boolean;
}

/**
 * Full runtime SSRF validator with RFC1918, loopback, link-local, ULA, metadata,
 * trailing-dot internal host, and DNS A/AAAA resolution checks.
 */
export async function assertSafeOutboundEndpointUrl(
  rawUrl: string,
  options?: OutboundEndpointSafetyOptions,
): Promise<string> {
  const label = options?.label || 'endpoint URL';
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed)) {
    throw new Error(`Invalid ${label}: empty or contains control characters.`);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid ${label} format: '${trimmed}'.`);
  }

  if (parsed.username || parsed.password) {
    throw new Error(`Blocked ${label} containing embedded credentials.`);
  }

  const hostname = parsed.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');
  if (!hostname) {
    throw new Error(`Invalid ${label} hostname.`);
  }

  const isProd = process.env.NODE_ENV === 'production';
  const isLocalhostHost =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';

  if (
    !isProd &&
    options?.allowHttpLocalhostInDev === true &&
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    isLocalhostHost
  ) {
    return parsed.toString();
  }

  if (parsed.protocol === 'https:') {
    // Allowed
  } else if (parsed.protocol === 'http:' && options?.allowHttp === true) {
    // Allowed only when explicitly permitted, still subject to IP/DNS/internal host checks below
  } else {
    throw new Error(`Blocked insecure ${label} protocol '${parsed.protocol}': HTTPS is required.`);
  }

  if (isBlockedInternalHostname(hostname)) {
    throw new Error(`Blocked internal ${label} hostname: '${hostname}'.`);
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error(`Blocked private/reserved ${label} IP address: '${hostname}'.`);
    }
    return parsed.toString();
  }

  if (!options?.skipDnsLookup) {
    let records: Array<{ address: string }>;
    try {
      records = await dns.lookup(hostname, { all: true });
    } catch {
      throw new Error(`Failed DNS resolution for ${label} host: '${hostname}'.`);
    }

    if (!records || records.length === 0) {
      throw new Error(`No DNS records found for ${label} host: '${hostname}'.`);
    }

    for (const record of records) {
      if (isPrivateOrReservedIp(record.address)) {
        throw new Error(
          `Blocked ${label} host '${hostname}' resolving to private/reserved IP '${record.address}'.`,
        );
      }
    }
  }

  return parsed.toString();
}

/**
 * Synchronous sanitizer for invoice HTML media/logo URLs before rendering in Puppeteer/HTML.
 * Permits ONLY safe raster base64 images (png/jpeg/webp/gif) or public HTTPS URLs.
 */
export function sanitizeInvoiceMediaUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed)) return '';

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:text/html') ||
    lower.startsWith('data:image/svg+xml')
  ) {
    return '';
  }

  if (lower.startsWith('data:')) {
    return SAFE_RASTER_DATA_IMAGE_REGEX.test(trimmed) ? trimmed : '';
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return '';
  }

  const hostname = parsed.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');
  if (isBlockedInternalHostname(hostname)) {
    return '';
  }
  if (net.isIP(hostname) !== 0 && isPrivateOrReservedIp(hostname)) {
    return '';
  }

  return parsed.toString();
}
