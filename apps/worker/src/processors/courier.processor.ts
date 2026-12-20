import { Job, Queue, UnrecoverableError } from 'bullmq';
import { getPrismaClient } from '../db/prisma.client';
import { workerConfig } from '../config/worker.config';
import { decryptJson } from '../crypto/credential-cipher';
import { assertSafeOutboundEndpointUrl } from '../utils/url-safety';
import {
  buildCourierTrackingLink,
  buildFulfillioTrackingUrl,
  CourierProvider,
} from '@fulfillio/contracts';

export interface CourierJobData {
  orderId: string;
  provider: CourierProvider | string;
}

interface CourierBookingResult {
  consignmentId: string;
  trackingCode: string;
  trackingLink: string | null;
  isSimulated: boolean;
}

export interface CourierJobResult {
  success: boolean;
  duplicate?: boolean;
  orderId: string;
  provider: string;
  consignmentId: string;
  trackingCode: string;
  trackingLink?: string | null;
  fulfillioTrackingUrl?: string | null;
  isSimulated: boolean;
  bookedAt?: string;
}

let webhookQueue: Queue | null = null;
function getWebhookQueue(): Queue {
  if (!webhookQueue) {
    webhookQueue = new Queue('jobs.webhooks', {
      connection: {
        ...workerConfig.redis,
        maxRetriesPerRequest: null,
      },
    });
  }
  return webhookQueue;
}

function getWebPublicBaseUrl(): string {
  return (
    process.env.WEB_PUBLIC_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    'https://fulfillio.online'
  ).replace(/\/+$/, '');
}

interface ResolvedCourierConfig {
  source: 'database' | 'env';
  baseUrl: string;
  credentials: Record<string, string>;
}

const NON_BOOKABLE_STATUSES = new Set([
  'CANCELLED',
  'RETURNED',
  'DELIVERED',
  'PARTIAL_DELIVERED',
  'ON_HOLD_STOCK',
  'ON_HOLD_FRAUD',
]);

async function assertSafeCourierBaseUrl(rawUrl: string): Promise<string> {
  const isProd = process.env.NODE_ENV === 'production';
  const allowInsecureHttp = process.env.ALLOW_INSECURE_COURIER_HTTP === 'true';

  try {
    const validated = await assertSafeOutboundEndpointUrl(rawUrl, {
      label: 'courier baseUrl',
      allowHttp: allowInsecureHttp,
      allowHttpLocalhostInDev: !isProd,
    });
    return validated.replace(/\/+$/, '');
  } catch (err: any) {
    throw new UnrecoverableError(
      err?.message || `Blocked unsafe courier baseUrl configured: '${rawUrl}'.`,
    );
  }
}

function stripControlChars(value: unknown): string {
  return String(value ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ');
}

/**
 * Strip ASCII control characters and Steadfast-disallowed characters ({, }, ;, <, >, $),
 * collapse whitespace, and enforce maximum field length.
 */
function sanitizeCourierText(value: unknown, maxLen: number): string {
  if (value === null || value === undefined) return '';
  return stripControlChars(value)
    .replace(/[{};<>$]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Steadfast invoice: letters, digits, hyphens, underscores only, max 100 chars.
 */
function sanitizeInvoice(rawInvoice: unknown): string {
  const cleaned = stripControlChars(rawInvoice)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 100);
  if (!cleaned) {
    throw new UnrecoverableError('Order invoice/ID is required for courier booking.');
  }
  return cleaned;
}

/**
 * Normalize Bangladeshi phone numbers to strict 11-digit format starting with 01 (01XXXXXXXXX).
 */
function normalizeBdPhone(rawPhone: unknown): string {
  const digits = stripControlChars(rawPhone).replace(/\D/g, '');
  let normalized = digits;
  if (normalized.startsWith('8801') && normalized.length === 13) {
    normalized = normalized.slice(2);
  } else if (normalized.startsWith('008801') && normalized.length === 15) {
    normalized = normalized.slice(4);
  }
  if (!/^01\d{9}$/.test(normalized)) {
    throw new UnrecoverableError(
      `Invalid Bangladeshi recipient phone number. Courier requires 11 digits starting with 01 (01XXXXXXXXX).`,
    );
  }
  return normalized;
}

async function resolveCourierConfig(
  prisma: ReturnType<typeof getPrismaClient>,
  provider: CourierProvider,
): Promise<ResolvedCourierConfig> {
  const integration = await prisma.courierIntegration.findUnique({
    where: { provider: provider as any },
  });

  if (integration) {
    if (integration.status === 'DISCONNECTED') {
      throw new UnrecoverableError(
        `${integration.displayName || provider} is currently DISCONNECTED. Configure & enable it in Admin > Couriers first.`,
      );
    }
    if (integration.status === 'SANDBOX' || integration.isSandbox) {
      throw new UnrecoverableError(
        `${integration.displayName || provider} is in SANDBOX mode; background worker only dispatches CONNECTED integrations.`,
      );
    }

    const credentials = decryptJson<Record<string, string>>(integration.encryptedCredentials);
    const defaultBaseUrl =
      provider === CourierProvider.STEADFAST
        ? workerConfig.couriers.steadfast.baseUrl
        : provider === CourierProvider.PATHAO
          ? workerConfig.couriers.pathao.baseUrl
          : workerConfig.couriers.redx.baseUrl;

    return {
      source: 'database',
      baseUrl: await assertSafeCourierBaseUrl(integration.baseUrl || defaultBaseUrl),
      credentials,
    };
  }

  // Fallback to env only when DB CourierIntegration row is unset
  switch (provider) {
    case CourierProvider.STEADFAST:
      return {
        source: 'env',
        baseUrl: await assertSafeCourierBaseUrl(workerConfig.couriers.steadfast.baseUrl),
        credentials: {
          apiKey: workerConfig.couriers.steadfast.apiKey,
          secretKey: workerConfig.couriers.steadfast.secretKey,
        },
      };
    case CourierProvider.PATHAO:
      return {
        source: 'env',
        baseUrl: await assertSafeCourierBaseUrl(workerConfig.couriers.pathao.baseUrl),
        credentials: {
          clientId: workerConfig.couriers.pathao.clientId,
          clientSecret: workerConfig.couriers.pathao.clientSecret,
          username: workerConfig.couriers.pathao.username,
          password: workerConfig.couriers.pathao.password,
        },
      };
    case CourierProvider.REDX:
      return {
        source: 'env',
        baseUrl: await assertSafeCourierBaseUrl(workerConfig.couriers.redx.baseUrl),
        credentials: {
          apiToken: workerConfig.couriers.redx.token,
        },
      };
    default:
      throw new UnrecoverableError(`Unsupported courier provider '${provider}'.`);
  }
}

/**
 * Call Steadfast Courier API (portal.packzy.com)
 * Never fabricates fake fallback consignments on live API failure — throws so BullMQ retries cleanly.
 */
async function bookSteadfastParcel(
  order: any,
  config: ResolvedCourierConfig,
): Promise<CourierBookingResult> {
  const apiKey = (config.credentials?.apiKey || '').trim();
  const secretKey = (config.credentials?.secretKey || '').trim();

  if (!apiKey || !secretKey || apiKey.startsWith('test_')) {
    throw new UnrecoverableError(
      config.source === 'database'
        ? 'Steadfast DB credentials are missing or invalid. Configure Api-Key and Secret-Key in Admin > Couriers.'
        : 'Steadfast API credentials are not configured in DB or worker environment.',
    );
  }

  const invoice = sanitizeInvoice(order.externalOrderId || order.id);
  const recipientName = sanitizeCourierText(order.customerName, 100);
  const recipientPhone = normalizeBdPhone(order.customerPhone);
  const recipientAddress = sanitizeCourierText(order.customerAddress, 490);
  const codAmount = Math.max(0, Math.min(1_000_000, Math.round(Number(order.codAmount) || 0)));

  if (!recipientName) {
    throw new UnrecoverableError('Recipient name is required for Steadfast booking.');
  }
  if (!recipientAddress) {
    throw new UnrecoverableError('Recipient address is required for Steadfast booking.');
  }

  // Strict separation: ONLY courierNote (or legacy notes) goes to courier portal — NEVER personalNote.
  const rawNote =
    (typeof order.courierNote === 'string' && order.courierNote.trim()) ||
    (typeof order.notes === 'string' && order.notes.trim()) ||
    `Fulfillio Order ${invoice}`;
  const note = sanitizeCourierText(rawNote, 480) || `Fulfillio Order ${invoice}`;

  const safeBaseUrl = await assertSafeCourierBaseUrl(config.baseUrl);
  const response = await fetch(`${safeBaseUrl}/create_order`, {
    method: 'POST',
    redirect: 'error',
    headers: {
      'Api-Key': apiKey,
      'Secret-Key': secretKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      invoice,
      recipient_name: recipientName,
      recipient_phone: recipientPhone,
      recipient_address: recipientAddress,
      cod_amount: codAmount,
      note,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text.slice(0, 500) };
  }

  if (response.ok && data?.consignment) {
    const trackingCode = String(data.consignment.tracking_code);
    const explicitLink = data.consignment.tracking_link
      ? String(data.consignment.tracking_link)
      : null;
    return {
      consignmentId: String(data.consignment.consignment_id),
      trackingCode,
      trackingLink: buildCourierTrackingLink(
        CourierProvider.STEADFAST,
        trackingCode,
        explicitLink,
      ),
      isSimulated: false,
    };
  }

  if (response.status === 401 || response.status === 403) {
    throw new UnrecoverableError(
      `Steadfast authentication rejected (HTTP ${response.status}). Check credentials in Admin > Couriers.`,
    );
  }

  throw new Error(`Steadfast API error (HTTP ${response.status}): ${JSON.stringify(data)}`);
}

/**
 * Main Courier Job Handler
 */
export async function processCourierJob(job: Job<CourierJobData>): Promise<CourierJobResult> {
  const { orderId, provider } = job.data;
  console.log(`[Worker - Courier] Booking consignment with provider '${provider}' for Order ID: ${orderId}`);

  const prisma = getPrismaClient();

  // 1. Fetch Order & validate booking eligibility
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: true,
      merchant: {
        select: {
          id: true,
          merchantCode: true,
          businessName: true,
        },
      },
    },
  });

  if (!order) {
    throw new UnrecoverableError(`Order ${orderId} not found.`);
  }
  if (NON_BOOKABLE_STATUSES.has(String(order.status))) {
    throw new UnrecoverableError(`Order ${orderId} is in non-bookable status '${order.status}'.`);
  }
  if (order.consignmentId && order.trackingCode) {
    console.log(`[Worker - Courier] Order ${order.id} is already booked (${order.trackingCode}). Skipping.`);
    const trackingLink = buildCourierTrackingLink(
      order.courierProvider || provider,
      order.trackingCode,
      order.courierTrackingLink,
    );
    const fulfillioTrackingUrl = buildFulfillioTrackingUrl(
      order.trackingCode,
      getWebPublicBaseUrl(),
    );
    return {
      success: true,
      duplicate: true,
      orderId: order.id,
      provider: String(order.courierProvider || provider || ''),
      consignmentId: order.consignmentId,
      trackingCode: order.trackingCode,
      trackingLink,
      fulfillioTrackingUrl,
      isSimulated: false,
    };
  }

  // 2. Select Courier Provider (strict — never silently route unknown/other providers to Steadfast)
  const normalizedProvider = String(provider || order.courierProvider || '').trim().toUpperCase();
  if (!Object.values(CourierProvider).includes(normalizedProvider as CourierProvider)) {
    throw new UnrecoverableError(`Unsupported courier provider '${provider}'.`);
  }

  const courierEnum = normalizedProvider as CourierProvider;
  const resolvedConfig = await resolveCourierConfig(prisma, courierEnum);

  let bookingResult: CourierBookingResult;
  switch (courierEnum) {
    case CourierProvider.STEADFAST:
      bookingResult = await bookSteadfastParcel(order, resolvedConfig);
      break;
    case CourierProvider.PATHAO: {
      const missing = ['clientId', 'clientSecret', 'username', 'password'].filter(
        (field) => !(resolvedConfig.credentials?.[field] || '').trim(),
      );
      if (missing.length > 0) {
        throw new UnrecoverableError(
          `Pathao credentials missing (${missing.join(', ')}). Configure them in Admin > Couriers.`,
        );
      }
      throw new UnrecoverableError(
        'Pathao live API worker booking is not enabled yet (requires store/city/zone/area metadata). Use ShippingService /api/shipping/book.',
      );
    }
    case CourierProvider.REDX: {
      if (!(resolvedConfig.credentials?.apiToken || '').trim()) {
        throw new UnrecoverableError('RedX API token is missing. Configure it in Admin > Couriers.');
      }
      throw new UnrecoverableError(
        'RedX live API worker booking is not enabled yet (requires delivery area metadata). Use ShippingService /api/shipping/book.',
      );
    }
    default:
      throw new UnrecoverableError(
        `Async worker booking for '${normalizedProvider}' is not configured yet. Use ShippingService /api/shipping/book.`,
      );
  }

  // 3. Update Order with Consignment & Tracking in DB
  const updatedOrder = await prisma.order.update({
    where: { id: order.id },
    data: {
      courierProvider: normalizedProvider as any,
      consignmentId: bookingResult.consignmentId,
      trackingCode: bookingResult.trackingCode,
      courierTrackingLink: bookingResult.trackingLink ?? null,
      courierDeliveryStatus: 'in_review',
      courierSyncedAt: new Date(),
    },
  });

  const trackingLink = bookingResult.trackingLink ?? null;
  const fulfillioTrackingUrl = buildFulfillioTrackingUrl(
    bookingResult.trackingCode,
    getWebPublicBaseUrl(),
  );
  const bookedAt = new Date().toISOString();

  try {
    await getWebhookQueue().add(
      'dispatch-webhook',
      {
        merchantId: order.merchantId,
        event: 'order.courier_booked',
        payload: {
          orderId: updatedOrder.id,
          externalOrderId: order.externalOrderId || null,
          status: updatedOrder.status,
          courierProvider: normalizedProvider,
          courierDeliveryStatus: 'in_review',
          consignmentId: bookingResult.consignmentId,
          trackingCode: bookingResult.trackingCode,
          trackingLink,
          courierTrackingLink: trackingLink,
          fulfillioTrackingUrl,
          codAmount: Number(order.codAmount ?? order.totalAmount ?? 0),
          isSimulated: false,
          bookedAt,
        },
        timestamp: Date.now(),
      },
      {
        attempts: 5,
        backoff: { type: 'exponential', delay: 3000 },
        removeOnComplete: 100,
        removeOnFail: 1000,
      },
    );
  } catch (err: any) {
    console.warn(
      `[Worker - Courier] Failed to enqueue order.courier_booked webhook for Order ${order.id}: ${err?.message || err}`,
    );
  }

  console.log(
    `[Worker - Courier] Order ${order.id} booked with ${normalizedProvider}. Consignment: ${bookingResult.consignmentId}, Tracking: ${bookingResult.trackingCode}`,
  );

  return {
    success: true,
    orderId: updatedOrder.id,
    provider: normalizedProvider,
    consignmentId: bookingResult.consignmentId,
    trackingCode: bookingResult.trackingCode,
    trackingLink,
    fulfillioTrackingUrl,
    isSimulated: bookingResult.isSimulated,
    bookedAt,
  };
}
