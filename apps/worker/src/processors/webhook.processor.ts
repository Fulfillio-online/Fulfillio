import { Job, UnrecoverableError } from 'bullmq';
import * as crypto from 'crypto';
import * as dns from 'dns/promises';
import * as net from 'net';
import { getPrismaClient } from '../db/prisma.client';

const BLOCKED_WEBHOOK_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  'host.docker.internal',
  'gateway.docker.internal',
]);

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

function isPrivateOrReservedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    return false;
  }
  if (version === 6) {
    const groups = parseIpv6ToGroups(ip);
    if (!groups) return true;
    const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;
    if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0 && g6 === 0 && (g7 === 0 || g7 === 1)) {
      return true;
    }
    if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && (g5 === 0xffff || g5 === 0)) {
      return isPrivateOrReservedIp(groupsToIpv4(g6, g7));
    }
    if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
      return isPrivateOrReservedIp(groupsToIpv4(g6, g7));
    }
    if (g0 === 0x2002) {
      return isPrivateOrReservedIp(groupsToIpv4(g1, g2));
    }
    if ((g0 & 0xfe00) === 0xfc00) return true;
    if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) return true;
    if ((g0 & 0xff00) === 0xff00) return true;
    if (g0 === 0x2001 && g1 === 0x0db8) return true;
    return false;
  }
  return true;
}

async function assertSafeOutboundUrl(rawUrl: string): Promise<string> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('Blocked insecure webhook URL: HTTPS protocol is required.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Blocked webhook URL containing embedded credentials.');
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    BLOCKED_WEBHOOK_HOSTS.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    throw new Error(`Blocked internal webhook hostname: ${hostname}`);
  }
  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error(`Blocked private/reserved webhook IP: ${hostname}`);
    }
    return parsed.toString();
  }
  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error(`Failed DNS resolution for webhook host: ${hostname}`);
  }
  for (const r of records) {
    if (isPrivateOrReservedIp(r.address)) {
      throw new Error(`Blocked webhook host resolving to private IP: ${r.address}`);
    }
  }
  return parsed.toString();
}

export interface WebhookJobData {
  merchantId: string;
  event: string;
  payload: Record<string, any>;
  timestamp: number;
}

export async function processWebhookJob(job: Job<WebhookJobData>) {
  const { merchantId, event, payload, timestamp } = job.data;
  const prisma = getPrismaClient();

  console.log(
    `[Worker - Webhook] Dispatching event '${event}' for merchant ${merchantId} (Attempt: ${job.attemptsMade + 1}/${job.opts.attempts || 5})`,
  );

  // 1. Fetch Merchant
  const merchant = await prisma.merchant.findUnique({
    where: { id: merchantId },
  });

  if (!merchant || !merchant.webhookUrl) {
    console.log(`[Worker - Webhook] Merchant ${merchantId} has no webhook URL configured. Skipping.`);
    return { skipped: true, reason: 'No webhook URL configured' };
  }

  if (!merchant.webhookSecret) {
    console.warn(`[Worker - Webhook] Merchant ${merchantId} has no webhookSecret configured. Skipping insecure delivery.`);
    return { skipped: true, reason: 'Missing webhook signing secret' };
  }

  // 2. Validate destination URL against SSRF before dispatching (log and halt retries if blocked)
  let safeEndpointUrl: string;
  try {
    safeEndpointUrl = await assertSafeOutboundUrl(merchant.webhookUrl);
  } catch (urlErr: any) {
    const reason = urlErr?.message || 'Blocked unsafe webhook URL';
    await prisma.webhookDeliveryLog
      .create({
        data: {
          merchantId,
          event,
          payload: payload as any,
          endpointUrl: merchant.webhookUrl,
          attempts: job.attemptsMade + 1,
          statusCode: null,
          responseBody: null,
          isSuccess: false,
          failedReason: reason,
          nextRetryAt: null,
        },
      })
      .catch(() => {});
    throw new UnrecoverableError(reason);
  }

  // 3. Prepare payload & HMAC signature
  const dispatchTimestamp = timestamp || Date.now();
  const bodyString = JSON.stringify({
    event,
    payload,
    timestamp: dispatchTimestamp,
  });

  const signature = crypto
    .createHmac('sha256', merchant.webhookSecret)
    .update(bodyString)
    .digest('hex');

  // 4. Dispatch HTTP POST (redirects disabled to prevent SSRF redirect bypass)
  let statusCode = 0;
  let responseText = '';
  const endpointUrl = safeEndpointUrl;

  try {
    const response = await fetch(endpointUrl, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        'X-Fulfillio-Event': event,
        'X-Fulfillio-Signature': signature,
        'X-Fulfillio-Timestamp': String(dispatchTimestamp),
        'User-Agent': 'Fulfillio-Webhook-Worker/1.0',
      },
      body: bodyString,
      signal: AbortSignal.timeout(10000),
    });

    statusCode = response.status;
    responseText = (await response.text()).slice(0, 1000);

    if (!response.ok) {
      throw new Error(`Endpoint returned HTTP status ${statusCode}: ${responseText}`);
    }

    // 4. Log Success in WebhookDeliveryLog
    await prisma.webhookDeliveryLog.create({
      data: {
        merchantId,
        event,
        payload: payload as any,
        endpointUrl,
        attempts: job.attemptsMade + 1,
        statusCode,
        responseBody: responseText,
        isSuccess: true,
      },
    });

    console.log(`[Worker - Webhook] Successfully delivered '${event}' to ${endpointUrl}`);
    return {
      success: true,
      deliveredAt: new Date().toISOString(),
      statusCode,
    };
  } catch (err: any) {
    console.error(`[Worker - Webhook] Failed delivery to ${endpointUrl} on attempt ${job.attemptsMade + 1}: ${err.message}`);

    const maxAttempts = job.opts.attempts || 5;
    const hasMoreAttempts = job.attemptsMade + 1 < maxAttempts;
    const nextDelayMs = Math.pow(2, job.attemptsMade) * 3000;
    const nextRetryAt = hasMoreAttempts ? new Date(Date.now() + nextDelayMs) : null;

    // Record failure attempt in Database
    try {
      await prisma.webhookDeliveryLog.create({
        data: {
          merchantId,
          event,
          payload: payload as any,
          endpointUrl,
          attempts: job.attemptsMade + 1,
          statusCode: statusCode || null,
          responseBody: responseText || null,
          isSuccess: false,
          failedReason: err.message,
          nextRetryAt,
        },
      });
    } catch (dbErr: any) {
      console.error(`[Worker - Webhook] Could not write failure log to DB: ${dbErr.message}`);
    }

    // Re-throw so BullMQ initiates backoff retry
    throw err;
  }
}
