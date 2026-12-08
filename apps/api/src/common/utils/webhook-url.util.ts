import { BadRequestException } from '@nestjs/common';
import * as dns from 'dns/promises';
import * as net from 'net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  'host.docker.internal',
  'gateway.docker.internal',
]);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark range
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function parseIpv6ToGroups(ip: string): number[] | null {
  let clean = ip.toLowerCase();
  const zoneIdx = clean.indexOf('%');
  if (zoneIdx !== -1) clean = clean.slice(0, zoneIdx);

  // Convert trailing dotted-quad IPv4 (e.g. ::ffff:127.0.0.1) into two 16-bit hex groups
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
  if (!groups) return true; // Fail closed on unparseable IPv6

  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;

  // :: (unspecified) and ::1 (loopback)
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0 && g6 === 0 && (g7 === 0 || g7 === 1)) {
    return true;
  }
  // IPv4-mapped ::ffff:0:0/96 (covers both ::ffff:127.0.0.1 and WHATWG hex ::ffff:7f00:1)
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
    return isPrivateOrReservedIpv4(groupsToIpv4(g6, g7));
  }
  // IPv4-compatible ::0:0/96 (deprecated)
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    return isPrivateOrReservedIpv4(groupsToIpv4(g6, g7));
  }
  // NAT64 well-known prefix 64:ff9b::/96
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    return isPrivateOrReservedIpv4(groupsToIpv4(g6, g7));
  }
  // 6to4 2002::/16 (embeds IPv4 in g1:g2)
  if (g0 === 0x2002) {
    return isPrivateOrReservedIpv4(groupsToIpv4(g1, g2));
  }
  // Unique Local Addresses fc00::/7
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
    BLOCKED_HOSTNAMES.has(clean) ||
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

/**
 * Validates an outbound merchant webhook URL against SSRF attacks.
 * - Requires valid HTTPS URL without embedded credentials.
 * - Blocks localhost, internal domains, cloud metadata hosts, and private/loopback IPs.
 * - Resolves DNS (when not skipped in unit tests) to block DNS-to-private-IP bypasses.
 */
export async function validateOutboundWebhookUrl(
  rawUrl: string,
  options?: { skipDnsLookup?: boolean },
): Promise<string> {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new BadRequestException('webhookUrl is required.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException('Invalid webhookUrl format. Must be a valid HTTPS URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new BadRequestException('webhookUrl must use the HTTPS protocol (https://).');
  }

  if (parsed.username || parsed.password) {
    throw new BadRequestException('webhookUrl must not contain embedded credentials.');
  }

  const hostname = parsed.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');
  if (isBlockedInternalHostname(hostname)) {
    throw new BadRequestException('webhookUrl cannot point to localhost or internal network hosts.');
  }

  const ipVersion = net.isIP(hostname);
  if (ipVersion !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new BadRequestException('webhookUrl cannot target private, loopback, or link-local IP addresses.');
    }
    return parsed.toString();
  }

  if (!options?.skipDnsLookup) {
    let addresses: Array<{ address: string }>;
    try {
      addresses = await dns.lookup(hostname, { all: true });
    } catch {
      throw new BadRequestException(`Unable to resolve webhookUrl hostname '${hostname}'.`);
    }

    if (!addresses || addresses.length === 0) {
      throw new BadRequestException(`No DNS records found for webhookUrl hostname '${hostname}'.`);
    }

    for (const record of addresses) {
      if (isPrivateOrReservedIp(record.address)) {
        throw new BadRequestException(
          'webhookUrl resolves to a private, loopback, or link-local IP address and is not permitted.',
        );
      }
    }
  }

  return parsed.toString();
}
