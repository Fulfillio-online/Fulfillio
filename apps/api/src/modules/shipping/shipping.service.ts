import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ShippingRepository } from './shipping.repository';
import { BillingService } from '../billing/billing.service';
import { InventoryService } from '../inventory/inventory.service';
import { RedisService } from '../../redis/redis.service';
import { QueueService } from '../queue/queue.service';
import {
  buildCourierTrackingLink,
  buildFulfillioTrackingUrl,
  CourierBookingResultDto,
  CourierBulkBookingItemDto,
  CourierBulkBookingResponseDto,
  CourierConnectionStatus,
  CourierIntegrationSummaryDto,
  CourierProvider,
  CourierStatusSyncResponseDto,
  CourierTestConnectionResponse,
  OrderReturnStatus,
  OrderStatus,
} from '@fulfillio/contracts';
import { CourierAdapterRegistry } from './adapters/courier-adapter.registry';
import { CourierBookOrderInput, CourierRuntimeConfig } from './adapters/courier-adapter.interface';
import { assertSafeExternalEndpointUrl } from '../../common/utils/url-safety.util';
import {
  decryptJson,
  decryptString,
  encryptJson,
  encryptString,
  maskCredentialsMap,
  maskSecret,
} from './crypto/credential-cipher';

const NON_BOOKABLE_ORDER_STATUSES = new Set<OrderStatus>([
  OrderStatus.CANCELLED,
  OrderStatus.RETURNED,
  OrderStatus.DELIVERED,
  OrderStatus.PARTIAL_DELIVERED,
  OrderStatus.ON_HOLD_STOCK,
  OrderStatus.ON_HOLD_FRAUD,
]);

const WEBHOOK_DISALLOWED_SOURCE_FOR_DELIVERY = new Set<OrderStatus>([
  OrderStatus.PENDING,
  OrderStatus.CANCELLED,
  OrderStatus.RETURNED,
  OrderStatus.ON_HOLD_STOCK,
  OrderStatus.ON_HOLD_FRAUD,
]);

@Injectable()
export class ShippingService {
  private readonly inFlightBookings = new Set<string>();

  constructor(
    private readonly repository: ShippingRepository,
    private readonly adapterRegistry: CourierAdapterRegistry,
    private readonly billingService: BillingService,
    @Optional() private readonly inventoryService?: InventoryService,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly queueService?: QueueService,
  ) {}

  private normalizeProvider(provider: string | CourierProvider): CourierProvider {
    const upper = String(provider || '').trim().toUpperCase();
    if (!Object.values(CourierProvider).includes(upper as CourierProvider)) {
      throw new BadRequestException(`Unsupported courier provider: "${provider}"`);
    }
    return upper as CourierProvider;
  }

  private getWebhookPublicUrl(provider: CourierProvider): string {
    const apiPublicBase = (
      process.env.API_PUBLIC_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      'https://api.fulfillio.online/api'
    ).replace(/\/+$/, '');
    return `${apiPublicBase}/shipping/webhooks/${provider.toLowerCase()}`;
  }

  private getWebPublicBaseUrl(): string {
    return (
      process.env.WEB_PUBLIC_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      'https://fulfillio.online'
    ).replace(/\/+$/, '');
  }

  private resolveOrderTrackingUrls(order: {
    courierProvider?: any;
    trackingCode?: string | null;
    courierTrackingLink?: string | null;
  }) {
    return {
      trackingLink: buildCourierTrackingLink(
        order.courierProvider,
        order.trackingCode,
        order.courierTrackingLink,
      ),
      fulfillioTrackingUrl: buildFulfillioTrackingUrl(
        order.trackingCode,
        this.getWebPublicBaseUrl(),
      ),
    };
  }

  private resolveOrderStatusWebhookEvent(status: OrderStatus): string {
    if (status === OrderStatus.DELIVERED) return 'order.delivered';
    if (status === OrderStatus.PARTIAL_DELIVERED) return 'order.partial_delivered';
    if (status === OrderStatus.RETURNED) return 'order.returned';
    return 'order.dispatched';
  }

  private buildRuntimeConfig(
    row: any,
    options?: { validateOutboundBaseUrl?: boolean },
  ): CourierRuntimeConfig {
    const provider = row.provider as CourierProvider;
    const decryptedCreds = decryptJson<Record<string, string>>(row.encryptedCredentials);
    const decryptedWebhookSecret = decryptString(row.webhookSecret);
    const rawBaseUrl = typeof row.baseUrl === 'string' ? row.baseUrl.trim() : '';
    const safeBaseUrl =
      options?.validateOutboundBaseUrl && rawBaseUrl
        ? assertSafeExternalEndpointUrl(rawBaseUrl, 'baseUrl').replace(/\/+$/, '')
        : rawBaseUrl;

    // Optional env fallback only if DB has no credentials saved yet
    const credentials: Record<string, string> = { ...decryptedCreds };
    if (provider === CourierProvider.STEADFAST) {
      if (!credentials.apiKey && process.env.STEADFAST_API_KEY) {
        credentials.apiKey = process.env.STEADFAST_API_KEY;
      }
      if (!credentials.secretKey && process.env.STEADFAST_SECRET_KEY) {
        credentials.secretKey = process.env.STEADFAST_SECRET_KEY;
      }
    }

    return {
      provider,
      baseUrl: safeBaseUrl,
      isSandbox: Boolean(row.isSandbox || row.status === CourierConnectionStatus.SANDBOX),
      storeId: row.storeId || null,
      webhookSecret: decryptedWebhookSecret,
      credentials,
    };
  }

  private toSummaryDto(row: any, activeConsignments = 0): CourierIntegrationSummaryDto {
    const provider = row.provider as CourierProvider;
    const creds = decryptJson<Record<string, string>>(row.encryptedCredentials);
    const webhookSecret = decryptString(row.webhookSecret);

    return {
      id: row.id,
      provider,
      displayName: row.displayName,
      status: row.status as CourierConnectionStatus,
      isSandbox: Boolean(row.isSandbox),
      baseUrl: row.baseUrl,
      storeId: row.storeId || null,
      webhookUrl: this.getWebhookPublicUrl(provider),
      hasWebhookSecret: Boolean(webhookSecret),
      webhookSecretMasked: webhookSecret ? maskSecret(webhookSecret) : null,
      hasCredentials: Object.values(creds).some((v) => typeof v === 'string' && v.trim().length > 0),
      credentialsMasked: maskCredentialsMap(creds),
      codChargePercent: Number(row.codChargePercent ?? 1),
      insideDhakaRate: Number(row.insideDhakaRate ?? 60),
      outsideDhakaRate: Number(row.outsideDhakaRate ?? 120),
      autoBookingEnabled: Boolean(row.autoBookingEnabled),
      allowPipelineOverride: Boolean(row.allowPipelineOverride),
      activeConsignments,
      lastHealthStatus: row.lastHealthStatus || null,
      lastLatencyMs: row.lastLatencyMs ?? null,
      lastBalance: row.lastBalance != null ? Number(row.lastBalance) : null,
      lastCheckedAt: row.lastCheckedAt ? new Date(row.lastCheckedAt).toISOString() : null,
      lastError: row.lastError || null,
      updatedAt: new Date(row.updatedAt).toISOString(),
    };
  }

  // =========================================================================
  // ADMIN COURIER INTEGRATION CONFIGURATION (DB-BACKED, ENCRYPTED)
  // =========================================================================

  async listIntegrations(): Promise<CourierIntegrationSummaryDto[]> {
    const [rows, counts] = await Promise.all([
      this.repository.findAllIntegrations(),
      this.repository.countActiveConsignmentsByProvider(),
    ]);
    return rows.map((row) => this.toSummaryDto(row, counts[row.provider] || 0));
  }

  async upsertIntegration(
    rawProvider: string,
    body: {
      displayName?: string;
      status?: CourierConnectionStatus;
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
    },
  ): Promise<CourierIntegrationSummaryDto> {
    const provider = this.normalizeProvider(rawProvider);
    const existing = await this.repository.findIntegrationByProvider(provider);
    const existingCreds = decryptJson<Record<string, string>>(existing?.encryptedCredentials);

    // Merge credentials: keep existing secret values if caller sends empty or masked bullets
    const mergedCreds: Record<string, string> = { ...existingCreds };
    if (body.credentials && typeof body.credentials === 'object') {
      for (const [k, rawVal] of Object.entries(body.credentials)) {
        if (typeof rawVal !== 'string') continue;
        const val = rawVal.trim();
        if (!val || val.includes('••')) continue;
        mergedCreds[k] = val;
      }
    }

    const updateData: Record<string, any> = {
      encryptedCredentials: encryptJson(mergedCreds),
    };

    if (body.displayName !== undefined) updateData.displayName = body.displayName.trim();
    if (body.baseUrl !== undefined && body.baseUrl.trim()) {
      updateData.baseUrl = assertSafeExternalEndpointUrl(body.baseUrl, 'baseUrl').replace(/\/+$/, '');
    }
    if (body.status !== undefined) {
      updateData.status = body.status;
      updateData.isSandbox = body.status === CourierConnectionStatus.SANDBOX;
    } else if (body.isSandbox !== undefined) {
      updateData.isSandbox = Boolean(body.isSandbox);
    }
    if (
      provider === CourierProvider.STEADFAST &&
      (body.status === CourierConnectionStatus.SANDBOX || updateData.isSandbox === true)
    ) {
      updateData.lastError = null;
      updateData.lastHealthStatus = 'OK';
    }
    if (body.storeId !== undefined) updateData.storeId = body.storeId?.trim() || null;
    if (body.codChargePercent !== undefined) updateData.codChargePercent = Number(body.codChargePercent) || 0;
    if (body.insideDhakaRate !== undefined) updateData.insideDhakaRate = Number(body.insideDhakaRate) || 0;
    if (body.outsideDhakaRate !== undefined) updateData.outsideDhakaRate = Number(body.outsideDhakaRate) || 0;
    if (body.autoBookingEnabled !== undefined) updateData.autoBookingEnabled = Boolean(body.autoBookingEnabled);
    if (body.allowPipelineOverride !== undefined) {
      updateData.allowPipelineOverride = Boolean(body.allowPipelineOverride);
    }

    if (body.webhookSecret !== undefined) {
      const trimmed = (body.webhookSecret || '').trim();
      // Leave existing encrypted secret untouched when blank or masked placeholder is submitted
      if (trimmed && !trimmed.includes('••')) {
        updateData.webhookSecret = encryptString(trimmed);
      }
    }

    const saved = await this.repository.upsertIntegration(provider, updateData);
    const counts = await this.repository.countActiveConsignmentsByProvider();
    return this.toSummaryDto(saved, counts[provider] || 0);
  }

  async testConnection(rawProvider: string): Promise<CourierTestConnectionResponse> {
    const provider = this.normalizeProvider(rawProvider);
    const row = await this.repository.findIntegrationByProvider(provider);
    if (!row) {
      throw new NotFoundException(`Courier integration ${provider} not found.`);
    }

    const adapter = this.adapterRegistry.getAdapter(provider);
    const runtimeConfig = this.buildRuntimeConfig(row, { validateOutboundBaseUrl: true });
    const checkedAt = new Date();

    const result = await adapter.testConnection(runtimeConfig);

    await this.repository.updateIntegrationHealth(provider, {
      lastHealthStatus: result.success ? 'OK' : 'ERROR',
      lastLatencyMs: result.latencyMs,
      lastBalance: result.balance !== undefined ? result.balance : undefined,
      lastError: result.success ? null : result.message,
      lastCheckedAt: checkedAt,
      status:
        result.success && row.status === CourierConnectionStatus.DISCONNECTED
          ? CourierConnectionStatus.CONNECTED
          : undefined,
    });

    return {
      provider,
      ...result,
      checkedAt: checkedAt.toISOString(),
    };
  }

  async getCourierBalance(rawProvider: string): Promise<{
    provider: CourierProvider;
    balance: number;
    currency: string;
    checkedAt: string;
  }> {
    const provider = this.normalizeProvider(rawProvider);
    const row = await this.repository.findIntegrationByProvider(provider);
    if (!row) throw new NotFoundException(`Courier integration ${provider} not found.`);

    const adapter = this.adapterRegistry.getAdapter(provider);
    if (!adapter.getBalance) {
      throw new BadRequestException(`${provider} does not expose a balance endpoint.`);
    }

    const runtimeConfig = this.buildRuntimeConfig(row, { validateOutboundBaseUrl: true });
    const bal = await adapter.getBalance(runtimeConfig);
    const checkedAt = new Date();

    await this.repository.updateIntegrationHealth(provider, {
      lastHealthStatus: 'OK',
      lastBalance: bal.balance,
      lastError: null,
      lastCheckedAt: checkedAt,
    });

    return {
      provider,
      balance: bal.balance,
      currency: bal.currency,
      checkedAt: checkedAt.toISOString(),
    };
  }

  // =========================================================================
  // SYNCHRONOUS SINGLE & BULK CONSIGNMENT BOOKING (STRICT REAL MODE)
  // =========================================================================

  private buildBookInputFromOrder(
    order: any,
    overrides?: {
      note?: string;
      deliveryType?: 0 | 1;
      exchange?: boolean;
      alternativePhone?: string;
      recipientEmail?: string;
    },
  ): CourierBookOrderInput {
    const items = Array.isArray(order.items) ? order.items : [];
    const totalLot = items.reduce((sum: number, it: any) => sum + (Number(it.quantity) || 1), 0) || 1;
    const itemDescription = items
      .map((it: any) => {
        const title = it.productTitle || it.variant?.product?.title || it.variant?.title || it.sku || 'Item';
        return `${title} x${it.quantity || 1}`;
      })
      .join(', ');

    const invoice = order.externalOrderId || order.id;
    const codAmount =
      order.codAmount != null && Number(order.codAmount) >= 0
        ? Number(order.codAmount)
        : Number(order.totalAmount || 0);
    // Strict separation: ONLY courierNote (or legacy notes) is sent to couriers — NEVER personalNote.
    const effectiveCourierNote =
      overrides?.note?.trim() ||
      (typeof order.courierNote === 'string' ? order.courierNote.trim() : '') ||
      (typeof order.notes === 'string' ? order.notes.trim() : '') ||
      `Fulfillio Order ${invoice}`;

    return {
      orderId: order.id,
      invoice,
      recipientName: order.customerName,
      recipientPhone: order.customerPhone,
      recipientAddress: order.customerAddress,
      codAmount,
      note: effectiveCourierNote,
      alternativePhone: overrides?.alternativePhone,
      recipientEmail: overrides?.recipientEmail,
      itemDescription: itemDescription || undefined,
      totalLot,
      deliveryType: overrides?.deliveryType ?? 0,
      exchange: overrides?.exchange ?? false,
      city: order.city,
    };
  }

  async bookConsignment(
    orderId: string,
    rawProvider?: CourierProvider | string,
    options?: {
      note?: string;
      deliveryType?: 0 | 1;
      exchange?: boolean;
      alternativePhone?: string;
      recipientEmail?: string;
      forceRebook?: boolean;
      actor?: { staffId?: string | null; staffCode?: string | null; staffName?: string | null };
    },
  ): Promise<CourierBookingResultDto> {
    const order = await this.repository.findOrderForBooking(orderId);
    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found.`);
    }

    const effectiveRawProvider = rawProvider || order.courierProvider;
    if (!effectiveRawProvider) {
      throw new BadRequestException(
        `No courier provider specified and order ${order.id} has no assigned courierProvider.`,
      );
    }
    const provider = this.normalizeProvider(effectiveRawProvider);
    const integration = await this.repository.findIntegrationByProvider(provider);

    if (!integration) {
      throw new NotFoundException(`Courier integration ${provider} not found.`);
    }

    const orderStatus = order.status as unknown as OrderStatus;
    if (NON_BOOKABLE_ORDER_STATUSES.has(orderStatus)) {
      throw new BadRequestException(
        `Cannot book courier consignment for order ${order.id} in status '${orderStatus}'.`,
      );
    }

    if (order.consignmentId && order.trackingCode && !options?.forceRebook) {
      throw new BadRequestException(
        `Order ${order.id} is already booked with ${order.courierProvider || provider} (Consignment: ${order.consignmentId}, Tracking: ${order.trackingCode}).`,
      );
    }

    if (integration.status === CourierConnectionStatus.DISCONNECTED) {
      throw new BadRequestException(
        `${integration.displayName} is currently DISCONNECTED. Configure & enable it in Admin > Couriers first.`,
      );
    }

    const lockKey = `shipping:book:lock:${order.id}`;
    const redisLock = await this.redis?.setNx(lockKey, '1', 30_000);
    if (redisLock === false || this.inFlightBookings.has(order.id)) {
      throw new ConflictException(`Order ${order.id} is already being booked with a courier. Please wait.`);
    }
    this.inFlightBookings.add(order.id);

    try {
      const isSandbox =
        integration.status === CourierConnectionStatus.SANDBOX || integration.isSandbox;

      if (isSandbox) {
        const trackingCode = `SBX-${provider.slice(0, 3)}-${Date.now().toString().slice(-6)}`;
        const consignmentId = `SBX-CN-${Math.floor(100000 + Math.random() * 900000)}`;
        const trackingLink = null;
        const fulfillioTrackingUrl = buildFulfillioTrackingUrl(
          trackingCode,
          this.getWebPublicBaseUrl(),
        );
        await this.repository.assignCourier(
          order.id,
          provider,
          trackingCode,
          consignmentId,
          trackingLink,
          'in_review',
          options?.actor,
        );
        await this.queueService?.enqueueWebhook(order.merchantId, 'order.courier_booked', {
          orderId: order.id,
          externalOrderId: order.externalOrderId || null,
          status: order.status,
          courierProvider: provider,
          courierDeliveryStatus: 'in_review',
          consignmentId,
          trackingCode,
          trackingLink,
          courierTrackingLink: trackingLink,
          fulfillioTrackingUrl,
          codAmount: Number(order.codAmount ?? order.totalAmount ?? 0),
          isSimulated: true,
          bookedAt: new Date().toISOString(),
        });
        return {
          orderId: order.id,
          provider,
          consignmentId,
          trackingCode,
          trackingLink,
          fulfillioTrackingUrl,
          deliveryStatus: 'in_review',
          isSimulated: true,
        };
      }

      // Strict Real Mode: call official courier API directly, surface real errors
      const adapter = this.adapterRegistry.getAdapter(provider);
      const runtimeConfig = this.buildRuntimeConfig(integration, { validateOutboundBaseUrl: true });
      const bookInput = this.buildBookInputFromOrder(order, options);
      const booked = await adapter.bookOrder(runtimeConfig, bookInput);
      const deliveryStatus = booked.deliveryStatus ?? 'in_review';
      const trackingLink = buildCourierTrackingLink(
        provider,
        booked.trackingCode,
        booked.trackingLink,
      );
      const fulfillioTrackingUrl = buildFulfillioTrackingUrl(
        booked.trackingCode,
        this.getWebPublicBaseUrl(),
      );

      await this.repository.assignCourier(
        order.id,
        provider,
        booked.trackingCode,
        booked.consignmentId,
        trackingLink,
        deliveryStatus,
        options?.actor,
      );

      await this.queueService?.enqueueWebhook(order.merchantId, 'order.courier_booked', {
        orderId: order.id,
        externalOrderId: order.externalOrderId || null,
        status: order.status,
        courierProvider: provider,
        courierDeliveryStatus: deliveryStatus,
        consignmentId: booked.consignmentId,
        trackingCode: booked.trackingCode,
        trackingLink,
        courierTrackingLink: trackingLink,
        fulfillioTrackingUrl,
        codAmount: Number(order.codAmount ?? order.totalAmount ?? 0),
        isSimulated: false,
        bookedAt: new Date().toISOString(),
      });

      return {
        orderId: order.id,
        provider,
        consignmentId: booked.consignmentId,
        trackingCode: booked.trackingCode,
        trackingLink,
        fulfillioTrackingUrl,
        deliveryStatus,
        isSimulated: false,
      };
    } finally {
      this.inFlightBookings.delete(order.id);
      if (redisLock === true) {
        await this.redis?.del(lockKey);
      }
    }
  }

  async bookBulkConsignments(
    orderIds: string[],
    rawProvider: CourierProvider | string,
    actor?: { staffId?: string | null; staffCode?: string | null; staffName?: string | null },
  ): Promise<CourierBulkBookingResponseDto> {
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      throw new BadRequestException('Provide at least one orderId for bulk booking.');
    }

    const provider = this.normalizeProvider(rawProvider);
    const [orders, integration] = await Promise.all([
      this.repository.findOrdersForBulkBooking(orderIds),
      this.repository.findIntegrationByProvider(provider),
    ]);

    if (!integration) {
      throw new NotFoundException(`Courier integration ${provider} not found.`);
    }
    if (integration.status === CourierConnectionStatus.DISCONNECTED) {
      throw new BadRequestException(
        `${integration.displayName} is DISCONNECTED. Configure & enable it in Admin > Couriers first.`,
      );
    }

    const orderMap = new Map<string, any>();
    for (const o of orders) {
      orderMap.set(o.id, o);
      if (o.externalOrderId) {
        orderMap.set(o.externalOrderId, o);
      }
    }
    const results: CourierBulkBookingItemDto[] = [];
    const eligibleOrders: any[] = [];
    const seenOrderIds = new Set<string>();

    for (const rawId of orderIds) {
      const id = String(rawId || '').replace(/^#/, '').trim();
      const ord = orderMap.get(id);
      if (!ord) {
        results.push({ orderId: id, invoice: id, success: false, error: 'Order not found' });
      } else if (seenOrderIds.has(ord.id)) {
        continue;
      } else {
        seenOrderIds.add(ord.id);
        if (NON_BOOKABLE_ORDER_STATUSES.has(ord.status as unknown as OrderStatus)) {
          results.push({
            orderId: ord.id,
            invoice: ord.externalOrderId || ord.id,
            success: false,
            error: `Cannot book order in status '${ord.status}'`,
          });
        } else if (ord.consignmentId && ord.trackingCode) {
          results.push({
            orderId: ord.id,
            invoice: ord.externalOrderId || ord.id,
            success: false,
            consignmentId: ord.consignmentId,
            trackingCode: ord.trackingCode,
            error: `Already booked (${ord.trackingCode})`,
          });
        } else {
          eligibleOrders.push(ord);
        }
      }
    }

    const isSandbox =
      integration.status === CourierConnectionStatus.SANDBOX || integration.isSandbox;

    if (eligibleOrders.length > 0) {
      if (isSandbox) {
        for (const ord of eligibleOrders) {
          const trackingCode = `SBX-${provider.slice(0, 3)}-${Math.floor(100000 + Math.random() * 900000)}`;
          const consignmentId = `SBX-CN-${Math.floor(100000 + Math.random() * 900000)}`;
          const trackingLink = null;
          const fulfillioTrackingUrl = buildFulfillioTrackingUrl(
            trackingCode,
            this.getWebPublicBaseUrl(),
          );
          await this.repository.assignCourier(
            ord.id,
            provider,
            trackingCode,
            consignmentId,
            trackingLink,
            'in_review',
            actor,
          );
          await this.queueService?.enqueueWebhook(ord.merchantId, 'order.courier_booked', {
            orderId: ord.id,
            externalOrderId: ord.externalOrderId || null,
            status: ord.status,
            courierProvider: provider,
            courierDeliveryStatus: 'in_review',
            consignmentId,
            trackingCode,
            trackingLink,
            courierTrackingLink: trackingLink,
            fulfillioTrackingUrl,
            codAmount: Number(ord.codAmount ?? ord.totalAmount ?? 0),
            isSimulated: true,
            bookedAt: new Date().toISOString(),
          });
          results.push({
            orderId: ord.id,
            invoice: ord.externalOrderId || ord.id,
            success: true,
            consignmentId,
            trackingCode,
            trackingLink,
            fulfillioTrackingUrl,
            deliveryStatus: 'in_review',
            isSimulated: true,
          });
        }
      } else {
        const adapter = this.adapterRegistry.getAdapter(provider);
        const runtimeConfig = this.buildRuntimeConfig(integration, { validateOutboundBaseUrl: true });
        const inputs = eligibleOrders.map((ord) => this.buildBookInputFromOrder(ord));
        const bulkResults = await adapter.bookBulkOrders(runtimeConfig, inputs);
        const eligibleById = new Map<string, any>(eligibleOrders.map((ord) => [ord.id, ord]));

        for (const item of bulkResults) {
          if (item.success && item.consignmentId && item.trackingCode) {
            const ord = eligibleById.get(item.orderId);
            const trackingLink = buildCourierTrackingLink(
              provider,
              item.trackingCode,
              item.trackingLink,
            );
            const fulfillioTrackingUrl = buildFulfillioTrackingUrl(
              item.trackingCode,
              this.getWebPublicBaseUrl(),
            );
            const deliveryStatus = item.deliveryStatus ?? 'in_review';
            await this.repository.assignCourier(
              item.orderId,
              provider,
              item.trackingCode,
              item.consignmentId,
              trackingLink,
              deliveryStatus,
              actor,
            );
            if (ord) {
              await this.queueService?.enqueueWebhook(ord.merchantId, 'order.courier_booked', {
                orderId: ord.id,
                externalOrderId: ord.externalOrderId || null,
                status: ord.status,
                courierProvider: provider,
                courierDeliveryStatus: deliveryStatus,
                consignmentId: item.consignmentId,
                trackingCode: item.trackingCode,
                trackingLink,
                courierTrackingLink: trackingLink,
                fulfillioTrackingUrl,
                codAmount: Number(ord.codAmount ?? ord.totalAmount ?? 0),
                isSimulated: false,
                bookedAt: new Date().toISOString(),
              });
            }
            results.push({
              ...item,
              trackingLink,
              fulfillioTrackingUrl,
              isSimulated: false,
            });
          } else {
            results.push({
              ...item,
              isSimulated: false,
            });
          }
        }
      }
    }

    const succeeded = results.filter((r) => r.success).length;
    return {
      provider,
      total: results.length,
      succeeded,
      failed: results.length - succeeded,
      results,
    };
  }

  // =========================================================================
  // LIVE STATUS SYNC, TRACKING HISTORY & RETURN REQUESTS
  // =========================================================================

  private normalizeSimulatedCourierStatus(
    rawInput: string,
    provider: CourierProvider,
  ): {
    canonicalRawStatus: string;
    mappedOrderStatus: OrderStatus;
    isFinalSettlementStatus: boolean;
    label: string;
  } {
    const clean = String(rawInput || '').trim().toLowerCase();
    switch (clean) {
      case 'in_review':
      case 'pending':
        return {
          canonicalRawStatus: clean,
          mappedOrderStatus: OrderStatus.DISPATCHED,
          isFinalSettlementStatus: false,
          label: 'In Review',
        };
      case 'hold':
        return {
          canonicalRawStatus: 'hold',
          mappedOrderStatus: OrderStatus.DISPATCHED,
          isFinalSettlementStatus: false,
          label: 'On Hold at Courier',
        };
      case 'picked_up':
        return {
          canonicalRawStatus: 'picked_up',
          mappedOrderStatus: OrderStatus.DISPATCHED,
          isFinalSettlementStatus: false,
          label: 'Rider Picked Up',
        };
      case 'in_transit':
        return {
          canonicalRawStatus: 'in_transit',
          mappedOrderStatus: OrderStatus.DISPATCHED,
          isFinalSettlementStatus: false,
          label: 'In Transit (Sorting Hub)',
        };
      case 'out_for_delivery':
        return {
          canonicalRawStatus: 'out_for_delivery',
          mappedOrderStatus: OrderStatus.DISPATCHED,
          isFinalSettlementStatus: false,
          label: 'Out for Delivery',
        };
      case 'delivered':
        return {
          canonicalRawStatus: 'delivered',
          mappedOrderStatus: OrderStatus.DELIVERED,
          isFinalSettlementStatus: true,
          label: 'Delivered (COD Collected)',
        };
      case 'partial_delivered':
      case 'partial-delivered':
      case 'partial_delivery':
        return {
          canonicalRawStatus: 'partial_delivered',
          mappedOrderStatus: OrderStatus.PARTIAL_DELIVERED,
          isFinalSettlementStatus: true,
          label: 'Partial Delivered',
        };
      case 'cancelled':
      case 'returned':
      case 'returned_to_origin':
      case 'rto':
        return {
          canonicalRawStatus: provider === CourierProvider.STEADFAST ? 'cancelled' : 'returned',
          mappedOrderStatus: OrderStatus.RETURNED,
          isFinalSettlementStatus: true,
          label: 'Returned / RTO',
        };
      default:
        throw new BadRequestException(
          `Unsupported courier status '${rawInput}'. Supported values: in_review, picked_up, in_transit, out_for_delivery, delivered, partial_delivered, cancelled.`,
        );
    }
  }

  async listHandedOverConsignments(filters?: {
    provider?: string;
    status?: string;
    search?: string;
    limit?: number;
  }) {
    const providerFilter =
      filters?.provider && filters.provider !== 'ALL'
        ? this.normalizeProvider(filters.provider)
        : undefined;

    const [orders, integrations] = await Promise.all([
      this.repository.listHandedOverConsignments({
        provider: providerFilter,
        status: filters?.status,
        search: filters?.search,
        limit: filters?.limit,
      }),
      this.repository.findAllIntegrations(),
    ]);

    const rateByProvider = new Map<string, { inside: number; outside: number; codPercent: number }>();
    for (const row of integrations || []) {
      rateByProvider.set(String(row.provider), {
        inside: Number(row.insideDhakaRate ?? 60),
        outside: Number(row.outsideDhakaRate ?? 120),
        codPercent: Number(row.codChargePercent ?? 1),
      });
    }

    const summaryMap = new Map<
      CourierProvider,
      {
        provider: CourierProvider;
        totalConsignments: number;
        deliveredCount: number;
        inTransitCount: number;
        returnedCount: number;
        totalCodCollected: number;
        totalDeliveryFee: number;
        totalCodFee: number;
        netPayableToMerchant: number;
      }
    >();

    for (const prov of [CourierProvider.STEADFAST, CourierProvider.PATHAO, CourierProvider.REDX]) {
      summaryMap.set(prov, {
        provider: prov,
        totalConsignments: 0,
        deliveredCount: 0,
        inTransitCount: 0,
        returnedCount: 0,
        totalCodCollected: 0,
        totalDeliveryFee: 0,
        totalCodFee: 0,
        netPayableToMerchant: 0,
      });
    }

    const consignments = (orders || []).map((o: any) => {
      const prov = String(o.courierProvider || CourierProvider.STEADFAST) as CourierProvider;
      const codAmount = Number(o.codAmount ?? o.totalAmount ?? 0);
      const totalAmount = Number(o.totalAmount ?? o.codAmount ?? 0);
      const rates = rateByProvider.get(prov) || { inside: 60, outside: 120, codPercent: 1 };
      const cityText = String(o.city || '').trim().toLowerCase();
      const isDhaka = !cityText || cityText.includes('dhaka');
      const deliveryCharge = Number(o.deliveryCharge ?? (isDhaka ? rates.inside : rates.outside));
      const summary = summaryMap.get(prov);

      if (summary) {
        summary.totalConsignments += 1;
        if (o.status === OrderStatus.DELIVERED || o.status === OrderStatus.PARTIAL_DELIVERED) {
          summary.deliveredCount += 1;
          summary.totalCodCollected += codAmount;
          summary.totalDeliveryFee += deliveryCharge;
          const codFee = Math.round((codAmount * rates.codPercent) / 100);
          summary.totalCodFee += codFee;
          summary.netPayableToMerchant += codAmount - deliveryCharge - codFee;
        } else if (o.status === OrderStatus.RETURNED) {
          summary.returnedCount += 1;
        } else {
          summary.inTransitCount += 1;
        }
      }

      const { trackingLink, fulfillioTrackingUrl } = this.resolveOrderTrackingUrls({
        courierProvider: prov,
        trackingCode: o.trackingCode,
        courierTrackingLink: o.courierTrackingLink,
      });

      return {
        id: o.id,
        externalOrderId: o.externalOrderId || null,
        merchantCode: o.merchant?.merchantCode || '—',
        merchantName: o.merchant?.businessName || 'Merchant',
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        customerAddress: o.customerAddress,
        city: o.city || 'Dhaka',
        courierProvider: prov,
        consignmentId: o.consignmentId || null,
        trackingCode: o.trackingCode || null,
        trackingLink,
        fulfillioTrackingUrl,
        status: o.status,
        courierDeliveryStatus: o.courierDeliveryStatus || 'in_review',
        codAmount,
        totalAmount,
        deliveryCharge,
        dispatchedAt: o.dispatchedAt?.toISOString?.() || null,
        deliveredAt: o.deliveredAt?.toISOString?.() || null,
        returnedAt: o.returnedAt?.toISOString?.() || null,
        courierSyncedAt: o.courierSyncedAt?.toISOString?.() || null,
        updatedAt: o.updatedAt?.toISOString?.() || new Date().toISOString(),
        timeline: Array.isArray(o.timeline) ? o.timeline : [],
        orderReturn: o.orderReturn || null,
        items: (o.items || []).map((it: any) => ({
          id: it.id,
          sku: it.sku || 'SKU-N/A',
          productTitle: it.productTitle || 'Item',
          quantity: Number(it.quantity) || 1,
          unitPrice: Number(it.unitPrice) || 0,
        })),
      };
    });

    return {
      consignments,
      summaries: Array.from(summaryMap.values()),
    };
  }

  async updateOrderCourierStatusFromSimulator(
    orderId: string,
    payload: { courierStatus: string; note?: string },
    actor?: { staffId?: string | null; staffCode?: string | null; staffName?: string | null },
  ) {
    const order = await this.repository.findOrderForBooking(orderId);
    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found.`);
    }
    if (!order.courierProvider) {
      throw new BadRequestException(
        `Order ${order.externalOrderId || order.id} has not been handed over to any courier yet.`,
      );
    }

    const currentStatus = order.status as unknown as OrderStatus;
    const preHandoverBlocked = new Set<OrderStatus>([
      OrderStatus.PENDING,
      OrderStatus.ON_HOLD_STOCK,
      OrderStatus.CANCELLED,
    ]);
    if (preHandoverBlocked.has(currentStatus)) {
      throw new BadRequestException(
        `Cannot update courier status for order '${order.externalOrderId || order.id}' in status '${currentStatus}'.`,
      );
    }

    const provider = order.courierProvider as CourierProvider;
    const normalized = this.normalizeSimulatedCourierStatus(payload.courierStatus, provider);
    const targetStatus = normalized.mappedOrderStatus;

    if (
      WEBHOOK_DISALLOWED_SOURCE_FOR_DELIVERY.has(currentStatus) &&
      (targetStatus === OrderStatus.DISPATCHED ||
        targetStatus === OrderStatus.DELIVERED ||
        targetStatus === OrderStatus.PARTIAL_DELIVERED)
    ) {
      throw new BadRequestException(
        `Cannot transition order '${order.externalOrderId || order.id}' from '${currentStatus}' back to '${targetStatus}'.`,
      );
    }

    if (
      (currentStatus === OrderStatus.DELIVERED ||
        currentStatus === OrderStatus.PARTIAL_DELIVERED) &&
      targetStatus === OrderStatus.DISPATCHED
    ) {
      throw new BadRequestException(
        `Cannot downgrade already completed order '${order.externalOrderId || order.id}' (${currentStatus}) back to DISPATCHED.`,
      );
    }

    const shouldChangeOrderStatus = targetStatus !== currentStatus;
    const nowIso = new Date().toISOString();
    const noteText =
      payload.note?.trim() ||
      `Courier ${provider} status updated to ${normalized.label} (${normalized.canonicalRawStatus})`;

    const simulatedWebhookPayload = {
      notification_type: 'delivery_status',
      consignment_id: order.consignmentId || null,
      invoice: order.externalOrderId || order.id,
      tracking_code: order.trackingCode || null,
      status: normalized.canonicalRawStatus,
      cod_amount: Number(order.codAmount ?? order.totalAmount ?? 0),
      tracking_message: noteText,
      updated_at: nowIso,
      simulated_by: actor?.staffName || 'Admin',
    };

    const updated = await this.repository.updateOrderFromCourierEvent(order.id, {
      courierDeliveryStatus: normalized.canonicalRawStatus,
      status: shouldChangeOrderStatus ? targetStatus : null,
      timelineEntry: {
        status: 'COURIER_SIMULATOR_EVENT',
        provider,
        rawStatus: normalized.canonicalRawStatus,
        mappedOrderStatus: targetStatus,
        actor: actor?.staffName || 'Admin',
        message: noteText,
        timestamp: nowIso,
      },
    });

    if (typeof (this.repository as any).createWebhookLog === 'function') {
      await this.repository.createWebhookLog({
        provider,
        idempotencyKey: null,
        notificationType: 'delivery_status',
        consignmentId: order.consignmentId || null,
        invoice: order.externalOrderId || order.id,
        orderId: order.id,
        rawStatus: normalized.canonicalRawStatus,
        mappedOrderStatus: targetStatus,
        signatureValid: true,
        processed: true,
        errorMessage: null,
        payload: simulatedWebhookPayload,
      });
    }

    if (updated && shouldChangeOrderStatus) {
      await this.applyOrderStatusSideEffects(
        updated,
        provider,
        targetStatus,
        normalized.isFinalSettlementStatus,
      );
    }

    const finalOrderStatus = (updated?.status || (shouldChangeOrderStatus ? targetStatus : currentStatus)) as OrderStatus;
    const eventName =
      finalOrderStatus === OrderStatus.DELIVERED
        ? 'order.delivered'
        : finalOrderStatus === OrderStatus.PARTIAL_DELIVERED
        ? 'order.partial_delivered'
        : finalOrderStatus === OrderStatus.RETURNED
        ? 'order.returned'
        : 'order.dispatched';

    if (this.queueService) {
      const { trackingLink, fulfillioTrackingUrl } = this.resolveOrderTrackingUrls(order);
      await this.queueService.enqueueWebhook(order.merchantId, eventName, {
        orderId: order.id,
        externalOrderId: order.externalOrderId || null,
        status: finalOrderStatus,
        courierProvider: provider,
        courierDeliveryStatus: normalized.canonicalRawStatus,
        consignmentId: order.consignmentId || null,
        trackingCode: order.trackingCode || null,
        trackingLink,
        courierTrackingLink: trackingLink,
        fulfillioTrackingUrl,
        codAmount: Number(order.codAmount ?? order.totalAmount ?? 0),
        note: payload.note?.trim() || undefined,
        updatedAt: nowIso,
      });
    }

    let syncedReturn: any = null;
    if (targetStatus === OrderStatus.RETURNED) {
      const existingReturn = (order as any).orderReturn;
      const finalizedReturnStatuses = new Set<string>([
        OrderReturnStatus.RESTOCKED,
        OrderReturnStatus.UNSELLABLE,
        OrderReturnStatus.PARTIAL_RESTOCKED,
      ]);
      if (
        !finalizedReturnStatuses.has(String(existingReturn?.status || '')) &&
        typeof (this.repository as any).syncOrderReturnFromCourierEvent === 'function'
      ) {
        syncedReturn = await (this.repository as any).syncOrderReturnFromCourierEvent(order, {
          status: OrderReturnStatus.ARRIVED_AT_WAREHOUSE,
          returnCourier: existingReturn?.returnCourier || provider,
          returnTrackingCode: existingReturn?.returnTrackingCode || order.trackingCode || null,
          returnConsignmentId: existingReturn?.returnConsignmentId || order.consignmentId || null,
          courierStatus: normalized.canonicalRawStatus,
          source: existingReturn?.source || 'COURIER_RTO',
          returnReason: existingReturn?.returnReason || noteText,
          arrivedAt: new Date(),
          transitEntry: {
            status: OrderReturnStatus.ARRIVED_AT_WAREHOUSE,
            courier: existingReturn?.returnCourier || provider,
            rawStatus: normalized.canonicalRawStatus,
            message: noteText,
            timestamp: nowIso,
          },
        });

        if (syncedReturn && this.queueService) {
          await this.queueService.enqueueWebhook(order.merchantId, 'order.return_updated', {
            orderId: order.id,
            externalOrderId: order.externalOrderId || null,
            returnStatus: syncedReturn.status,
            disposition: null,
            returnCourier: syncedReturn.returnCourier || provider,
            returnTrackingCode: syncedReturn.returnTrackingCode || null,
            courierStatus: syncedReturn.courierStatus || null,
            updatedAt: nowIso,
          });
        }
      }
    }

    return {
      success: true,
      orderId: order.id,
      externalOrderId: order.externalOrderId || null,
      provider,
      consignmentId: order.consignmentId || null,
      trackingCode: order.trackingCode || null,
      previousStatus: currentStatus,
      status: finalOrderStatus,
      courierDeliveryStatus: normalized.canonicalRawStatus,
      orderStatusUpdated: shouldChangeOrderStatus,
      webhookEvent: eventName,
      orderReturnStatus: syncedReturn?.status || null,
      simulatedWebhookPayload,
      updatedAt: nowIso,
    };
  }

  async syncOrderCourierStatus(orderId: string): Promise<CourierStatusSyncResponseDto> {
    const order = await this.repository.findOrderForBooking(orderId);
    if (!order) throw new NotFoundException(`Order ${orderId} not found.`);
    if (!order.courierProvider) {
      throw new BadRequestException(`Order ${orderId} is not booked with any courier yet.`);
    }

    const provider = order.courierProvider as CourierProvider;
    const integration = await this.repository.findIntegrationByProvider(provider);
    if (!integration) throw new NotFoundException(`Courier integration ${provider} not found.`);

    if (integration.status === CourierConnectionStatus.SANDBOX || integration.isSandbox) {
      return {
        orderId: order.id,
        provider,
        consignmentId: order.consignmentId,
        trackingCode: order.trackingCode,
        rawStatus: order.courierDeliveryStatus || 'in_review',
        mappedOrderStatus: null,
        orderStatusUpdated: false,
        syncedAt: new Date().toISOString(),
      };
    }

    const adapter = this.adapterRegistry.getAdapter(provider);
    const runtimeConfig = this.buildRuntimeConfig(integration, { validateOutboundBaseUrl: true });
    const statusOutput = await adapter.getDeliveryStatus(runtimeConfig, {
      consignmentId: order.consignmentId,
      trackingCode: order.trackingCode,
      invoice: order.externalOrderId || order.id,
    });

    const shouldUpdateOrderStatus =
      Boolean(statusOutput.mappedOrderStatus) &&
      statusOutput.mappedOrderStatus !== (order.status as unknown as OrderStatus);

    const updated = await this.repository.updateOrderFromCourierEvent(order.id, {
      courierDeliveryStatus: statusOutput.rawStatus,
      status: shouldUpdateOrderStatus ? statusOutput.mappedOrderStatus : null,
      timelineEntry: {
        status: 'COURIER_STATUS_SYNC',
        provider,
        rawStatus: statusOutput.rawStatus,
        mappedOrderStatus: statusOutput.mappedOrderStatus,
        message: `Synced live status from ${provider}: ${statusOutput.rawStatus}`,
        timestamp: new Date().toISOString(),
      },
    });

    if (updated && shouldUpdateOrderStatus && statusOutput.mappedOrderStatus) {
      await this.applyOrderStatusSideEffects(
        updated,
        provider,
        statusOutput.mappedOrderStatus,
        statusOutput.isFinalSettlementStatus,
      );

      if (this.queueService) {
        const { trackingLink, fulfillioTrackingUrl } = this.resolveOrderTrackingUrls({
          courierProvider: provider,
          trackingCode: updated.trackingCode ?? order.trackingCode,
          courierTrackingLink: updated.courierTrackingLink ?? order.courierTrackingLink,
        });
        const eventName = this.resolveOrderStatusWebhookEvent(statusOutput.mappedOrderStatus);
        await this.queueService.enqueueWebhook(
          updated.merchantId || order.merchantId,
          eventName,
          {
            orderId: updated.id,
            externalOrderId: updated.externalOrderId || order.externalOrderId || null,
            status: statusOutput.mappedOrderStatus,
            courierProvider: provider,
            courierDeliveryStatus: statusOutput.rawStatus,
            consignmentId: updated.consignmentId || order.consignmentId || null,
            trackingCode: updated.trackingCode || order.trackingCode || null,
            trackingLink,
            courierTrackingLink: trackingLink,
            fulfillioTrackingUrl,
            codAmount: Number(
              updated.codAmount ?? updated.totalAmount ?? order.codAmount ?? order.totalAmount ?? 0,
            ),
            updatedAt: new Date().toISOString(),
          },
        );
      }
    }

    return {
      orderId: order.id,
      provider,
      consignmentId: order.consignmentId,
      trackingCode: order.trackingCode,
      rawStatus: statusOutput.rawStatus,
      mappedOrderStatus: statusOutput.mappedOrderStatus,
      orderStatusUpdated: shouldUpdateOrderStatus,
      syncedAt: new Date().toISOString(),
    };
  }

  async getOrderTrackingHistory(orderId: string, merchantId?: string) {
    const order = await this.repository.findOrderForBooking(orderId);
    if (!order || (merchantId && order.merchantId !== merchantId)) {
      throw new NotFoundException(`Order ${orderId} not found.`);
    }
    const { trackingLink, fulfillioTrackingUrl } = this.resolveOrderTrackingUrls(order);
    const baseResponse = {
      orderId: order.id || orderId,
      provider: (order.courierProvider as CourierProvider) || null,
      trackingCode: order.trackingCode || null,
      consignmentId: order.consignmentId || null,
      trackingLink,
      courierTrackingLink: trackingLink,
      fulfillioTrackingUrl,
      status: order.status,
      courierDeliveryStatus: order.courierDeliveryStatus || null,
    };
    if (!order.courierProvider) {
      return { ...baseResponse, provider: null, steps: [] };
    }

    const provider = order.courierProvider as CourierProvider;
    const integration = await this.repository.findIntegrationByProvider(provider);
    if (!integration || integration.isSandbox || integration.status !== CourierConnectionStatus.CONNECTED) {
      return { ...baseResponse, provider, steps: [] };
    }

    const adapter = this.adapterRegistry.getAdapter(provider);
    if (!adapter.getTrackingHistory) {
      return { ...baseResponse, provider, steps: [] };
    }

    const runtimeConfig = this.buildRuntimeConfig(integration, { validateOutboundBaseUrl: true });
    const steps = await adapter.getTrackingHistory(runtimeConfig, {
      consignmentId: order.consignmentId,
      trackingCode: order.trackingCode,
      invoice: order.externalOrderId || order.id,
    });

    return { ...baseResponse, provider, steps };
  }

  async tryCreateLiveReturnRequestForCourier(
    order: any,
    provider: CourierProvider,
    reason?: string,
  ): Promise<{
    liveBooked: boolean;
    consignmentId?: string | null;
    trackingCode?: string | null;
    returnRequestId?: string;
    message: string;
  }> {
    try {
      const normalized = this.normalizeProvider(provider);
      const integration = await this.repository.findIntegrationByProvider(normalized);
      if (!integration || integration.status !== CourierConnectionStatus.CONNECTED) {
        return {
          liveBooked: false,
          message: `${normalized} is not CONNECTED for live API return pickup; saved assignment in Fulfillio.`,
        };
      }

      const adapter = this.adapterRegistry.getAdapter(normalized);
      if (!adapter?.createReturnRequest) {
        return {
          liveBooked: false,
          message: `${normalized} does not expose a live return-request API; saved assignment in Fulfillio.`,
        };
      }

      const runtimeConfig = this.buildRuntimeConfig(integration, { validateOutboundBaseUrl: true });
      const result = await adapter.createReturnRequest(runtimeConfig, {
        consignmentId: order.consignmentId,
        trackingCode: order.trackingCode,
        invoice: order.externalOrderId || order.id,
        reason,
      });

      return {
        liveBooked: true,
        consignmentId: result.consignmentId || order.consignmentId || null,
        trackingCode: order.trackingCode || null,
        returnRequestId: result.id,
        message: `Live return request #${result.id} submitted to ${normalized}.`,
      };
    } catch (err: any) {
      return {
        liveBooked: false,
        message: err?.message || `Live ${provider} API call skipped; saved assignment in Fulfillio.`,
      };
    }
  }

  async createCourierReturnRequest(orderId: string, reason?: string, merchantId?: string) {
    const order = await this.repository.findOrderForBooking(orderId);
    if (!order || (merchantId && order.merchantId !== merchantId)) {
      throw new NotFoundException(`Order ${orderId} not found.`);
    }
    if (!order.courierProvider) {
      throw new BadRequestException(`Order ${orderId} has no courier assigned.`);
    }

    const provider = order.courierProvider as CourierProvider;
    const integration = await this.repository.findIntegrationByProvider(provider);
    if (!integration || integration.status !== CourierConnectionStatus.CONNECTED) {
      throw new BadRequestException(`${provider} must be CONNECTED to create a live return request.`);
    }

    const adapter = this.adapterRegistry.getAdapter(provider);
    if (!adapter.createReturnRequest) {
      throw new BadRequestException(`${provider} does not support API return requests.`);
    }

    const runtimeConfig = this.buildRuntimeConfig(integration, { validateOutboundBaseUrl: true });
    const result = await adapter.createReturnRequest(runtimeConfig, {
      consignmentId: order.consignmentId,
      trackingCode: order.trackingCode,
      invoice: order.externalOrderId || order.id,
      reason,
    });

    await this.repository.updateOrderFromCourierEvent(order.id, {
      timelineEntry: {
        status: 'COURIER_RETURN_REQUESTED',
        provider,
        returnRequestId: result.id,
        message: `Return request #${result.id} submitted to ${provider}${reason ? `: ${reason}` : ''}`,
        timestamp: new Date().toISOString(),
      },
    });

    if (typeof (this.repository as any).syncOrderReturnFromCourierEvent === 'function') {
      const synced = await (this.repository as any).syncOrderReturnFromCourierEvent(order, {
        status: OrderReturnStatus.COURIER_ASSIGNED,
        returnCourier: provider,
        returnConsignmentId: result.consignmentId || order.consignmentId || null,
        returnTrackingCode: order.trackingCode || null,
        courierStatus: `Return request #${result.id} submitted to ${provider}`,
        source: merchantId ? 'API' : 'ADMIN_MANUAL',
        returnReason: reason || 'Courier return requested',
        courierAssignedAt: new Date(),
        transitEntry: {
          status: OrderReturnStatus.COURIER_ASSIGNED,
          courier: provider,
          message: `Return request #${result.id} submitted to ${provider}${reason ? `: ${reason}` : ''}`,
          timestamp: new Date().toISOString(),
        },
      });
      if (synced && this.queueService) {
        await this.queueService.enqueueWebhook(order.merchantId, 'order.return_updated', {
          orderId: order.id,
          externalOrderId: order.externalOrderId || null,
          returnStatus: synced.status,
          disposition: null,
          returnCourier: synced.returnCourier || provider,
          returnTrackingCode: synced.returnTrackingCode || order.trackingCode || null,
          courierStatus: synced.courierStatus || null,
          updatedAt: new Date().toISOString(),
        });
      }
    }

    return result;
  }

  // =========================================================================
  // MANIFEST & PUBLIC TRACKING
  // =========================================================================

  async generateHandoverManifest(provider: CourierProvider) {
    const normalized = this.normalizeProvider(provider);
    const orders = await this.repository.getManifestOrders(normalized);
    return {
      manifestId: `MAN-${normalized}-${Date.now()}`,
      provider: normalized,
      totalParcels: orders.length,
      orders: orders.map((o) => ({
        id: o.id,
        trackingCode: o.trackingCode,
        consignmentId: o.consignmentId,
        customerName: o.customerName,
        codAmount: o.codAmount,
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  async getPublicTracking(trackingCode: string) {
    const order = await this.repository.getOrderByTrackingCode(trackingCode);
    if (!order) {
      throw new NotFoundException(`Tracking reference ${trackingCode} not found in system.`);
    }

    const { trackingLink, fulfillioTrackingUrl } = this.resolveOrderTrackingUrls(order);
    const timeline = Array.isArray((order as any).timeline)
      ? (order as any).timeline.map((entry: any) => ({
          status: entry?.status || entry?.stage || null,
          message: entry?.message || entry?.note || null,
          timestamp: entry?.timestamp || null,
        }))
      : [];

    // Minimal public response: never leak consignmentId, codAmount, customer name, phone, address, or internal financials
    return {
      trackingCode: order.trackingCode,
      trackingLink,
      fulfillioTrackingUrl,
      status: order.status,
      courierDeliveryStatus: order.courierDeliveryStatus,
      courier: order.courierProvider,
      merchant: order.merchant?.businessName || null,
      customerCity: order.city,
      timeline,
      updatedAt: order.updatedAt,
    };
  }

  // =========================================================================
  // INWARD COURIER WEBHOOK RECEIVER (VERIFIED + IDEMPOTENT + LOGGED)
  // =========================================================================

  async listWebhookLogs(rawProvider?: string, limit = 30) {
    const provider = rawProvider ? this.normalizeProvider(rawProvider) : undefined;
    return this.repository.listRecentWebhookLogs(provider, limit);
  }

  async processCourierWebhook(
    rawProvider: string,
    payload: any,
    rawBody?: Buffer | string,
    headers: Record<string, string | string[] | undefined> = {},
  ) {
    const provider = this.normalizeProvider(rawProvider);
    const adapter = this.adapterRegistry.getAdapter(provider);
    const integration = await this.repository.findIntegrationByProvider(provider);

    if (!integration || integration.status === CourierConnectionStatus.DISCONNECTED) {
      throw new UnauthorizedException(
        `Courier integration '${provider}' is not active for inbound webhooks.`,
      );
    }

    const idempotencyHeader =
      headers['idempotency-key'] || headers['Idempotency-Key'] || headers['x-idempotency-key'];
    const idempotencyKey = Array.isArray(idempotencyHeader)
      ? idempotencyHeader[0]
      : idempotencyHeader
      ? String(idempotencyHeader).trim()
      : null;

    // 1. Verify X-Signature (HMAC-SHA256) / Authorization Bearer token FIRST
    //    (Never check or persist idempotencyKey before authentication to prevent poisoning DoS)
    const runtimeConfig = this.buildRuntimeConfig(integration);
    if (!runtimeConfig.webhookSecret || !runtimeConfig.webhookSecret.trim()) {
      throw new UnauthorizedException(
        `Courier integration '${provider}' does not have a webhookSecret configured.`,
      );
    }
    const verification = adapter.verifyWebhook(runtimeConfig, rawBody, headers);
    const parsed = adapter.parseWebhook(payload);

    if (!verification.valid) {
      await this.repository.createWebhookLog({
        provider,
        idempotencyKey: null,
        notificationType: parsed.notificationType,
        consignmentId: parsed.consignmentId,
        invoice: parsed.invoice,
        rawStatus: parsed.rawStatus,
        mappedOrderStatus: parsed.mappedOrderStatus,
        signatureValid: false,
        processed: false,
        errorMessage: verification.reason || 'Invalid webhook signature',
        payload,
      });
      throw new UnauthorizedException(verification.reason || 'Invalid webhook signature');
    }

    // 2. Atomically claim Idempotency-Key after signature verification
    let claimedLogId: string | null = null;
    if (idempotencyKey) {
      const existingLog = await this.repository.findWebhookLogByIdempotencyKey(idempotencyKey);
      if (existingLog) {
        return {
          status: 'success',
          duplicate: true,
          provider,
        };
      }
      try {
        const claimed = await this.repository.createWebhookLog({
          provider,
          idempotencyKey,
          notificationType: parsed.notificationType,
          consignmentId: parsed.consignmentId,
          invoice: parsed.invoice,
          rawStatus: parsed.rawStatus,
          mappedOrderStatus: parsed.mappedOrderStatus,
          signatureValid: true,
          processed: false,
          errorMessage: null,
          payload,
        });
        claimedLogId = claimed.id;
      } catch (err: any) {
        if (err?.code === 'P2002') {
          return {
            status: 'success',
            duplicate: true,
            provider,
          };
        }
        throw err;
      }
    }

    // 3. Match order strictly scoped to this courier provider & validate status transition
    const order = await this.repository.findOrderByCourierRefs({
      provider,
      consignmentId: parsed.consignmentId,
      trackingCode: parsed.trackingCode,
      invoice: parsed.invoice,
    });

    let updatedOrderId: string | null = order?.id || null;
    let appliedNewStatus: OrderStatus | null = null;
    let rejectionNote: string | null = order ? null : 'No matching order found for consignment/invoice';

    if (order) {
      const currentStatus = order.status as unknown as OrderStatus;
      const targetStatus = parsed.mappedOrderStatus;
      let canTransition = Boolean(targetStatus) && targetStatus !== currentStatus;

      if (canTransition && targetStatus) {
        // Prevent stale webhooks from a voided booking from advancing an unbooked PENDING order
        if (
          currentStatus === OrderStatus.PENDING &&
          !(order as any).consignmentId &&
          !(order as any).trackingCode
        ) {
          canTransition = false;
          rejectionNote = `Blocked stale webhook transition ${currentStatus} -> ${targetStatus} (no active courier booking)`;
        }
        // Prevent webhooks from resurrecting pending/cancelled/returned/hold orders into delivered/dispatched
        if (
          canTransition &&
          WEBHOOK_DISALLOWED_SOURCE_FOR_DELIVERY.has(currentStatus) &&
          (targetStatus === OrderStatus.DISPATCHED ||
            targetStatus === OrderStatus.DELIVERED ||
            targetStatus === OrderStatus.PARTIAL_DELIVERED)
        ) {
          canTransition = false;
          rejectionNote = `Blocked invalid webhook transition ${currentStatus} -> ${targetStatus}`;
        }
        // Prevent downgrading already-delivered orders back to dispatched
        if (
          canTransition &&
          (currentStatus === OrderStatus.DELIVERED ||
            currentStatus === OrderStatus.PARTIAL_DELIVERED) &&
          targetStatus === OrderStatus.DISPATCHED
        ) {
          canTransition = false;
          rejectionNote = `Ignored stale webhook transition ${currentStatus} -> ${targetStatus}`;
        }
      }

      const updated = await this.repository.updateOrderFromCourierEvent(order.id, {
        courierDeliveryStatus: parsed.rawStatus || undefined,
        status: canTransition ? targetStatus : null,
        timelineEntry: {
          status: parsed.notificationType.toUpperCase(),
          provider,
          rawStatus: parsed.rawStatus,
          message:
            rejectionNote ||
            parsed.trackingMessage ||
            `Courier ${provider} webhook (${parsed.notificationType}): ${parsed.rawStatus || 'update'}`,
          timestamp: parsed.updatedAt || new Date().toISOString(),
        },
      });

      if (updated && canTransition && targetStatus) {
        appliedNewStatus = targetStatus;
        await this.applyOrderStatusSideEffects(
          updated,
          provider,
          targetStatus,
          parsed.isFinalSettlementStatus,
        );

        if (this.queueService) {
          const { trackingLink, fulfillioTrackingUrl } = this.resolveOrderTrackingUrls({
            courierProvider: provider,
            trackingCode: updated.trackingCode ?? order.trackingCode,
            courierTrackingLink: updated.courierTrackingLink ?? order.courierTrackingLink,
          });
          const eventName = this.resolveOrderStatusWebhookEvent(targetStatus);
          await this.queueService.enqueueWebhook(order.merchantId, eventName, {
            orderId: order.id,
            externalOrderId: order.externalOrderId || null,
            status: targetStatus,
            courierProvider: provider,
            courierDeliveryStatus: parsed.rawStatus,
            consignmentId: updated.consignmentId || order.consignmentId || null,
            trackingCode: updated.trackingCode || order.trackingCode || null,
            trackingLink,
            courierTrackingLink: trackingLink,
            fulfillioTrackingUrl,
            codAmount: Number(order.codAmount ?? order.totalAmount ?? 0),
            trackingMessage: parsed.trackingMessage || undefined,
            updatedAt: parsed.updatedAt || new Date().toISOString(),
          });
        }
      }

      // Sync active return transit status or newly returned RTO parcel into OrderReturn
      const existingReturn = (order as any).orderReturn;
      const finalizedReturnStatuses = new Set<string>([
        OrderReturnStatus.RESTOCKED,
        OrderReturnStatus.UNSELLABLE,
        OrderReturnStatus.PARTIAL_RESTOCKED,
      ]);
      const isReturnActive = Boolean(existingReturn && !finalizedReturnStatuses.has(String(existingReturn.status)));
      const rawLower = String(parsed.rawStatus || '').toLowerCase();
      let nextReturnStatus: OrderReturnStatus | null = null;
      if (targetStatus === OrderStatus.RETURNED || rawLower.includes('delivered_to_hub') || rawLower.includes('received_at_warehouse') || rawLower.includes('returned')) {
        nextReturnStatus = OrderReturnStatus.ARRIVED_AT_WAREHOUSE;
      } else if (isReturnActive && (rawLower.includes('pickup') || rawLower.includes('scheduled'))) {
        nextReturnStatus = OrderReturnStatus.PICKUP_SCHEDULED;
      } else if (isReturnActive && (rawLower.includes('return') || rawLower.includes('transit') || rawLower.includes('picked'))) {
        nextReturnStatus = OrderReturnStatus.IN_RETURN_TRANSIT;
      }

      const canCreateOrAdvanceReturn = !(
        currentStatus === OrderStatus.PENDING &&
        !(order as any).consignmentId &&
        !(order as any).trackingCode &&
        !existingReturn
      );
      if (
        canCreateOrAdvanceReturn &&
        nextReturnStatus &&
        !finalizedReturnStatuses.has(String(existingReturn?.status || '')) &&
        typeof (this.repository as any).syncOrderReturnFromCourierEvent === 'function'
      ) {
        const syncedReturn = await (this.repository as any).syncOrderReturnFromCourierEvent(order, {
          status: nextReturnStatus,
          returnCourier: existingReturn?.returnCourier || provider,
          returnTrackingCode: parsed.trackingCode || existingReturn?.returnTrackingCode || order.trackingCode || null,
          returnConsignmentId: parsed.consignmentId || existingReturn?.returnConsignmentId || order.consignmentId || null,
          courierStatus: parsed.rawStatus || parsed.trackingMessage || nextReturnStatus,
          source: existingReturn?.source || 'COURIER_RTO',
          returnReason: existingReturn?.returnReason || 'Courier RTO Return',
          ...(nextReturnStatus === OrderReturnStatus.ARRIVED_AT_WAREHOUSE ? { arrivedAt: new Date() } : {}),
          transitEntry: {
            status: nextReturnStatus,
            courier: existingReturn?.returnCourier || provider,
            rawStatus: parsed.rawStatus || null,
            message: parsed.trackingMessage || `Courier ${provider}: ${parsed.rawStatus || nextReturnStatus}`,
            timestamp: parsed.updatedAt || new Date().toISOString(),
          },
        });

        if (syncedReturn && this.queueService) {
          await this.queueService.enqueueWebhook(order.merchantId, 'order.return_updated', {
            orderId: order.id,
            externalOrderId: order.externalOrderId || null,
            returnStatus: syncedReturn.status,
            disposition: null,
            returnCourier: syncedReturn.returnCourier || provider,
            returnTrackingCode: syncedReturn.returnTrackingCode || null,
            courierStatus: syncedReturn.courierStatus || null,
            updatedAt: new Date().toISOString(),
          });
        }
      }
    }

    if (claimedLogId) {
      await this.repository.updateWebhookLog(claimedLogId, {
        orderId: updatedOrderId,
        processed: Boolean(order),
        errorMessage: rejectionNote,
      });
    } else {
      await this.repository.createWebhookLog({
        provider,
        idempotencyKey: null,
        notificationType: parsed.notificationType,
        consignmentId: parsed.consignmentId,
        invoice: parsed.invoice,
        orderId: updatedOrderId,
        rawStatus: parsed.rawStatus,
        mappedOrderStatus: parsed.mappedOrderStatus,
        signatureValid: true,
        processed: Boolean(order),
        errorMessage: rejectionNote,
        payload,
      });
    }

    // Steadfast expects HTTP 200 with { status: 'success' }
    return {
      status: 'success',
      success: true,
      provider,
      orderId: updatedOrderId,
      notificationType: parsed.notificationType,
      newStatus: appliedNewStatus,
    };
  }

  private async applyOrderStatusSideEffects(
    updated: any,
    provider: CourierProvider | string,
    orderStatus: OrderStatus,
    isFinalSettlementStatus: boolean,
  ) {
    const preDispatchStatuses = [
      OrderStatus.ALLOCATED,
      OrderStatus.PICKING,
      OrderStatus.PACKED,
      OrderStatus.ON_HOLD_FRAUD,
    ];
    const postDispatchStatuses = [
      OrderStatus.DISPATCHED,
      OrderStatus.DELIVERED,
      OrderStatus.PARTIAL_DELIVERED,
    ];
    const prev = updated.previousStatus as OrderStatus | undefined;

    if (
      prev &&
      preDispatchStatuses.includes(prev) &&
      postDispatchStatuses.includes(orderStatus) &&
      typeof this.inventoryService?.consumeReservedStockForOrder === 'function'
    ) {
      const items = (updated.items || [])
        .filter((it: any) => Boolean(it?.variantId))
        .map((it: any) => ({
          variantId: String(it.variantId),
          quantity: Math.max(1, Number(it.quantity) || 1),
        }));
      if (items.length > 0) {
        try {
          await this.inventoryService.consumeReservedStockForOrder(
            items,
            updated.merchantId,
            updated.id,
          );
        } catch (err: any) {
          console.warn('[ShippingService] Reserved stock consumption notice:', err?.message || err);
        }
      }
    } else if (
      prev &&
      preDispatchStatuses.includes(prev) &&
      (orderStatus === OrderStatus.CANCELLED || orderStatus === OrderStatus.RETURNED) &&
      typeof this.inventoryService?.releaseReservedStock === 'function'
    ) {
      const items = (updated.items || [])
        .filter((it: any) => Boolean(it?.variantId))
        .map((it: any) => ({
          variantId: String(it.variantId),
          quantity: Math.max(1, Number(it.quantity) || 1),
        }));
      if (items.length > 0) {
        try {
          await this.inventoryService.releaseReservedStock(
            items,
            updated.merchantId,
            updated.id,
          );
        } catch (err: any) {
          console.warn('[ShippingService] Reserved stock release notice:', err?.message || err);
        }
      }
    }

    // Per Steadfast guide: only settle or reverse earnings on final confirmed statuses
    if (!isFinalSettlementStatus) return;

    try {
      if (orderStatus === OrderStatus.DELIVERED || orderStatus === OrderStatus.PARTIAL_DELIVERED) {
        await this.billingService.recordCompletedOrderEarning(updated.id);
      } else if (orderStatus === OrderStatus.RETURNED || orderStatus === OrderStatus.CANCELLED) {
        await this.billingService.reverseOrderEarning(
          updated.id,
          orderStatus === OrderStatus.RETURNED
            ? `Courier ${provider} marked order RETURNED — earning refunded`
            : `Courier ${provider} marked order CANCELLED — earning reversed`,
        );
      }
    } catch (err: any) {
      console.warn('[ShippingService] Billing earning sync notice:', err?.message || err);
    }
  }
}
