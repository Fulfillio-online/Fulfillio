import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { OrderRepository } from './order.repository';
import { InventoryService } from '../inventory/inventory.service';
import { BillingService } from '../billing/billing.service';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { QueueService } from '../queue/queue.service';
import { assertSafeExternalEndpointUrl } from '../../common/utils/url-safety.util';
import {
  buildCourierTrackingLink,
  buildFulfillioTrackingUrl,
  OrderStatus,
  FraudRiskLevel,
  CustomerFraudReport,
  PackagingType,
  PACKAGING_COSTS,
  StockMovementReason,
} from '@fulfillio/contracts';

@Injectable()
export class OrderService {
  // Graceful fallback maps ONLY used when Redis is temporarily unreachable
  private readonly fallbackInFlightOrders = new Map<string, Promise<any>>();
  private readonly fallbackCompletedOrders = new Map<string, { order: any; expiresAt: number }>();
  private static readonly IDEMPOTENCY_TTL_MS = 2 * 60 * 1000;
  private static readonly IDEMPOTENCY_LOCK_TTL_MS = 30 * 1000;

  constructor(
    private readonly orderRepository: OrderRepository,
    private readonly inventoryService: InventoryService,
    private readonly billingService: BillingService,
    private readonly prisma: PrismaService,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly queueService?: QueueService,
  ) {}

  private getWebPublicBaseUrl(): string {
    return (
      process.env.WEB_PUBLIC_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      'https://fulfillio.online'
    ).replace(/\/+$/, '');
  }

  private withResolvedTrackingLink<
    T extends {
      courierProvider?: any;
      trackingCode?: string | null;
      courierTrackingLink?: string | null;
    },
  >(order: T): T {
    if (!order || typeof order !== 'object') return order;
    return {
      ...order,
      courierTrackingLink: buildCourierTrackingLink(
        order.courierProvider,
        order.trackingCode,
        order.courierTrackingLink,
      ),
    };
  }

  private pruneExpiredFallbackCache(now: number) {
    if (this.fallbackCompletedOrders.size <= 200) return;
    for (const [key, entry] of this.fallbackCompletedOrders.entries()) {
      if (entry.expiresAt <= now) {
        this.fallbackCompletedOrders.delete(key);
      }
    }
  }

  /**
   * Customer Fraud & Delivery Ratio Shield
   * Evaluates customer phone strictly from real PostgreSQL order history
   * (delivered vs returned/cancelled), optionally enriched by an external
   * BD Courier Fraud API when BD_COURIER_FRAUD_API_KEY is configured.
   */
  async evaluateCustomerFraudRatio(phone: string): Promise<CustomerFraudReport> {
    const cleanPhone = (phone || '').replace(/\D/g, '').slice(-11);

    // 1. Query real internal historical orders for this customer phone from PostgreSQL
    const [deliveredInternal, cancelledInternal] = cleanPhone
      ? await Promise.all([
          this.orderRepository.countCustomerOrders(cleanPhone, OrderStatus.DELIVERED),
          this.orderRepository.countCustomerOrders(cleanPhone, [
            OrderStatus.RETURNED,
            OrderStatus.CANCELLED,
          ]),
        ])
      : [0, 0];

    let sfDelivered = 0;
    let sfCancelled = 0;
    let pathaoDelivered = 0;
    let pathaoCancelled = 0;
    let redxDelivered = 0;
    let redxCancelled = 0;

    // 2. Optionally enrich with real external BD Courier Fraud API if configured via env
    const externalApiKey = process.env.BD_COURIER_FRAUD_API_KEY?.trim();
    if (externalApiKey && cleanPhone.length >= 10) {
      const rawExternalApiUrl =
        process.env.BD_COURIER_FRAUD_API_URL?.trim() || 'https://bdcourier.com/api/courier-check';
      try {
        const externalApiUrl = assertSafeExternalEndpointUrl(
          rawExternalApiUrl,
          'BD_COURIER_FRAUD_API_URL',
        );
        const res = await fetch(externalApiUrl, {
          method: 'POST',
          redirect: 'error',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${externalApiKey}`,
          },
          body: JSON.stringify({ phone: cleanPhone }),
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
          const data: any = await res.json();
          const courierData = data?.courierData || data?.data || data || {};
          sfDelivered = Math.max(0, Number(courierData?.steadfast?.success_parcel ?? courierData?.steadfast?.delivered ?? 0) || 0);
          sfCancelled = Math.max(0, Number(courierData?.steadfast?.cancelled_parcel ?? courierData?.steadfast?.cancelled ?? 0) || 0);
          pathaoDelivered = Math.max(0, Number(courierData?.pathao?.success_parcel ?? courierData?.pathao?.delivered ?? 0) || 0);
          pathaoCancelled = Math.max(0, Number(courierData?.pathao?.cancelled_parcel ?? courierData?.pathao?.cancelled ?? 0) || 0);
          redxDelivered = Math.max(0, Number(courierData?.redx?.success_parcel ?? courierData?.redx?.delivered ?? 0) || 0);
          redxCancelled = Math.max(0, Number(courierData?.redx?.cancelled_parcel ?? courierData?.redx?.cancelled ?? 0) || 0);
        }
      } catch (err: any) {
        console.warn('[OrderService] External BD Courier Fraud API unavailable, using internal history only:', err?.message || err);
      }
    }

    const deliveredParcels = deliveredInternal + sfDelivered + pathaoDelivered + redxDelivered;
    const cancelledParcels = cancelledInternal + sfCancelled + pathaoCancelled + redxCancelled;
    const totalParcels = deliveredParcels + cancelledParcels;

    // Customers with no historical orders default to SAFE (100%) rather than false-positive fraud holds
    const successRatio =
      totalParcels === 0 ? 100 : Math.round((deliveredParcels / totalParcels) * 100);

    let riskLevel = FraudRiskLevel.SAFE;
    if (totalParcels > 0) {
      if (successRatio < 50) {
        riskLevel = FraudRiskLevel.HIGH_RISK_FRAUD;
      } else if (successRatio < 75) {
        riskLevel = FraudRiskLevel.MODERATE_RISK;
      }
    }

    return {
      phone: cleanPhone,
      totalParcels,
      deliveredParcels,
      cancelledParcels,
      successRatio,
      riskLevel,
      couriers: {
        steadfast: { delivered: sfDelivered, cancelled: sfCancelled },
        pathao: { delivered: pathaoDelivered, cancelled: pathaoCancelled },
        redx: { delivered: redxDelivered, cancelled: redxCancelled },
      },
    };
  }

  private extractMemoBrandingFromLayout(layout: unknown): {
    resellerName?: string;
    phone?: string;
    email?: string;
    address?: string;
    logoUrl?: string;
    note?: string;
  } | null {
    if (!layout || typeof layout !== 'object') return null;
    const raw = layout as Record<string, any>;
    const header =
      raw.header && typeof raw.header === 'object' ? (raw.header as Record<string, any>) : {};
    const footer =
      raw.footer && typeof raw.footer === 'object' ? (raw.footer as Record<string, any>) : {};

    const pickNonEmpty = (...values: unknown[]): string | undefined => {
      for (const val of values) {
        if (typeof val === 'string') {
          const trimmed = val.trim();
          if (trimmed) return trimmed;
        }
      }
      return undefined;
    };

    const logoUrl =
      header.showLogo === false ? undefined : pickNonEmpty(header.logoUrl, raw.logoUrl);
    const resellerName = pickNonEmpty(header.storeName, raw.resellerName);
    const phone = pickNonEmpty(header.phone, raw.phone);
    const email = pickNonEmpty(header.email, raw.email);
    const address = pickNonEmpty(header.address, raw.address);
    const note = pickNonEmpty(raw.note, footer.note, footer.terms, footer.thankYouMessage);

    if (!resellerName && !phone && !email && !address && !logoUrl && !note) {
      return null;
    }

    return {
      ...(resellerName ? { resellerName } : {}),
      ...(phone ? { phone } : {}),
      ...(email ? { email } : {}),
      ...(address ? { address } : {}),
      ...(logoUrl ? { logoUrl } : {}),
      ...(note ? { note } : {}),
    };
  }

  private async enrichOrdersWithMemoBranding<
    T extends { merchantId?: string; memoCode?: string | null },
  >(
    orders: T[],
  ): Promise<
    Array<
      T & {
        memoBranding?: {
          resellerName?: string;
          phone?: string;
          email?: string;
          address?: string;
          logoUrl?: string;
          note?: string;
        };
      }
    >
  > {
    if (!Array.isArray(orders) || orders.length === 0) return orders;
    if (typeof this.prisma?.memoTemplate?.findMany !== 'function') {
      return orders;
    }

    const merchantIds = Array.from(
      new Set(orders.map((o) => o?.merchantId).filter((id): id is string => Boolean(id))),
    );
    if (merchantIds.length === 0) return orders;

    const templates = await this.prisma.memoTemplate
      .findMany({
        where: { merchantId: { in: merchantIds } },
        select: {
          merchantId: true,
          memoCode: true,
          isDefault: true,
          layout: true,
        },
      })
      .catch(() => []);

    if (!Array.isArray(templates) || templates.length === 0) {
      return orders;
    }

    const byMerchantAndCode = new Map<string, (typeof templates)[number]>();
    const defaultByMerchant = new Map<string, (typeof templates)[number]>();
    for (const tpl of templates) {
      if (!tpl?.merchantId) continue;
      if (tpl.memoCode) {
        byMerchantAndCode.set(`${tpl.merchantId}:${tpl.memoCode.trim().toUpperCase()}`, tpl);
      }
      if (tpl.isDefault && !defaultByMerchant.has(tpl.merchantId)) {
        defaultByMerchant.set(tpl.merchantId, tpl);
      }
    }

    return orders.map((order) => {
      if (!order?.merchantId) return order;
      const codeKey = order.memoCode
        ? `${order.merchantId}:${order.memoCode.trim().toUpperCase()}`
        : null;
      const matched =
        (codeKey ? byMerchantAndCode.get(codeKey) : undefined) ||
        defaultByMerchant.get(order.merchantId);
      const memoBranding = matched ? this.extractMemoBrandingFromLayout(matched.layout) : null;
      return memoBranding ? { ...order, memoBranding } : order;
    });
  }

  /**
   * List orders with filtering, pagination, and multi-tenant security
   */
  async listOrders(options: {
    merchantId?: string;
    status?: OrderStatus;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    courier?: string;
    assignedStaffId?: string;
    handledByStaffId?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(options.page || 1));
    const limit = Math.min(500, Math.max(1, Number(options.limit || 20)));
    const offset = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.orderRepository.findManyWithFilters({
        merchantId: options.merchantId,
        status: options.status,
        search: options.search,
        dateFrom: options.dateFrom,
        dateTo: options.dateTo,
        courier: options.courier,
        assignedStaffId: options.assignedStaffId,
        handledByStaffId: options.handledByStaffId,
        limit,
        offset,
      }),
      this.orderRepository.countWithFilters({
        merchantId: options.merchantId,
        status: options.status,
        search: options.search,
        dateFrom: options.dateFrom,
        dateTo: options.dateTo,
        courier: options.courier,
        assignedStaffId: options.assignedStaffId,
        handledByStaffId: options.handledByStaffId,
      }),
    ]);

    const enrichedItems = (await this.enrichOrdersWithMemoBranding(items)).map((o) =>
      this.withResolvedTrackingLink(o),
    );

    return {
      items: enrichedItems,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Get single order by ID
   */
  async getOrderById(id: string, merchantId?: string) {
    const order = await this.orderRepository.findById(id, merchantId);
    if (!order) {
      throw new NotFoundException(`Order with ID '${id}' not found`);
    }
    const [enriched] = await this.enrichOrdersWithMemoBranding([order]);
    return this.withResolvedTrackingLink(enriched);
  }

  private async resolveActor(actor?: {
    userId?: string | null;
    staffId?: string | null;
    staffCode?: string | null;
    name?: string | null;
    role?: string | null;
  }) {
    if (!actor) return null;
    const lookupId = actor.staffId || actor.userId || actor.staffCode;
    if (lookupId) {
      const dbUser = await this.orderRepository.findStaffByIdOrCode(String(lookupId)).catch(() => null);
      if (dbUser) {
        return {
          staffId: dbUser.id,
          staffCode: dbUser.staffCode || actor.staffCode || null,
          staffName: dbUser.name || actor.name || 'Warehouse Staff',
          role: dbUser.role || actor.role || null,
        };
      }
    }
    if (actor.name) {
      return {
        staffId: null,
        staffCode: actor.staffCode || null,
        staffName: actor.name,
        role: actor.role || null,
      };
    }
    return null;
  }

  /**
   * Update order status with strict state-machine validation, reserved stock consumption & staff attribution
   */
  async updateOrderStatus(
    id: string,
    status: OrderStatus,
    merchantId?: string,
    options?: {
      isMemoPrinted?: boolean;
      actor?: {
        userId?: string | null;
        staffId?: string | null;
        staffCode?: string | null;
        name?: string | null;
        role?: string | null;
      };
      notes?: string;
    },
  ) {
    const order = await this.getOrderById(id, merchantId);
    const prevStatus = order.status as OrderStatus;

    if (
      prevStatus === status &&
      options?.isMemoPrinted === undefined &&
      !(
        status === OrderStatus.PENDING &&
        ((order as any).consignmentId || (order as any).trackingCode)
      )
    ) {
      return order;
    }

    const fulfillmentTargetStatuses: OrderStatus[] = [
      OrderStatus.PENDING,
      OrderStatus.ALLOCATED,
      OrderStatus.PICKING,
      OrderStatus.PACKED,
      OrderStatus.DISPATCHED,
      OrderStatus.DELIVERED,
      OrderStatus.PARTIAL_DELIVERED,
    ];

    if (
      (prevStatus === OrderStatus.CANCELLED || prevStatus === OrderStatus.RETURNED) &&
      fulfillmentTargetStatuses.includes(status)
    ) {
      throw new BadRequestException(
        `Invalid status transition: Cannot move terminal order (${prevStatus}) back to '${status}'.`,
      );
    }

    const preDispatchTargetStatuses: OrderStatus[] = [
      OrderStatus.PENDING,
      OrderStatus.ALLOCATED,
      OrderStatus.PICKING,
      OrderStatus.PACKED,
      OrderStatus.ON_HOLD_STOCK,
      OrderStatus.ON_HOLD_FRAUD,
    ];
    const postDispatchSourceStatuses: OrderStatus[] = [
      OrderStatus.DISPATCHED,
      OrderStatus.DELIVERED,
      OrderStatus.PARTIAL_DELIVERED,
    ];

    if (postDispatchSourceStatuses.includes(prevStatus) && preDispatchTargetStatuses.includes(status)) {
      throw new BadRequestException(
        `Invalid status transition: Cannot move already dispatched/delivered order (${prevStatus}) backward to '${status}'.`,
      );
    }

    if (
      prevStatus === OrderStatus.ON_HOLD_FRAUD &&
      [OrderStatus.DISPATCHED, OrderStatus.DELIVERED, OrderStatus.PARTIAL_DELIVERED].includes(status)
    ) {
      throw new BadRequestException(
        `Invalid status transition: Order is ON_HOLD_FRAUD and must be cleared to ALLOCATED before '${status}'.`,
      );
    }

    if (
      prevStatus === OrderStatus.PENDING &&
      [
        OrderStatus.PICKING,
        OrderStatus.PACKED,
        OrderStatus.DISPATCHED,
        OrderStatus.DELIVERED,
        OrderStatus.PARTIAL_DELIVERED,
      ].includes(status)
    ) {
      throw new BadRequestException(
        `Invalid status transition: Order is PENDING (unreserved) and cannot jump directly to '${status}'. Reserve stock by moving to ALLOCATED first.`,
      );
    }

    if (
      prevStatus === OrderStatus.ON_HOLD_STOCK &&
      [
        OrderStatus.PICKING,
        OrderStatus.PACKED,
        OrderStatus.DISPATCHED,
        OrderStatus.DELIVERED,
        OrderStatus.PARTIAL_DELIVERED,
      ].includes(status)
    ) {
      throw new BadRequestException(
        `Invalid status transition: Order is ON_HOLD_STOCK (unreserved) and cannot jump directly to '${status}'. Reserve stock by moving to ALLOCATED first.`,
      );
    }

    // Moving PENDING or ON_HOLD_STOCK -> ALLOCATED must atomically reserve physical stock first
    if (
      (prevStatus === OrderStatus.ON_HOLD_STOCK || prevStatus === OrderStatus.PENDING) &&
      status === OrderStatus.ALLOCATED
    ) {
      const itemsToReserve = (order.items || [])
        .filter((it: any) => Boolean(it?.variantId))
        .map((it: any) => ({
          variantId: String(it.variantId),
          quantity: Math.max(1, Number(it.quantity) || 1),
        }));
      if (
        itemsToReserve.length > 0 &&
        typeof (this.inventoryService as any)?.reserveStockForOrder === 'function'
      ) {
        await this.inventoryService.reserveStockForOrder(itemsToReserve, order.merchantId, order.id);
      }
    }

    if (status === OrderStatus.PENDING) {
      return this.revertOrderToPending(
        order.id,
        options?.notes,
        merchantId,
        options?.actor,
      );
    }

    if (status === OrderStatus.CANCELLED) {
      return this.cancelOrder(
        order.id,
        options?.notes || 'Cancelled from status update',
        merchantId,
        options?.actor,
      );
    }

    const resolvedActor = await this.resolveActor(options?.actor);
    const now = new Date();

    const prePackStatuses: OrderStatus[] = [
      OrderStatus.PENDING,
      OrderStatus.ON_HOLD_STOCK,
      OrderStatus.ON_HOLD_FRAUD,
      OrderStatus.ALLOCATED,
      OrderStatus.PICKING,
    ];
    if (
      status === OrderStatus.PACKED &&
      prevStatus !== OrderStatus.PACKED &&
      prePackStatuses.includes(prevStatus)
    ) {
      const orderItems = Array.isArray((order as any).items) ? (order as any).items : [];
      if (orderItems.length > 1) {
        const pickedCount = orderItems.filter((item: any) => item?.isPicked === true).length;
        const totalCount = orderItems.length;
        const remainingCount = totalCount - pickedCount;
        if (remainingCount > 0) {
          throw new BadRequestException(
            `All items must be picked before moving this order to Pack (${pickedCount}/${totalCount} picked, ${remainingCount} remaining).`,
          );
        }
      } else if (orderItems.length === 1) {
        const singleItem = orderItems[0];
        if (
          singleItem &&
          singleItem.isPicked !== true &&
          singleItem.id &&
          typeof (this.orderRepository as any)?.updateOrderItemPickStatus === 'function'
        ) {
          await this.orderRepository.updateOrderItemPickStatus(order.id, singleItem.id, {
            isPicked: true,
            pickedAt: now,
            pickedByStaffId: resolvedActor?.staffId ?? null,
            pickedByStaffName: resolvedActor?.staffName ?? null,
          });
        }
      }
    }

    const extraData: Record<string, any> = {};
    let activityAction = `STATUS_${status}`;

    if (resolvedActor) {
      if (resolvedActor.staffId) {
        extraData.lastHandledByStaffId = resolvedActor.staffId;
        // Auto-assign to acting warehouse staff if order was previously unassigned
        if (
          !(order as any).assignedStaffId &&
          (resolvedActor.role === 'WAREHOUSE_OPERATOR' || resolvedActor.role === 'COURIER_AGENT')
        ) {
          extraData.assignedStaffId = resolvedActor.staffId;
          extraData.assignedAt = now;
          extraData.assignedByName = resolvedActor.staffName;
        }
      }
      extraData.lastHandledAt = now;

      if (options?.isMemoPrinted) {
        extraData.packedByStaffId = resolvedActor.staffId;
        extraData.packedByStaffName = resolvedActor.staffName;
        extraData.packedAt = now;
        activityAction = 'PACKED_AND_PRINTED';
      } else if (status === OrderStatus.PACKED && (order as any).pickedByStaffName) {
        extraData.packedByStaffId = resolvedActor.staffId;
        extraData.packedByStaffName = resolvedActor.staffName;
        extraData.packedAt = now;
        activityAction = 'PACKED_AND_PRINTED';
      } else if (
        status === OrderStatus.PICKING ||
        (status === OrderStatus.PACKED &&
          [OrderStatus.ALLOCATED, OrderStatus.PICKING].includes(prevStatus))
      ) {
        extraData.pickedByStaffId = resolvedActor.staffId;
        extraData.pickedByStaffName = resolvedActor.staffName;
        extraData.pickedAt = now;
        activityAction = 'PICKED';
      } else if (status === OrderStatus.ON_HOLD_STOCK || status === OrderStatus.ON_HOLD_FRAUD) {
        activityAction = 'PUT_ON_HOLD';
      } else if (
        status === OrderStatus.ALLOCATED &&
        (prevStatus === OrderStatus.ON_HOLD_STOCK ||
          prevStatus === OrderStatus.ON_HOLD_FRAUD ||
          prevStatus === OrderStatus.PENDING)
      ) {
        activityAction = prevStatus === OrderStatus.PENDING ? 'ALLOCATED' : 'RESUMED_PICK';
      } else if (status === OrderStatus.DISPATCHED) {
        extraData.dispatchedByStaffId = resolvedActor.staffId;
        extraData.dispatchedByStaffName = resolvedActor.staffName;
        extraData.dispatchedAt = now;
        activityAction = 'HANDED_OVER';
      } else if (status === OrderStatus.DELIVERED && !(order as any).dispatchedByStaffName) {
        extraData.dispatchedByStaffId = resolvedActor.staffId;
        extraData.dispatchedByStaffName = resolvedActor.staffName;
        extraData.dispatchedAt = now;
        activityAction = 'HANDED_OVER';
      }
    }

    const updated = await this.orderRepository.updateStatus(order.id, status, {
      isMemoPrinted: options?.isMemoPrinted,
      extraData,
    });

    if (resolvedActor) {
      await this.orderRepository
        .recordStaffActivity({
          orderId: order.id,
          staffId: resolvedActor.staffId,
          staffCode: resolvedActor.staffCode,
          staffName: resolvedActor.staffName,
          action: activityAction,
          fromStage: prevStatus,
          toStage: status,
          notes: options?.notes || null,
        })
        .catch(() => {});
    }

    const preDispatchReservedStatuses: OrderStatus[] = [
      OrderStatus.ALLOCATED,
      OrderStatus.PICKING,
      OrderStatus.PACKED,
      OrderStatus.ON_HOLD_FRAUD,
    ];
    const postDispatchStatuses: OrderStatus[] = [
      OrderStatus.DISPATCHED,
      OrderStatus.DELIVERED,
      OrderStatus.PARTIAL_DELIVERED,
    ];

    if (preDispatchReservedStatuses.includes(prevStatus) && postDispatchStatuses.includes(status)) {
      const reserveConsumeItems = (order.items || [])
        .filter((it: any) => Boolean(it?.variantId))
        .map((it: any) => ({
          variantId: String(it.variantId),
          quantity: Math.max(1, Number(it.quantity) || 1),
        }));

      if (
        reserveConsumeItems.length > 0 &&
        typeof (this.inventoryService as any)?.consumeReservedStockForOrder === 'function'
      ) {
        try {
          await this.inventoryService.consumeReservedStockForOrder(
            reserveConsumeItems,
            order.merchantId,
            order.id,
          );
        } catch (err: any) {
          console.warn('[OrderService] Reserved stock consumption notice:', err?.message || err);
        }
      }
    }

    try {
      if (status === OrderStatus.DELIVERED || status === OrderStatus.PARTIAL_DELIVERED) {
        await this.billingService.recordCompletedOrderEarning(updated.id);
      } else if (status === OrderStatus.RETURNED) {
        await this.billingService.reverseOrderEarning(
          updated.id,
          'Customer returned product — earning refunded',
        );
      }
    } catch (err: any) {
      console.warn('[OrderService] Billing earning sync notice:', err?.message || err);
    }

    if (
      status === OrderStatus.DISPATCHED &&
      prevStatus !== OrderStatus.DISPATCHED &&
      this.queueService
    ) {
      const trackingCode = (updated as any).trackingCode ?? (order as any).trackingCode ?? null;
      const courierProvider =
        (updated as any).courierProvider ?? (order as any).courierProvider ?? null;
      const trackingLink = buildCourierTrackingLink(
        courierProvider,
        trackingCode,
        (updated as any).courierTrackingLink ?? (order as any).courierTrackingLink ?? null,
      );
      const fulfillioTrackingUrl = buildFulfillioTrackingUrl(
        trackingCode,
        this.getWebPublicBaseUrl(),
      );

      try {
        await this.queueService.enqueueWebhook(
          (updated as any).merchantId ?? order.merchantId,
          'order.dispatched',
          {
            orderId: updated.id,
            externalOrderId:
              (updated as any).externalOrderId ?? (order as any).externalOrderId ?? null,
            status: updated.status,
            courierProvider,
            courierDeliveryStatus:
              (updated as any).courierDeliveryStatus ??
              (order as any).courierDeliveryStatus ??
              null,
            consignmentId: (updated as any).consignmentId ?? (order as any).consignmentId ?? null,
            trackingCode,
            trackingLink,
            courierTrackingLink: trackingLink,
            fulfillioTrackingUrl,
            codAmount: Number(
              (updated as any).codAmount ??
                (updated as any).totalAmount ??
                (order as any).codAmount ??
                (order as any).totalAmount ??
                0,
            ),
            updatedAt: new Date().toISOString(),
          },
        );
      } catch (err: any) {
        console.warn('[OrderService] Dispatch webhook enqueue notice:', err?.message || err);
      }
    }

    return updated;
  }

  private buildPickSummary(items?: any[]) {
    const list = Array.isArray(items) ? items : [];
    const totalItems = list.length;
    const totalUnits = list.reduce(
      (sum, item) => sum + Math.max(1, Number(item?.quantity) || 1),
      0,
    );
    const pickedItems = list.filter((item) => item?.isPicked === true).length;
    const remainingItems = Math.max(0, totalItems - pickedItems);
    const isSingleItem = totalItems === 1;
    const allPicked = totalItems > 0 && remainingItems === 0;
    return {
      totalItems,
      totalUnits,
      pickedItems,
      remainingItems,
      isSingleItem,
      allPicked,
    };
  }

  /**
   * Mark or unmark an individual order line item as picked during warehouse picking
   */
  async pickOrderItem(
    orderId: string,
    itemId: string,
    isPicked: boolean = true,
    options?: {
      actor?: {
        userId?: string | null;
        staffId?: string | null;
        staffCode?: string | null;
        name?: string | null;
        role?: string | null;
      };
    },
  ) {
    const order = await this.orderRepository.findById(orderId);
    if (!order) {
      throw new NotFoundException(`Order '${orderId}' not found.`);
    }

    const orderItems = Array.isArray((order as any).items) ? (order as any).items : [];
    const targetItem = orderItems.find((item: any) => item?.id === itemId);
    if (!targetItem) {
      throw new NotFoundException(
        `Order item '${itemId}' not found on order '${order.externalOrderId || order.id}'.`,
      );
    }

    const blockedStatuses: OrderStatus[] = [
      OrderStatus.DISPATCHED,
      OrderStatus.DELIVERED,
      OrderStatus.PARTIAL_DELIVERED,
      OrderStatus.CANCELLED,
      OrderStatus.RETURNED,
    ];
    if (blockedStatuses.includes(order.status as OrderStatus)) {
      throw new BadRequestException(
        `Cannot update item picking status for order '${order.externalOrderId || order.id}' in status '${order.status}'.`,
      );
    }

    const resolvedActor = await this.resolveActor(options?.actor);
    const picked = isPicked !== false;
    const now = new Date();

    await this.orderRepository.updateOrderItemPickStatus(order.id, targetItem.id, {
      isPicked: picked,
      pickedAt: picked ? now : null,
      pickedByStaffId: picked ? resolvedActor?.staffId ?? null : null,
      pickedByStaffName: picked ? resolvedActor?.staffName ?? null : null,
    });

    const itemTitle =
      targetItem.productTitle || targetItem.variant?.product?.title || 'Order Item';
    const itemSku = targetItem.sku || targetItem.variant?.sku || null;
    const itemDescriptor = itemSku ? `${itemTitle} (${itemSku})` : itemTitle;
    const qty = Math.max(1, Number(targetItem.quantity) || 1);
    const activityNotes = picked
      ? `Picked item: ${itemDescriptor} x${qty}`
      : `Unpicked item: ${itemDescriptor} x${qty}`;

    if (typeof (this.orderRepository as any)?.recordStaffActivity === 'function') {
      await this.orderRepository
        .recordStaffActivity({
          orderId: order.id,
          staffId: resolvedActor?.staffId || null,
          staffCode: resolvedActor?.staffCode || null,
          staffName: resolvedActor?.staffName || 'Warehouse Staff',
          action: picked ? 'ITEM_PICKED' : 'ITEM_UNPICKED',
          fromStage: order.status,
          toStage: order.status,
          notes: activityNotes,
        })
        .catch(() => {});
    }

    const updatedOrder = await this.getOrderById(order.id);
    return {
      ...updatedOrder,
      pickSummary: this.buildPickSummary((updatedOrder as any).items),
    };
  }

  /**
   * Verify an order item barcode at packing station
   */
  async verifyOrderItem(orderId: string, itemId: string, isVerified: boolean = true) {
    const order = await this.orderRepository.findById(orderId);
    if (!order) {
      throw new NotFoundException(`Order '${orderId}' not found.`);
    }

    await this.orderRepository.verifyOrderItem(orderId, itemId, isVerified);
    return { success: true, orderId, itemId, isVerified };
  }

  /**
   * Helper to resolve Merchant entity from ID, merchantCode, or email.
   * Fails closed when identifier is missing or not found (no silent MC-101 fallback).
   */
  async resolveMerchant(identifier?: string) {
    const clean = (identifier || '').trim();
    if (!clean) {
      throw new ForbiddenException('Merchant identity is required.');
    }

    const found = await this.prisma.merchant.findFirst({
      where: {
        OR: [
          { id: clean },
          { merchantCode: clean.toUpperCase() },
          { email: clean.toLowerCase() },
        ],
      },
    });
    if (found) return found;
    throw new NotFoundException(`Merchant '${clean}' not found.`);
  }

  /**
   * Fail closed when a requested variant cannot be resolved for this merchant.
   * Never fall back to an arbitrary variant from another merchant or an unrelated product.
   */
  async getOrCreateFallbackVariant(merchantId: string, sku?: string, title?: string): Promise<string> {
    const label = [title, sku].filter(Boolean).join(' / ') || 'Unknown item';
    throw new BadRequestException(
      `Product variant "${label}" could not be resolved for merchant '${merchantId}'. Please select a valid product variant from your catalog.`,
    );
  }

  private round2(val: number): number {
    return Math.round((Number(val) || 0) * 100) / 100;
  }

  /**
   * Ingest an order from Merchant Portal, WooCommerce, Shopify, or REST API
   * Stores order directly in PostgreSQL database (orders and order_items tables)
   */
  async createOrder(
    rawMerchant: string,
    payload: {
      merchantId?: string;
      merchantCode?: string;
      idempotencyKey?: string;
      externalOrderId?: string;
      customerName: string;
      customerPhone: string;
      customerAddress: string;
      city?: string;
      notes?: string;
      personalNote?: string;
      courierNote?: string;
      memoCode?: string;
      courierProvider?: string;
      totalAmount?: number;
      codAmount?: number;
      subtotal?: number;
      deliveryFee?: number;
      discount?: number;
      advancePayment?: number;
      paymentMethod?: string;
      paymentStatus?: string;
      advancePaymentMethod?: string;
      advanceTrxId?: string;
      timeline?: any;
      allowBackorder?: boolean;
      items: Array<{
        variantId?: string | null;
        productId?: string | null;
        sku?: string | null;
        title?: string | null;
        productTitle?: string | null;
        variantLabel?: string | null;
        variant?: string | null;
        quantity: number;
        unitPrice?: number;
      }>;
    },
  ) {
    if (!payload.items || payload.items.length === 0) {
      throw new BadRequestException('Order must contain at least one item.');
    }

    if (!payload.memoCode || !payload.memoCode.trim()) {
      throw new BadRequestException('Order must have a valid custom memo template (memoCode is required).');
    }

    const merchantScopeKey = String(
      rawMerchant || payload.merchantId || payload.merchantCode || 'DEFAULT',
    )
      .trim()
      .toUpperCase();
    const rawIdemKey = payload.idempotencyKey?.trim();
    const rawExtOrderId = payload.externalOrderId?.trim();
    const dedupeKey = rawIdemKey
      ? `idem:${merchantScopeKey}:${rawIdemKey}`
      : rawExtOrderId
        ? `ext:${merchantScopeKey}:${rawExtOrderId}`
        : null;

    if (!dedupeKey) {
      return this.executeCreateOrder(rawMerchant, payload);
    }

    // 1. Primary path: Redis-backed distributed idempotency (survives restarts & multi-instance)
    const resultKey = `order:idem:result:${dedupeKey}`;
    const lockKey = `order:idem:lock:${dedupeKey}`;

    if (this.redis?.isAvailable()) {
      const cachedRaw = await this.redis.get(resultKey);
      if (cachedRaw) {
        try {
          return JSON.parse(cachedRaw);
        } catch {
          // Malformed entry; ignore and proceed
        }
      }

      const lockAcquired = await this.redis.setNx(
        lockKey,
        '1',
        OrderService.IDEMPOTENCY_LOCK_TTL_MS,
      );

      if (lockAcquired === true) {
        try {
          const created = await this.executeCreateOrder(rawMerchant, payload);
          await this.redis.set(
            resultKey,
            JSON.stringify(created),
            OrderService.IDEMPOTENCY_TTL_MS,
          );
          return created;
        } finally {
          await this.redis.del(lockKey);
        }
      }

      if (lockAcquired === false) {
        // Another request/instance holds the idempotency lock; poll briefly for completed result
        const maxWaitMs = 5_000;
        const pollIntervalMs = 25;
        const deadline = Date.now() + maxWaitMs;
        while (Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
          const completedRaw = await this.redis.get(resultKey);
          if (completedRaw) {
            try {
              return JSON.parse(completedRaw);
            } catch {
              break;
            }
          }
          const stillLocked = await this.redis.get(lockKey);
          if (!stillLocked) {
            // Original holder finished without writing a result (likely errored); break to retry or fail
            break;
          }
        }

        // Re-check once more before failing
        const finalRaw = await this.redis.get(resultKey);
        if (finalRaw) {
          try {
            return JSON.parse(finalRaw);
          } catch {
            // ignore
          }
        }
        throw new ConflictException(
          'An identical order request is currently being processed. Please retry shortly.',
        );
      }
      // If lockAcquired === null, Redis became unreachable mid-call; fall through to graceful local fallback
    }

    // 2. Graceful local fallback when Redis is temporarily unreachable
    const now = Date.now();
    const cached = this.fallbackCompletedOrders.get(dedupeKey);
    if (cached) {
      if (cached.expiresAt > now) {
        return cached.order;
      }
      this.fallbackCompletedOrders.delete(dedupeKey);
    }

    const inFlight = this.fallbackInFlightOrders.get(dedupeKey);
    if (inFlight) {
      return inFlight;
    }

    const execution = this.executeCreateOrder(rawMerchant, payload);
    this.fallbackInFlightOrders.set(dedupeKey, execution);
    try {
      const created = await execution;
      const doneAt = Date.now();
      this.pruneExpiredFallbackCache(doneAt);
      this.fallbackCompletedOrders.set(dedupeKey, {
        order: created,
        expiresAt: doneAt + OrderService.IDEMPOTENCY_TTL_MS,
      });
      return created;
    } finally {
      this.fallbackInFlightOrders.delete(dedupeKey);
    }
  }

  private async executeCreateOrder(
    rawMerchant: string,
    payload: {
      merchantId?: string;
      merchantCode?: string;
      idempotencyKey?: string;
      externalOrderId?: string;
      customerName: string;
      customerPhone: string;
      customerAddress: string;
      city?: string;
      notes?: string;
      personalNote?: string;
      courierNote?: string;
      memoCode?: string;
      courierProvider?: string;
      totalAmount?: number;
      codAmount?: number;
      subtotal?: number;
      deliveryFee?: number;
      discount?: number;
      advancePayment?: number;
      paymentMethod?: string;
      paymentStatus?: string;
      advancePaymentMethod?: string;
      advanceTrxId?: string;
      timeline?: any;
      allowBackorder?: boolean;
      items: Array<{
        variantId?: string | null;
        productId?: string | null;
        sku?: string | null;
        title?: string | null;
        productTitle?: string | null;
        variantLabel?: string | null;
        variant?: string | null;
        quantity: number;
        unitPrice?: number;
      }>;
    },
  ) {
    // 1 & 2. Resolve merchant entity and evaluate customer fraud ratio in parallel
    const cleanPhone = (payload.customerPhone || '01700000000').trim();
    const [merchant, fraudReport] = await Promise.all([
      this.resolveMerchant(rawMerchant || payload.merchantId || payload.merchantCode),
      this.evaluateCustomerFraudRatio(cleanPhone),
    ]);
    const merchantId = merchant.id;

    // Duplicate protection across retries / restarts for identical recent externalOrderId
    const trimmedExtId = payload.externalOrderId?.trim();
    if (trimmedExtId && typeof this.prisma.order?.findFirst === 'function') {
      const recentCutoff = new Date(Date.now() - OrderService.IDEMPOTENCY_TTL_MS);
      const existingRecentOrder = await this.prisma.order
        .findFirst({
          where: {
            merchantId,
            externalOrderId: trimmedExtId,
            createdAt: { gte: recentCutoff },
          },
          include: {
            items: {
              include: {
                variant: {
                  include: {
                    product: true,
                  },
                },
              },
            },
          },
        })
        .catch(() => null);
      if (existingRecentOrder) {
        return {
          ...existingRecentOrder,
          fraudReport,
        };
      }
    }

    // 3. Resolve items & attempt stock reservation
    let targetStatus: OrderStatus =
      fraudReport.riskLevel === FraudRiskLevel.HIGH_RISK_FRAUD
        ? OrderStatus.ON_HOLD_FRAUD
        : OrderStatus.ALLOCATED;

    const itemsToReserve: Array<{ variantId: string; quantity: number }> = [];

    const formattedItems = await Promise.all(
      payload.items.map(async (item) => {
        let resolvedVariantId: string | null = null;
        let resolvedSku = item.sku || null;
        let resolvedTitle = item.title || item.productTitle || null;
        let resolvedLabel = item.variantLabel || item.variant || null;
        let resolvedBasePrice = 0;
        let resolvedProduct: any = null;

        // Try lookup by exact variantId or variant SKU scoped strictly to this merchant
        if (item.variantId) {
          try {
            const v = await this.prisma.productVariant.findFirst({
              where: {
                product: { merchantId },
                OR: [
                  { id: item.variantId },
                  { sku: item.variantId },
                ],
              },
              include: { product: true },
            });
            if (v) {
              resolvedVariantId = v.id;
              resolvedSku = resolvedSku || v.sku;
              resolvedTitle = resolvedTitle || v.product?.title || v.title;
              resolvedLabel = resolvedLabel || v.title;
              resolvedBasePrice = Number(v.price) || 0;
              resolvedProduct = v.product || null;
            }
          } catch {}
        }

        // Try lookup by exact variant SKU scoped strictly to this merchant (defer baseSku lookup to Step C so variantLabel selects the exact color/size)
        if (!resolvedVariantId && item.sku) {
          try {
            const v = await this.prisma.productVariant.findFirst({
              where: {
                sku: item.sku,
                product: { merchantId },
              },
              include: { product: true },
            });
            if (v) {
              resolvedVariantId = v.id;
              resolvedSku = resolvedSku || v.sku;
              resolvedTitle = resolvedTitle || v.product?.title || v.title;
              resolvedLabel = resolvedLabel || v.title;
              resolvedBasePrice = Number(v.price) || 0;
              resolvedProduct = v.product || null;
            }
          } catch {}
        }

        // Try lookup by productId / baseSku / fallback variantId as productId, scoped strictly to this merchant
        const lookupProductRef = item.productId || item.variantId || item.sku;
        if (!resolvedVariantId && lookupProductRef) {
          try {
            const whereClause = {
              product: { merchantId },
              OR: [
                { productId: lookupProductRef },
                { product: { id: lookupProductRef, merchantId } },
                { product: { baseSku: lookupProductRef, merchantId } },
              ],
            };
            let v: any = null;
            if (typeof this.prisma.productVariant?.findMany === 'function') {
              const candidates = await this.prisma.productVariant.findMany({
                where: whereClause,
                include: { product: true },
              });
              if (candidates.length === 1) {
                v = candidates[0];
              } else if (candidates.length > 1) {
                const rawLabel = String((item as any).variantLabel || (item as any).variant || '').trim();
                const rawColor = String((item as any).color || '').trim();
                const rawSize = String((item as any).size || '').trim();
                const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
                const isGenericSize = (s: string) =>
                  ['', 'standard', 'free size', 'free', 'default', 'one size', 'n/a'].includes(
                    s.toLowerCase().trim(),
                  );
                const labelParts = rawLabel
                  .split(/[·•\/|,]+|\s+-\s+/)
                  .map((p) => p.trim())
                  .filter(Boolean);
                const targetColor = (rawColor || labelParts[0] || '').toLowerCase();
                const targetSize = (rawSize || labelParts[1] || '').toLowerCase();
                const normLabel = norm(rawLabel);

                let bestCandidate = candidates[0];
                let bestScore = -Infinity;
                for (const cand of candidates) {
                  const attrs =
                    cand.attributes && typeof cand.attributes === 'object'
                      ? (cand.attributes as any)
                      : {};
                  const candColor = String(attrs.color || '').trim().toLowerCase();
                  const candSize = String(attrs.size || '').trim().toLowerCase();
                  const candTitle = String(cand.title || '').trim().toLowerCase();
                  const normTitle = norm(candTitle);
                  let score = 0;

                  if (normLabel && normTitle && normTitle === normLabel) {
                    score += 100;
                  }
                  if (targetColor) {
                    if (candColor && candColor === targetColor) {
                      score += 50;
                    } else if (candTitle && (candTitle === targetColor || normTitle.split(' ').includes(norm(targetColor)) || candTitle.includes(targetColor))) {
                      score += 30;
                    } else if (candColor && candColor !== targetColor) {
                      score -= 50;
                    }
                  }
                  if (targetSize) {
                    if (candSize && candSize === targetSize) {
                      score += 40;
                    } else if (isGenericSize(targetSize) && (!candSize || isGenericSize(candSize))) {
                      score += 20;
                    } else if (candTitle && candTitle.includes(targetSize)) {
                      score += 20;
                    } else if (candSize && !isGenericSize(targetSize) && candSize !== targetSize) {
                      score -= 20;
                    }
                  }
                  if (score > bestScore) {
                    bestScore = score;
                    bestCandidate = cand;
                  }
                }
                v = bestCandidate;
              }
            } else {
              v = await this.prisma.productVariant.findFirst({
                where: whereClause,
                include: { product: true },
              });
            }
            if (v) {
              resolvedVariantId = v.id;
              resolvedSku = resolvedSku || v.sku;
              resolvedTitle = resolvedTitle || v.product?.title || v.title;
              resolvedLabel = resolvedLabel || v.title;
              resolvedBasePrice = Number(v.price) || 0;
              resolvedProduct = v.product || null;
            }
          } catch {}
        }

        if (resolvedProduct) {
          if (resolvedProduct.isSuspended) {
            throw new BadRequestException(
              `Product '${resolvedProduct.title || resolvedSku}' is suspended and cannot be ordered.`,
            );
          }
          const prodStatus = String(resolvedProduct.status || '').trim().toUpperCase();
          if (prodStatus === 'DRAFT' || prodStatus === 'REJECTED') {
            throw new BadRequestException(
              `Product '${resolvedProduct.title || resolvedSku}' is in '${prodStatus}' status and cannot be ordered.`,
            );
          }
        }

        // Guarantee a valid variantId for database foreign key constraint
        if (!resolvedVariantId) {
          resolvedVariantId = await this.getOrCreateFallbackVariant(
            merchantId,
            item.sku || undefined,
            item.title || item.productTitle || undefined,
          );
        }

        if (resolvedVariantId) {
          itemsToReserve.push({
            variantId: resolvedVariantId,
            quantity: Math.max(1, Number(item.quantity) || 1),
          });
        }

        // Resolve custom order selling price (falls back to declared variant price if omitted or 0)
        let resolvedUnitPrice = this.round2(resolvedBasePrice);
        if (
          item.unitPrice !== undefined &&
          item.unitPrice !== null &&
          String(item.unitPrice).trim() !== ''
        ) {
          const parsedPrice = Number(item.unitPrice);
          if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
            throw new BadRequestException(
              'Product selling price must be a valid non-negative number.',
            );
          }
          resolvedUnitPrice =
            parsedPrice > 0 ? this.round2(parsedPrice) : this.round2(resolvedBasePrice);
        }

        return {
          variantId: resolvedVariantId,
          sku: resolvedSku || 'SKU-STANDARD',
          productTitle: resolvedTitle || 'Product',
          variantLabel: resolvedLabel || 'Standard',
          quantity: Math.max(1, Number(item.quantity) || 1),
          unitPrice: resolvedUnitPrice,
        };
      }),
    );

    const aggregatedReserveMap = new Map<string, number>();
    for (const rItem of itemsToReserve) {
      if (!rItem?.variantId) continue;
      aggregatedReserveMap.set(
        rItem.variantId,
        (aggregatedReserveMap.get(rItem.variantId) || 0) + (Number(rItem.quantity) || 0),
      );
    }
    const mergedItemsToReserve = Array.from(aggregatedReserveMap.entries()).map(
      ([variantId, quantity]) => ({ variantId, quantity }),
    );

    // 4. Derive authoritative order totals from item selling prices + delivery - discount
    const computedItemsSubtotal = this.round2(
      formattedItems.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0),
    );
    const deliveryFee = this.round2(Math.max(0, Number(payload.deliveryFee) || 0));
    const discount = this.round2(Math.max(0, Number(payload.discount) || 0));
    const advancePayment = this.round2(Math.max(0, Number(payload.advancePayment) || 0));

    const subtotal =
      computedItemsSubtotal > 0
        ? computedItemsSubtotal
        : this.round2(
            Math.max(
              0,
              isNaN(Number(payload.subtotal))
                ? Number(payload.totalAmount) || 0
                : Number(payload.subtotal),
            ),
          );
    const totalAmount =
      computedItemsSubtotal > 0
        ? this.round2(Math.max(0, subtotal + deliveryFee - discount))
        : this.round2(Math.max(0, Number(payload.totalAmount) || 0));
    const codAmount =
      computedItemsSubtotal > 0
        ? this.round2(Math.max(0, totalAmount - advancePayment))
        : this.round2(
            Math.max(
              0,
              isNaN(Number(payload.codAmount))
                ? Math.max(0, totalAmount - advancePayment)
                : Number(payload.codAmount),
            ),
          );

    const defaultPaymentStatus =
      codAmount === 0 ? 'Paid' : advancePayment > 0 ? 'Partial' : 'Unpaid';
    const defaultPaymentMethod =
      codAmount === 0
        ? payload.advancePaymentMethod
          ? `${payload.advancePaymentMethod} (100% Advance)`
          : 'Full Paid'
        : advancePayment > 0
          ? `Partial (${payload.advancePaymentMethod || 'Advance'} + COD)`
          : 'Cash on Delivery';

    const orderInsertPayload = {
      merchantId,
      externalOrderId: payload.externalOrderId,
      customerName: payload.customerName || 'Customer',
      customerPhone: cleanPhone,
      customerAddress: payload.customerAddress || 'Address',
      city: payload.city || 'Dhaka',
      notes: payload.notes?.trim() || undefined,
      personalNote: payload.personalNote?.trim() || undefined,
      courierNote: payload.courierNote?.trim() || undefined,
      memoCode: payload.memoCode.trim().toUpperCase(),
      courierProvider: payload.courierProvider || undefined,
      customerRiskScore: fraudReport.successRatio,
      customerRiskLevel: fraudReport.riskLevel,
      totalAmount,
      codAmount,
      subtotal,
      deliveryFee,
      discount,
      advancePayment,
      paymentMethod: payload.paymentMethod || defaultPaymentMethod,
      paymentStatus: payload.paymentStatus || defaultPaymentStatus,
      advancePaymentMethod: payload.advancePaymentMethod,
      advanceTrxId: payload.advanceTrxId,
      timeline: payload.timeline,
      items: formattedItems,
    };

    // 5. Execute atomic stock reservation (SELECT ... FOR UPDATE) + order insert inside ONE prisma.$transaction()
    const runAtomicOrderCreate = async (tx: any) => {
      if (mergedItemsToReserve.length > 0) {
        try {
          await this.inventoryService.reserveStockForOrder(
            mergedItemsToReserve,
            merchantId,
            payload.externalOrderId,
            tx,
          );
        } catch (reserveErr: any) {
          if (reserveErr && typeof reserveErr === 'object') {
            reserveErr.__isStockReservationError = true;
          }
          throw reserveErr;
        }
      }

      const createdOrder = await this.orderRepository.createOrderWithItems(
        {
          ...orderInsertPayload,
          status: targetStatus,
        },
        tx,
      );

      if (
        !payload.externalOrderId &&
        createdOrder?.id &&
        mergedItemsToReserve.length > 0 &&
        typeof tx?.inventoryAuditLog?.updateMany === 'function'
      ) {
        await tx.inventoryAuditLog
          .updateMany({
            where: {
              merchantId,
              reason: StockMovementReason.ORDER_RESERVED,
              referenceId: null,
              variantId: { in: mergedItemsToReserve.map((i) => i.variantId) },
              createdAt: { gte: new Date(Date.now() - 10_000) },
            },
            data: { referenceId: createdOrder.id },
          })
          .catch(() => {});
      }

      return createdOrder;
    };

    let order: any;
    try {
      if (typeof (this.prisma as any).$transaction === 'function') {
        order = await this.prisma.$transaction(async (tx) => runAtomicOrderCreate(tx));
      } else {
        order = await runAtomicOrderCreate(undefined);
      }
    } catch (err: any) {
      if (err?.__isStockReservationError && (payload.allowBackorder ?? true)) {
        // Transaction rolled back any partial reservations; persist order as ON_HOLD_STOCK with zero stock reserved
        targetStatus = OrderStatus.ON_HOLD_STOCK;
        order = await this.orderRepository.createOrderWithItems({
          ...orderInsertPayload,
          status: targetStatus,
        });
      } else {
        throw err;
      }
    }

    return {
      ...order,
      fraudReport,
    };
  }

  /**
   * Bulk CSV / Excel Order Import for high-volume Merchants & Resellers
   */
  async bulkCreateOrders(
    merchantId: string,
    ordersPayload: Array<{
      externalOrderId?: string;
      customerName: string;
      customerPhone: string;
      customerAddress: string;
      city?: string;
      notes?: string;
      personalNote?: string;
      courierNote?: string;
      memoCode?: string;
      courierProvider?: string;
      totalAmount?: number;
      codAmount?: number;
      items: Array<{ variantId: string; quantity: number; unitPrice?: number }>;
    }>,
  ) {
    const results: Array<{ success: boolean; customerName: string; orderId?: string; error?: string }> = [];

    for (const row of ordersPayload) {
      try {
        const created = await this.createOrder(merchantId, {
          ...row,
          allowBackorder: true,
        });
        results.push({
          success: true,
          customerName: row.customerName,
          orderId: created.id,
        });
      } catch (err: any) {
        results.push({
          success: false,
          customerName: row.customerName,
          error: err.message,
        });
      }
    }

    return {
      totalSubmitted: ordersPayload.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  }

  /**
   * Lock 4x6 Thermal Memo Print & record Packaging Material Cost
   */
  async lockBatchMemoPrintAndPack(
    orderIds: string[],
    packagingType: PackagingType = PackagingType.POLY_SMALL,
    actor?: {
      userId?: string | null;
      staffId?: string | null;
      staffCode?: string | null;
      name?: string | null;
      role?: string | null;
    },
  ) {
    const uniqueOrderIds = Array.from(
      new Set((orderIds || []).map((id) => String(id || '').trim()).filter(Boolean)),
    );
    if (uniqueOrderIds.length === 0) {
      throw new BadRequestException('Select at least one order to print and pack.');
    }

    const packCost = PACKAGING_COSTS[packagingType] ?? 5;
    const resolvedActor = await this.resolveActor(actor);
    const now = new Date();
    const extraData: Record<string, any> = {};
    if (resolvedActor) {
      if (resolvedActor.staffId) {
        extraData.lastHandledByStaffId = resolvedActor.staffId;
      }
      extraData.lastHandledAt = now;
      extraData.packedByStaffId = resolvedActor.staffId;
      extraData.packedByStaffName = resolvedActor.staffName;
      extraData.packedAt = now;
    }

    const runInTx = async (tx: any) => {
      const orders = await tx.order.findMany({
        where: { id: { in: uniqueOrderIds } },
        select: { id: true, status: true, isMemoPrinted: true, memoPrintedAt: true },
      });

      const foundMap = new Map<string, any>(orders.map((o: any) => [o.id, o]));
      const missingIds = uniqueOrderIds.filter((id) => !foundMap.has(id));
      if (missingIds.length > 0) {
        throw new NotFoundException(`Order(s) not found: ${missingIds.join(', ')}`);
      }

      const packableStatuses = new Set<string>([
        OrderStatus.ALLOCATED,
        OrderStatus.PICKING,
        OrderStatus.PACKED,
      ]);
      const nonPackable = orders.filter((o: any) => !packableStatuses.has(String(o.status)));
      if (nonPackable.length > 0) {
        throw new BadRequestException(
          `Cannot print & pack order(s) in non-packable status: ${nonPackable
            .map((o: any) => `${o.id} (${o.status})`)
            .join(', ')}`,
        );
      }

      const alreadyPrinted = orders.filter(
        (o: any) => o.memoPrintedAt !== null || o.isMemoPrinted === true,
      );
      if (alreadyPrinted.length > 0) {
        throw new BadRequestException(
          `Double-Print Prevention Lock: ${alreadyPrinted.length} order(s) have already been printed!`,
        );
      }

      const updateRes = await tx.order.updateMany({
        where: {
          id: { in: uniqueOrderIds },
          memoPrintedAt: null,
          status: { in: [OrderStatus.ALLOCATED, OrderStatus.PICKING, OrderStatus.PACKED] },
        },
        data: {
          status: OrderStatus.PACKED,
          isMemoPrinted: true,
          memoPrintedAt: now,
          packagingType,
          packagingCost: packCost,
          ...extraData,
        },
      });

      if (updateRes.count !== uniqueOrderIds.length) {
        throw new BadRequestException(
          'Double-Print Prevention Lock: One or more orders were already printed or changed status concurrently.',
        );
      }

      if (resolvedActor && typeof tx.orderStaffActivity?.create === 'function') {
        await Promise.all(
          orders.map((o: any) =>
            tx.orderStaffActivity
              .create({
                data: {
                  orderId: o.id,
                  staffId: resolvedActor.staffId || null,
                  staffCode: resolvedActor.staffCode || null,
                  staffName: resolvedActor.staffName,
                  action: 'PACKED_AND_PRINTED',
                  fromStage: o.status,
                  toStage: OrderStatus.PACKED,
                  notes: `Packed (${packagingType}) & 4x6 thermal memo printed`,
                },
              })
              .catch(() => {}),
          ),
        );
      }

      return updateRes.count;
    };

    const packedCount =
      typeof (this.prisma as any)?.$transaction === 'function'
        ? await this.prisma.$transaction(async (tx) => runInTx(tx))
        : await runInTx(this.prisma);

    return {
      packedCount,
      packagingType,
      packagingUnitCost: packCost,
      printedAt: now.toISOString(),
    };
  }

  /**
   * Revert any pre-handover order back to PENDING (releases reserved stock & clears active courier booking/pack locks)
   */
  async revertOrderToPending(
    orderId: string,
    reason?: string,
    merchantId?: string,
    actor?: {
      userId?: string | null;
      staffId?: string | null;
      staffCode?: string | null;
      name?: string | null;
      role?: string | null;
    },
  ) {
    const cleanId = orderId.replace(/^#/, '').trim();
    const order = await this.orderRepository.findById(cleanId, merchantId);

    if (!order) {
      throw new NotFoundException(`Order '${orderId}' not found.`);
    }

    if (
      order.status === OrderStatus.CANCELLED ||
      order.status === OrderStatus.RETURNED
    ) {
      throw new BadRequestException(
        `Cannot revert terminal order '${order.externalOrderId || order.id}' (Status: ${order.status}) back to PENDING.`,
      );
    }

    const postHandoverStatuses: OrderStatus[] = [
      OrderStatus.DISPATCHED,
      OrderStatus.DELIVERED,
      OrderStatus.PARTIAL_DELIVERED,
    ];
    if (postHandoverStatuses.includes(order.status as OrderStatus)) {
      throw new BadRequestException(
        `Cannot revert order '${order.externalOrderId || order.id}' to PENDING: Parcel has already been handed over to courier or completed (Status: ${order.status}).`,
      );
    }

    if (
      order.status === OrderStatus.PENDING &&
      !(order as any).consignmentId &&
      !(order as any).trackingCode
    ) {
      return {
        ...order,
        stockReleased: false,
        clearedCourierBooking: null,
      };
    }

    const reservedStatuses: OrderStatus[] = [
      OrderStatus.ALLOCATED,
      OrderStatus.PICKING,
      OrderStatus.PACKED,
      OrderStatus.ON_HOLD_FRAUD,
    ];
    let stockReleased = false;
    if (reservedStatuses.includes(order.status as OrderStatus)) {
      const itemsToRelease = (order.items || [])
        .filter((it: any) => Boolean(it?.variantId))
        .map((it: any) => ({
          variantId: String(it.variantId),
          quantity: Math.max(1, Number(it.quantity) || 1),
        }));

      if (
        itemsToRelease.length > 0 &&
        typeof (this.inventoryService as any)?.releaseReservedStock === 'function'
      ) {
        await this.inventoryService.releaseReservedStock(
          itemsToRelease,
          order.merchantId,
          order.id,
        );
        stockReleased = true;
      }
    }

    const resolvedActor = await this.resolveActor(actor);
    const now = new Date();
    const finalReason = (reason || '').trim() || 'Reverted to PENDING before handover';
    const previousCourierBooking =
      (order as any).consignmentId || (order as any).trackingCode
        ? {
            provider: (order as any).courierProvider ?? null,
            consignmentId: (order as any).consignmentId ?? null,
            trackingCode: (order as any).trackingCode ?? null,
          }
        : null;

    const existingTimeline = Array.isArray((order as any).timeline)
      ? (order as any).timeline
      : [];
    const nextTimeline = [
      ...existingTimeline,
      {
        stage: 'PENDING',
        timestamp: now.toISOString(),
        note: finalReason,
        actor: resolvedActor?.staffName || undefined,
        ...(previousCourierBooking
          ? { clearedCourierBooking: previousCourierBooking }
          : {}),
      },
    ];

    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: {
        status: OrderStatus.PENDING,
        consignmentId: null,
        trackingCode: null,
        courierTrackingLink: null,
        courierDeliveryStatus: null,
        courierSyncedAt: null,
        isMemoPrinted: false,
        memoPrintedAt: null,
        pickedByStaffId: null,
        pickedByStaffName: null,
        pickedAt: null,
        packedByStaffId: null,
        packedByStaffName: null,
        packedAt: null,
        timeline: nextTimeline,
        ...(resolvedActor
          ? {
              lastHandledByStaffId: resolvedActor.staffId || undefined,
              lastHandledAt: now,
            }
          : {}),
      },
    });

    if (
      resolvedActor &&
      typeof (this.orderRepository as any)?.recordStaffActivity === 'function'
    ) {
      await this.orderRepository
        .recordStaffActivity({
          orderId: order.id,
          staffId: resolvedActor.staffId,
          staffCode: resolvedActor.staffCode,
          staffName: resolvedActor.staffName,
          action: 'REVERTED_TO_PENDING',
          fromStage: order.status,
          toStage: OrderStatus.PENDING,
          notes: finalReason,
        })
        .catch(() => {});
    }

    return {
      ...updated,
      stockReleased,
      clearedCourierBooking: previousCourierBooking,
    };
  }

  /**
   * Cancel order (Manual Restock workflow: moves to Returns & Cancellations as Pending Restock)
   */
  async cancelOrder(
    orderId: string,
    reason?: string,
    merchantId?: string,
    actor?: {
      userId?: string | null;
      staffId?: string | null;
      staffCode?: string | null;
      name?: string | null;
      role?: string | null;
    },
  ) {
    const cleanId = orderId.replace(/^#/, '').trim();
    const order = await this.orderRepository.findById(cleanId, merchantId);

    if (!order) {
      throw new NotFoundException(`Order '${orderId}' not found.`);
    }

    if (order.status === OrderStatus.CANCELLED) {
      return order;
    }

    const nonCancellableStatuses = [
      OrderStatus.DISPATCHED,
      OrderStatus.DELIVERED,
      OrderStatus.RETURNED,
      OrderStatus.PARTIAL_DELIVERED,
    ];
    if (nonCancellableStatuses.includes(order.status as any)) {
      throw new BadRequestException(
        `Cannot cancel order '${order.externalOrderId || order.id}': Parcel has already been handed over to courier or completed (Status: ${order.status}).`,
      );
    }

    const resolvedActor = await this.resolveActor(actor);
    const finalReason = (reason || '').trim() || 'Cancelled from Order Pipeline — Pending Warehouse Restock';
    const hadNoReservedStock =
      order.status === OrderStatus.ON_HOLD_STOCK || order.status === OrderStatus.PENDING;
    const now = new Date();
    const isRestockedFlag = hadNoReservedStock;
    const restockedBinValue = hadNoReservedStock ? 'N/A (No Stock Reserved)' : null;
    const previousCourierBooking =
      (order as any).consignmentId || (order as any).trackingCode
        ? {
            provider: (order as any).courierProvider ?? null,
            consignmentId: (order as any).consignmentId ?? null,
            trackingCode: (order as any).trackingCode ?? null,
          }
        : null;
    const existingTimeline = Array.isArray((order as any).timeline) ? (order as any).timeline : [];
    const nextTimeline = [
      ...existingTimeline,
      {
        stage: 'CANCELLED',
        timestamp: now.toISOString(),
        note: finalReason,
        actor: resolvedActor?.staffName || undefined,
        ...(previousCourierBooking
          ? { clearedCourierBooking: previousCourierBooking }
          : {}),
      },
    ];

    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: {
        status: OrderStatus.CANCELLED,
        timeline: nextTimeline,
        cancelReason: finalReason,
        cancelledAt: now,
        isRestocked: isRestockedFlag,
        restockedAt: isRestockedFlag ? now : null,
        restockedBin: restockedBinValue,
        ...(previousCourierBooking
          ? {
              consignmentId: null,
              trackingCode: null,
              courierTrackingLink: null,
              courierDeliveryStatus: 'cancelled_before_handover',
              courierSyncedAt: now,
            }
          : {}),
        ...(resolvedActor
          ? {
              lastHandledByStaffId: resolvedActor.staffId || undefined,
              lastHandledAt: now,
            }
          : {}),
      },
    });

    if (
      resolvedActor &&
      typeof (this.orderRepository as any)?.recordStaffActivity === 'function'
    ) {
      await this.orderRepository
        .recordStaffActivity({
          orderId: order.id,
          staffId: resolvedActor.staffId,
          staffCode: resolvedActor.staffCode,
          staffName: resolvedActor.staffName,
          action: 'CANCELLED',
          fromStage: order.status,
          toStage: OrderStatus.CANCELLED,
          notes: finalReason,
        })
        .catch(() => {});
    }

    try {
      await this.billingService.reverseOrderEarning(order.id, finalReason);
    } catch (err: any) {
      console.warn('[OrderService] Billing earning reversal notice:', err?.message || err);
    }

    return {
      ...updated,
      cancelReason: finalReason,
      cancelledAt: now.toISOString(),
      isRestocked: isRestockedFlag,
      restockedAt: isRestockedFlag ? now.toISOString() : null,
      restockedBin: restockedBinValue,
      clearedCourierBooking: previousCourierBooking,
    };
  }

  /**
   * Generate an optimized Wave Pick List for warehouse operators.
   */
  async generateWavePickList(orderIds?: string[]) {
    const orders = await this.orderRepository.findAllocatedOrders(orderIds);

    if (orders.length === 0) {
      throw new BadRequestException('No allocated orders available to generate pick list.');
    }

    const locationMap = new Map<
      string,
      {
        binCode: string;
        zone: string;
        aisle: string;
        items: Array<{
          variantId: string;
          sku: string;
          barcode: string | null;
          title: string;
          totalQuantityNeeded: number;
          orderReferences: string[];
        }>;
      }
    >();

    for (const order of orders) {
      for (const item of order.items) {
        const variant = (item as any).variant;
        const primaryLocation = variant?.inventoryItems?.[0]?.location || {
          binCode: variant?.defaultBinCode || 'A-01-01',
          zone: 'A',
          aisle: '01',
        };

        const binKey = primaryLocation.binCode;
        if (!locationMap.has(binKey)) {
          locationMap.set(binKey, {
            binCode: primaryLocation.binCode,
            zone: primaryLocation.zone,
            aisle: primaryLocation.aisle,
            items: [],
          });
        }

        const binGroup = locationMap.get(binKey)!;
        const itemKey = item.variantId || item.sku || item.id;
        const existingItem = binGroup.items.find((i) => i.variantId === itemKey);

        if (existingItem) {
          existingItem.totalQuantityNeeded += item.quantity;
          existingItem.orderReferences.push(order.id);
        } else {
          binGroup.items.push({
            variantId: itemKey,
            sku: variant?.sku || item.sku || 'SKU-N/A',
            barcode: variant?.barcode || null,
            title: variant?.product?.title || item.productTitle || 'Order Item',
            totalQuantityNeeded: item.quantity,
            orderReferences: [order.id],
          });
        }
      }
    }

    await this.orderRepository.updateOrderStatusMany(
      orders.map((o) => o.id),
      OrderStatus.PICKING,
    );

    const sortedPickList = Array.from(locationMap.values()).sort((a, b) => {
      if (a.zone !== b.zone) return a.zone.localeCompare(b.zone);
      return a.binCode.localeCompare(b.binCode);
    });

    return {
      waveId: `WAVE-${Date.now()}`,
      orderCount: orders.length,
      orders: orders.map((o) => ({ id: o.id, memoCode: o.memoCode, customer: o.customerName })),
      pickStops: sortedPickList,
      generatedAt: new Date().toISOString(),
    };
  }

  async updateOrderCourier(
    orderId: string,
    courierProvider?: string | null,
    actor?: {
      userId?: string | null;
      staffId?: string | null;
      staffCode?: string | null;
      name?: string | null;
      role?: string | null;
    },
  ) {
    const resolvedActor = await this.resolveActor(actor);
    const updated = await this.orderRepository.updateOrderCourier(
      orderId,
      courierProvider,
      resolvedActor
        ? {
            lastHandledByStaffId: resolvedActor.staffId || undefined,
            lastHandledAt: new Date(),
          }
        : undefined,
    );

    if (updated && resolvedActor) {
      await this.orderRepository
        .recordStaffActivity({
          orderId: updated.id,
          staffId: resolvedActor.staffId,
          staffCode: resolvedActor.staffCode,
          staffName: resolvedActor.staffName,
          action: 'COURIER_CHANGED',
          fromStage: updated.status,
          toStage: updated.status,
          notes: courierProvider ? `Courier set to ${courierProvider}` : 'Courier cleared (Unassigned)',
        })
        .catch(() => {});
    }

    return updated;
  }

  async updateOrderNotes(
    orderId: string,
    payload: { personalNote?: string | null; courierNote?: string | null },
    actor?: {
      userId?: string | null;
      staffId?: string | null;
      staffCode?: string | null;
      name?: string | null;
      role?: string | null;
    },
  ) {
    const resolvedActor = await this.resolveActor(actor);
    const updated = await this.orderRepository.updateOrderNotes(
      orderId,
      payload,
      resolvedActor
        ? {
            lastHandledByStaffId: resolvedActor.staffId || undefined,
            lastHandledAt: new Date(),
          }
        : undefined,
    );
    if (!updated) {
      throw new NotFoundException(`Order ${orderId} not found.`);
    }
    return updated;
  }

  /**
   * Assign or unassign a warehouse staff member to an order and log activity
   */
  async assignOrderStaff(
    orderId: string,
    staffId: string | null,
    options?: {
      notes?: string;
      actor?: {
        userId?: string | null;
        staffId?: string | null;
        staffCode?: string | null;
        name?: string | null;
        role?: string | null;
      };
    },
  ) {
    const order = await this.getOrderById(orderId);
    const resolvedActor = await this.resolveActor(options?.actor);

    let targetStaff: Awaited<ReturnType<OrderRepository['findStaffByIdOrCode']>> = null;
    if (staffId) {
      targetStaff = await this.orderRepository.findStaffByIdOrCode(staffId);
      if (!targetStaff) {
        throw new NotFoundException(`Staff member '${staffId}' not found.`);
      }
      if (targetStaff.isActive === false) {
        throw new BadRequestException(
          `Cannot assign order to suspended staff member '${targetStaff.name}'.`,
        );
      }
    }

    const assignedByName = resolvedActor?.staffName || 'Super Admin';
    const updated = await this.orderRepository.assignStaffToOrder(
      order.id,
      targetStaff ? targetStaff.id : null,
      assignedByName,
    );

    const isSelfClaim = Boolean(
      targetStaff && resolvedActor?.staffId && targetStaff.id === resolvedActor.staffId,
    );

    await this.orderRepository
      .recordStaffActivity({
        orderId: order.id,
        staffId: targetStaff ? targetStaff.id : resolvedActor?.staffId || null,
        staffCode: targetStaff ? targetStaff.staffCode : resolvedActor?.staffCode || null,
        staffName: targetStaff ? targetStaff.name : assignedByName,
        action: !targetStaff ? 'UNASSIGNED' : isSelfClaim ? 'SELF_CLAIMED' : 'ASSIGNED',
        fromStage: order.status,
        toStage: order.status,
        notes:
          options?.notes ||
          (!targetStaff
            ? `Unassigned by ${assignedByName}`
            : isSelfClaim
            ? `Self-claimed by ${targetStaff.name} (${targetStaff.staffCode || 'Staff'})`
            : `Assigned to ${targetStaff.name} (${targetStaff.staffCode || 'Staff'}) by ${assignedByName}`),
      })
      .catch(() => {});

    return updated;
  }

  /**
   * Bulk assign or unassign multiple orders to a warehouse staff member
   */
  async bulkAssignOrderStaff(
    orderIds: string[],
    staffId: string | null,
    options?: {
      notes?: string;
      actor?: {
        userId?: string | null;
        staffId?: string | null;
        staffCode?: string | null;
        name?: string | null;
        role?: string | null;
      };
    },
  ) {
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      throw new BadRequestException('Select at least one order to assign.');
    }

    const results: Array<{ orderId: string; success: boolean; error?: string }> = [];
    for (const orderId of orderIds) {
      try {
        await this.assignOrderStaff(orderId, staffId, options);
        results.push({ orderId, success: true });
      } catch (err: any) {
        results.push({ orderId, success: false, error: err?.message || 'Assignment failed' });
      }
    }

    return {
      total: orderIds.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      staffId,
      results,
    };
  }

  async getOrderStaffActivities(orderId: string) {
    const order = await this.getOrderById(orderId);
    return this.orderRepository.getOrderStaffActivities(order.id);
  }
}
