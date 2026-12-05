import { Job, UnrecoverableError } from 'bullmq';
import { getPrismaClient } from '../db/prisma.client';
import { workerConfig } from '../config/worker.config';
import { CourierProvider } from '@fulfillio/contracts';

export interface CourierJobData {
  orderId: string;
  provider: CourierProvider | string;
}

interface CourierBookingResult {
  consignmentId: string;
  trackingCode: string;
  isSimulated: boolean;
}

export interface CourierJobResult {
  success: boolean;
  duplicate?: boolean;
  orderId: string;
  provider: string;
  consignmentId: string;
  trackingCode: string;
  isSimulated: boolean;
  bookedAt?: string;
}

const NON_BOOKABLE_STATUSES = new Set([
  'CANCELLED',
  'RETURNED',
  'DELIVERED',
  'PARTIAL_DELIVERED',
  'ON_HOLD_STOCK',
  'ON_HOLD_FRAUD',
]);

/**
 * Call Steadfast Courier API (portal.packzy.com)
 * Never fabricates fake fallback consignments on live API failure — throws so BullMQ retries cleanly.
 */
async function bookSteadfastParcel(order: any): Promise<CourierBookingResult> {
  const { baseUrl, apiKey, secretKey } = workerConfig.couriers.steadfast;

  if (!apiKey || !secretKey || apiKey.startsWith('test_')) {
    throw new UnrecoverableError(
      'Steadfast API credentials are not configured in worker environment. Book via ShippingService (DB-encrypted credentials) or set STEADFAST_API_KEY and STEADFAST_SECRET_KEY.',
    );
  }

  const response = await fetch(`${baseUrl}/create_order`, {
    method: 'POST',
    headers: {
      'Api-Key': apiKey,
      'Secret-Key': secretKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      invoice: order.externalOrderId || order.id,
      recipient_name: order.customerName,
      recipient_phone: order.customerPhone,
      recipient_address: order.customerAddress,
      cod_amount: Number(order.codAmount),
      // Strict separation: ONLY courierNote (or legacy notes) goes to courier portal — NEVER personalNote.
      note:
        (typeof order.courierNote === 'string' && order.courierNote.trim()) ||
        (typeof order.notes === 'string' && order.notes.trim()) ||
        `Fulfillio Order ${order.externalOrderId || order.id}`,
    }),
    signal: AbortSignal.timeout(10000),
  });

  const data: any = await response.json();
  if (response.ok && data?.consignment) {
    return {
      consignmentId: String(data.consignment.consignment_id),
      trackingCode: String(data.consignment.tracking_code),
      isSimulated: false,
    };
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
      merchant: true,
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
    return {
      success: true,
      duplicate: true,
      orderId: order.id,
      provider: String(order.courierProvider || provider || ''),
      consignmentId: order.consignmentId,
      trackingCode: order.trackingCode,
      isSimulated: false,
    };
  }

  // 2. Select Courier Provider (strict — never silently route unknown/other providers to Steadfast)
  const normalizedProvider = String(provider || order.courierProvider || '').trim().toUpperCase();
  if (!Object.values(CourierProvider).includes(normalizedProvider as CourierProvider)) {
    throw new UnrecoverableError(`Unsupported courier provider '${provider}'.`);
  }

  let bookingResult: CourierBookingResult;
  switch (normalizedProvider) {
    case CourierProvider.STEADFAST:
      bookingResult = await bookSteadfastParcel(order);
      break;
    case CourierProvider.PATHAO:
    case CourierProvider.REDX:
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
      courierDeliveryStatus: 'in_review',
      courierSyncedAt: new Date(),
    },
  });

  console.log(
    `[Worker - Courier] Order ${order.id} booked with ${normalizedProvider}. Consignment: ${bookingResult.consignmentId}, Tracking: ${bookingResult.trackingCode}`,
  );

  return {
    success: true,
    orderId: updatedOrder.id,
    provider: normalizedProvider,
    consignmentId: bookingResult.consignmentId,
    trackingCode: bookingResult.trackingCode,
    isSimulated: bookingResult.isSimulated,
    bookedAt: new Date().toISOString(),
  };
}
