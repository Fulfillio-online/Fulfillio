import { Job } from 'bullmq';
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
    const low = ip.toLowerCase();
    if (low === '::' || low === '::1' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('ff') || /^fe[89ab]/.test(low)) {
      return true;
    }
    if (low.startsWith('::ffff:')) {
      const v4 = low.slice(7);
      if (net.isIP(v4) === 4) return isPrivateOrReservedIp(v4);
    }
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

  // 2. Validate destination URL against SSRF / DNS rebinding before dispatching
  const safeEndpointUrl = await assertSafeOutboundUrl(merchant.webhookUrl);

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

    const nextDelayMs = Math.pow(2, job.attemptsMade) * 3000;
    const nextRetryAt = new Date(Date.now() + nextDelayMs);

    // Record failure attempt in Database
    try {
      await prisma.webhookDeliveryLog.create({
        data: {
          merchantId,
          event,
          payload: payload as any,
          endpointUrl,
          attempts: job.attemptsMade + 1,
          statusCode: statusCode || 500,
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
