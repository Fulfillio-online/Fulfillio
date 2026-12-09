import { Job, UnrecoverableError } from 'bullmq';
import * as crypto from 'crypto';
import { getPrismaClient } from '../db/prisma.client';
import { assertSafeOutboundEndpointUrl } from '../utils/url-safety';
import { decryptString } from '../crypto/credential-cipher';

async function assertSafeOutboundUrl(rawUrl: string): Promise<string> {
  return assertSafeOutboundEndpointUrl(rawUrl, {
    label: 'webhook URL',
    allowHttp: false,
    allowHttpLocalhostInDev: false,
  });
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

  // 1. Fetch Merchant (explicit select — never pull apiKeyHash/kycData/payoutAccount)
  const merchant = await prisma.merchant.findUnique({
    where: { id: merchantId },
    select: {
      id: true,
      webhookUrl: true,
      webhookSecret: true,
    },
  });

  if (!merchant || !merchant.webhookUrl) {
    console.log(`[Worker - Webhook] Merchant ${merchantId} has no webhook URL configured. Skipping.`);
    return { skipped: true, reason: 'No webhook URL configured' };
  }

  const signingSecret = merchant.webhookSecret?.startsWith('v1:')
    ? decryptString(merchant.webhookSecret)
    : merchant.webhookSecret;

  if (!signingSecret) {
    console.warn(`[Worker - Webhook] Merchant ${merchantId} has missing or undecryptable webhookSecret. Skipping insecure delivery.`);
    return { skipped: true, reason: 'Missing or undecryptable webhook signing secret' };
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
    .createHmac('sha256', signingSecret)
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
