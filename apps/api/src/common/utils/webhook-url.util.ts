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

function isPrivateOrReservedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::' || normalized === '::1') return true;
  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.slice(7);
    if (net.isIP(v4) === 4) {
      return isPrivateOrReservedIpv4(v4);
    }
  }
  // Unique Local Addresses fc00::/7 (fc.. / fd..)
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  // Link-local fe80::/10 (fe80..febf)
  if (/^fe[89ab]/.test(normalized)) return true;
  // Multicast ff00::/8
  if (normalized.startsWith('ff')) return true;
  return false;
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

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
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
