import { fetchApi } from './client';
import type {
  CourierBookingResultDto,
  CourierBulkBookingResponseDto,
  CourierConnectionStatus,
  CourierIntegrationSummaryDto,
  CourierProvider,
  CourierStatusSyncResponseDto,
  CourierTestConnectionResponse,
} from '@fulfillio/contracts';

export interface UpsertCourierIntegrationPayload {
  displayName?: string;
  status?: CourierConnectionStatus | 'CONNECTED' | 'SANDBOX' | 'DISCONNECTED';
  isSandbox?: boolean;
  baseUrl?: string;
  storeId?: string | null;
  webhookSecret?: string | null;
  credentials?: Record<string, string>;
  codChargePercent?: number;
  insideDhakaRate?: number;
  outsideDhakaRate?: number;
  autoBookingEnabled?: boolean;
  allowPipelineOverride?: boolean;
}

export interface HandedOverConsignmentItem {
  id: string;
  externalOrderId: string | null;
  merchantCode: string;
  merchantName: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  city: string;
  courierProvider: CourierProvider | string;
  consignmentId: string | null;
  trackingCode: string | null;
  trackingLink: string | null;
  fulfillioTrackingUrl?: string | null;
  status: string;
  courierDeliveryStatus: string;
  codAmount: number;
  totalAmount: number;
  deliveryCharge: number;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  returnedAt: string | null;
  courierSyncedAt: string | null;
  updatedAt: string;
  timeline: Array<{
    status?: string;
    provider?: string;
    rawStatus?: string;
    mappedOrderStatus?: string;
    actor?: string;
    message?: string;
    timestamp?: string;
  }>;
  orderReturn: {
    id: string;
    status: string;
    returnCourier: string | null;
    returnTrackingCode: string | null;
  } | null;
  items: Array<{
    id: string;
    sku: string;
    productTitle: string;
    quantity: number;
    unitPrice: number;
  }>;
}

export interface CourierPoolSummaryItem {
  provider: CourierProvider | string;
  totalConsignments: number;
  deliveredCount: number;
  inTransitCount: number;
  returnedCount: number;
  totalCodCollected: number;
  totalDeliveryFee: number;
  totalCodFee: number;
  netPayableToMerchant: number;
}

export interface HandedOverConsignmentsResponse {
  consignments: HandedOverConsignmentItem[];
  summaries: CourierPoolSummaryItem[];
}

export interface SimulateCourierStatusResponse {
  success: boolean;
  orderId: string;
  externalOrderId: string | null;
  provider: string;
  consignmentId: string | null;
  trackingCode: string | null;
  previousStatus: string;
  status: string;
  courierDeliveryStatus: string;
  orderStatusUpdated: boolean;
  webhookEvent: string;
  orderReturnStatus: string | null;
  simulatedWebhookPayload: Record<string, any>;
  updatedAt: string;
}

export interface PublicTrackingTimelineItem {
  status?: string;
  message?: string;
  timestamp?: string;
}

export interface PublicTrackingResponse {
  trackingCode: string | null;
  trackingLink: string | null;
  fulfillioTrackingUrl?: string | null;
  status: string;
  courierDeliveryStatus: string | null;
  courier: CourierProvider | string | null;
  merchant: string;
  customerCity: string | null;
  updatedAt: string;
  timeline?: PublicTrackingTimelineItem[];
}

export const shippingApi = {
  /**
   * List all platform courier integrations (Steadfast, Pathao, RedX)
   */
  listIntegrations: (): Promise<CourierIntegrationSummaryDto[]> => {
    return fetchApi<CourierIntegrationSummaryDto[]>('/shipping/integrations');
  },

  /**
   * Save courier credentials (encrypted in DB) and configuration
   */
  saveIntegration: (
    provider: CourierProvider | string,
    payload: UpsertCourierIntegrationPayload,
  ): Promise<CourierIntegrationSummaryDto> => {
    return fetchApi<CourierIntegrationSummaryDto>(
      `/shipping/integrations/${encodeURIComponent(provider)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
  },

  /**
   * Run live API handshake + balance check against courier
   */
  testConnection: (provider: CourierProvider | string): Promise<CourierTestConnectionResponse> => {
    return fetchApi<CourierTestConnectionResponse>(
      `/shipping/integrations/${encodeURIComponent(provider)}/test`,
      { method: 'POST' },
    );
  },

  /**
   * Fetch live withdrawable balance from courier (e.g. Steadfast /get_balance)
   */
  getBalance: (provider: CourierProvider | string): Promise<{
    provider: CourierProvider;
    balance: number;
    currency: string;
    checkedAt: string;
  }> => {
    return fetchApi(`/shipping/integrations/${encodeURIComponent(provider)}/balance`);
  },

  /**
   * Synchronous single consignment booking
   */
  bookConsignment: (payload: {
    orderId: string;
    provider: CourierProvider | string;
    note?: string;
    deliveryType?: 0 | 1;
    exchange?: boolean;
    alternativePhone?: string;
    recipientEmail?: string;
    forceRebook?: boolean;
  }): Promise<CourierBookingResultDto> => {
    return fetchApi<CourierBookingResultDto>('/shipping/book', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /**
   * Synchronous bulk consignment booking (Steadfast bulk-order/extended)
   */
  bookBulkConsignments: (payload: {
    orderIds: string[];
    provider: CourierProvider | string;
  }): Promise<CourierBulkBookingResponseDto> => {
    return fetchApi<CourierBulkBookingResponseDto>('/shipping/book/bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /**
   * List real handed-over consignments for Courier Status Management & Sandbox Simulator
   */
  listConsignments: (params?: {
    provider?: string;
    status?: string;
    search?: string;
    limit?: number;
  }): Promise<HandedOverConsignmentsResponse> => {
    return fetchApi<HandedOverConsignmentsResponse>('/shipping/consignments', {
      params,
    });
  },

  /**
   * Simulate or update courier delivery status on a handed-over order (triggers full webhook lifecycle)
   */
  simulateOrderCourierStatus: (
    orderId: string,
    payload: { courierStatus: string; note?: string },
  ): Promise<SimulateCourierStatusResponse> => {
    return fetchApi<SimulateCourierStatusResponse>(
      `/shipping/orders/${encodeURIComponent(orderId)}/simulate-status`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  /**
   * Sync live delivery / return status for a booked order
   */
  syncOrderStatus: (orderId: string): Promise<CourierStatusSyncResponseDto> => {
    return fetchApi<CourierStatusSyncResponseDto>(
      `/shipping/orders/${encodeURIComponent(orderId)}/sync-status`,
      { method: 'POST' },
    );
  },

  /**
   * Get full courier tracking history steps for an order
   */
  getOrderTrackingHistory: (orderId: string): Promise<{
    orderId: string;
    provider: CourierProvider | null;
    trackingCode?: string | null;
    consignmentId?: string | null;
    trackingLink?: string | null;
    courierTrackingLink?: string | null;
    fulfillioTrackingUrl?: string | null;
    status?: string;
    courierDeliveryStatus?: string | null;
    steps: Array<{ timestamp: string; text: string; trackingType?: number | string }>;
  }> => {
    return fetchApi(`/shipping/orders/${encodeURIComponent(orderId)}/tracking-history`);
  },

  /**
   * Submit a return request to the courier (e.g. Steadfast /create_return_request)
   */
  createReturnRequest: (orderId: string, reason?: string) => {
    return fetchApi(`/shipping/orders/${encodeURIComponent(orderId)}/return-request`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  /**
   * List recent inbound courier webhook logs
   */
  getWebhookLogs: (provider?: string, limit = 25) => {
    return fetchApi('/shipping/webhooks/logs', {
      params: { provider, limit },
    });
  },

  /**
   * Public tracking by tracking code or consignment ID
   */
  trackShipment: (code: string): Promise<PublicTrackingResponse> => {
    return fetchApi<PublicTrackingResponse>(`/shipping/tracking/${encodeURIComponent(code)}`);
  },
};
