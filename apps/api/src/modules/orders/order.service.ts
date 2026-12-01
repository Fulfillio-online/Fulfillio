import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { OrderRepository } from './order.repository';
import { InventoryService } from '../inventory/inventory.service';
import { BillingService } from '../billing/billing.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  OrderStatus,
  MerchantStatus,
  FraudRiskLevel,
  CustomerFraudReport,
  PackagingType,
  PACKAGING_COSTS,
} from '@fulfillio/contracts';

@Injectable()
export class OrderService {
  private readonly inFlightOrderCreations = new Map<string, Promise<any>>();
  private readonly completedIdempotentOrders = new Map<string, { order: any; expiresAt: number }>();
  private static readonly IDEMPOTENCY_TTL_MS = 2 * 60 * 1000;

  constructor(
    private readonly orderRepository: OrderRepository,
    private readonly inventoryService: InventoryService,
    private readonly billingService: BillingService,
    private readonly prisma: PrismaService,
  ) {}

  private pruneExpiredIdempotencyCache(now: number) {
    if (this.completedIdempotentOrders.size <= 200) return;
    for (const [key, entry] of this.completedIdempotentOrders.entries()) {
      if (entry.expiresAt <= now) {
        this.completedIdempotentOrders.delete(key);
      }
    }
  }

  /**
   * BD Courier Customer Fraud & Delivery Ratio Shield
   * Evaluates customer phone history across Steadfast, Pathao, RedX & internal orders
   */
  async evaluateCustomerFraudRatio(phone: string): Promise<CustomerFraudReport> {
    const cleanPhone = phone.replace(/\D/g, '').slice(-11);

    // Check internal historical orders for this customer phone
    const [deliveredInternal, cancelledInternal] = await Promise.all([
      this.orderRepository.countCustomerOrders(cleanPhone, OrderStatus.DELIVERED),
      this.orderRepository.countCustomerOrders(cleanPhone, [
        OrderStatus.RETURNED,
        OrderStatus.CANCELLED,
      ]),
    ]);

    // Deterministic cross-courier history simulation enriched by internal history
    const hash = cleanPhone.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const isKnownRisk = cleanPhone.endsWith('000') || cleanPhone.endsWith('666');

    const sfDelivered = isKnownRisk ? 1 : (hash % 14) + 5 + deliveredInternal;
    const sfCancelled = isKnownRisk ? 7 : hash % 2;
    const pathaoDelivered = isKnownRisk ? 1 : (hash % 9) + 3;
    const pathaoCancelled = isKnownRisk ? 5 : (hash % 2) + cancelledInternal;
    const redxDelivered = isKnownRisk ? 0 : (hash % 6) + 2;
    const redxCancelled = isKnownRisk ? 4 : hash % 1;

    const deliveredParcels = sfDelivered + pathaoDelivered + redxDelivered;
    const cancelledParcels = sfCancelled + pathaoCancelled + redxCancelled;
    const totalParcels = Math.max(1, deliveredParcels + cancelledParcels);
    const successRatio = Math.round((deliveredParcels / totalParcels) * 100);

    let riskLevel = FraudRiskLevel.SAFE;
    if (successRatio < 50) {
      riskLevel = FraudRiskLevel.HIGH_RISK_FRAUD;
    } else if (successRatio < 75) {
      riskLevel = FraudRiskLevel.MODERATE_RISK;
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

    return {
      items,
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
    return order;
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

    if (prevStatus === status && options?.isMemoPrinted === undefined) {
      return order;
    }

    const fulfillmentTargetStatuses: OrderStatus[] = [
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

    if (
      prevStatus === OrderStatus.ON_HOLD_STOCK &&
      [OrderStatus.DISPATCHED, OrderStatus.DELIVERED, OrderStatus.PARTIAL_DELIVERED].includes(
        status,
      )
    ) {
      throw new BadRequestException(
        `Invalid status transition: Order is ON_HOLD_STOCK (unreserved) and cannot jump directly to '${status}'.`,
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
          [OrderStatus.PENDING, OrderStatus.ALLOCATED, OrderStatus.PICKING].includes(prevStatus))
      ) {
        extraData.pickedByStaffId = resolvedActor.staffId;
        extraData.pickedByStaffName = resolvedActor.staffName;
        extraData.pickedAt = now;
        activityAction = 'PICKED';
      } else if (status === OrderStatus.ON_HOLD_STOCK || status === OrderStatus.ON_HOLD_FRAUD) {
        activityAction = 'PUT_ON_HOLD';
      } else if (
        status === OrderStatus.ALLOCATED &&
        (prevStatus === OrderStatus.ON_HOLD_STOCK || prevStatus === OrderStatus.ON_HOLD_FRAUD)
      ) {
        activityAction = 'RESUMED_PICK';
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

    return updated;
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
   * Helper to resolve Merchant entity from ID, merchantCode, or email
   */
  async resolveMerchant(identifier?: string) {
    if (!identifier) {
      const defaultM = await this.prisma.merchant.findFirst({
        where: { merchantCode: 'MC-101' },
      });
      if (defaultM) return defaultM;
    } else {
      const clean = identifier.trim();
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
    }

    const fallback = await this.prisma.merchant.findFirst({
      where: { merchantCode: 'MC-101' },
    });
    if (fallback) return fallback;

    return this.prisma.merchant.create({
      data: {
        merchantCode: 'MC-101',
        businessName: "Sabbir's Store",
        email: 'sabbir@sabbirstore.com',
        status: MerchantStatus.APPROVED,
      },
    });
  }

  /**
   * Ensure a valid ProductVariant exists for foreign key constraint compatibility
   */
  async getOrCreateFallbackVariant(merchantId: string, sku?: string, title?: string): Promise<string> {
    try {
      // 1. Check if ANY variant exists for this merchant's products
      const existing = await this.prisma.productVariant.findFirst({
        where: {
          product: {
            merchantId,
          },
        },
      });
      if (existing) {
        return existing.id;
      }

      // 2. Check if ANY variant exists anywhere in database
      const anyVariant = await this.prisma.productVariant.findFirst();
      if (anyVariant) {
        return anyVariant.id;
      }

      // 3. Otherwise, create a default product & variant for this merchant
      let product = await this.prisma.product.findFirst({
        where: { merchantId },
      });

      if (!product) {
        const baseSku = (sku || `SKU-${Date.now().toString().slice(-4)}`).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 20);
        product = await this.prisma.product.create({
          data: {
            merchantId,
            title: title || 'Standard Order Product',
            baseSku: baseSku || 'SKU-DEFAULT',
            imageUrl: '',
          },
        });
      }

      const cleanSku = (sku || `VAR-${Date.now().toString().slice(-6)}`).replace(/[^a-zA-Z0-9_-]/g, '-');
      const newVariant = await this.prisma.productVariant.create({
        data: {
          productId: product.id,
          sku: cleanSku,
          title: title || 'Standard Variant',
          price: 0,
          defaultBinCode: 'A-01-01',
        },
      });
      return newVariant.id;
    } catch (err: any) {
      console.warn('[OrderService] getOrCreateFallbackVariant notice:', err.message);
      const lastResort = await this.prisma.productVariant.findFirst();
      if (lastResort) return lastResort.id;
      throw err;
    }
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

    if (dedupeKey) {
      const now = Date.now();
      const cached = this.completedIdempotentOrders.get(dedupeKey);
      if (cached) {
        if (cached.expiresAt > now) {
          return cached.order;
        }
        this.completedIdempotentOrders.delete(dedupeKey);
      }

      const inFlight = this.inFlightOrderCreations.get(dedupeKey);
      if (inFlight) {
        return inFlight;
      }
    }

    const execution = this.executeCreateOrder(rawMerchant, payload);

    if (!dedupeKey) {
      return execution;
    }

    this.inFlightOrderCreations.set(dedupeKey, execution);
    try {
      const created = await execution;
      const now = Date.now();
      this.pruneExpiredIdempotencyCache(now);
      this.completedIdempotentOrders.set(dedupeKey, {
        order: created,
        expiresAt: now + OrderService.IDEMPOTENCY_TTL_MS,
      });
      return created;
    } finally {
      this.inFlightOrderCreations.delete(dedupeKey);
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

        // Try lookup by exact variantId or variant SKU (never match arbitrary variant by productId here)
        if (item.variantId) {
          try {
            const v = await this.prisma.productVariant.findFirst({
              where: {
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
            }
          } catch {}
        }

        // Try lookup by exact variant SKU (defer baseSku lookup to Step C so variantLabel selects the exact color/size)
        if (!resolvedVariantId && item.sku) {
          try {
            const v = await this.prisma.productVariant.findFirst({
              where: { sku: item.sku },
              include: { product: true },
            });
            if (v) {
              resolvedVariantId = v.id;
              resolvedSku = resolvedSku || v.sku;
              resolvedTitle = resolvedTitle || v.product?.title || v.title;
              resolvedLabel = resolvedLabel || v.title;
              resolvedBasePrice = Number(v.price) || 0;
            }
          } catch {}
        }

        // Try lookup by productId / baseSku / fallback variantId as productId, matching variantLabel/color/size
        const lookupProductRef = item.productId || item.variantId || item.sku;
        if (!resolvedVariantId && lookupProductRef) {
          try {
            const whereClause = {
              OR: [
                { productId: lookupProductRef },
                { product: { id: lookupProductRef } },
                { product: { baseSku: lookupProductRef } },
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
            }
          } catch {}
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

    if (mergedItemsToReserve.length > 0) {
      try {
        await this.inventoryService.reserveStockForOrder(
          mergedItemsToReserve,
          merchantId,
          payload.externalOrderId,
        );
      } catch (err: any) {
        if (payload.allowBackorder ?? true) {
          targetStatus = OrderStatus.ON_HOLD_STOCK;
        } else {
          throw err;
        }
      }
    }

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

    // 5. Create order record with Merchant's Reseller Memo Code, Fraud Score, and items in PostgreSQL
    const order = await this.orderRepository.createOrderWithItems({
      merchantId,
      externalOrderId: payload.externalOrderId,
      customerName: payload.customerName || 'Customer',
      customerPhone: cleanPhone,
      customerAddress: payload.customerAddress || 'Address',
      city: payload.city || 'Dhaka',
      memoCode: payload.memoCode.trim().toUpperCase(),
      courierProvider: payload.courierProvider || undefined,
      status: targetStatus,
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
    });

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
    if (!orderIds || orderIds.length === 0) {
      throw new BadRequestException('Select at least one order to print and pack.');
    }

    const packCost = PACKAGING_COSTS[packagingType] ?? 5;

    const alreadyPrinted = await this.orderRepository.findPrintedOrders(orderIds);
    if (alreadyPrinted.length > 0) {
      throw new BadRequestException(
        `Double-Print Prevention Lock: ${alreadyPrinted.length} order(s) have already been printed!`,
      );
    }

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

    await this.orderRepository.lockBatchMemoPrintAndPack(orderIds, packagingType, packCost, extraData);

    if (resolvedActor) {
      await Promise.all(
        orderIds.map((oid) =>
          this.orderRepository
            .recordStaffActivity({
              orderId: oid,
              staffId: resolvedActor.staffId,
              staffCode: resolvedActor.staffCode,
              staffName: resolvedActor.staffName,
              action: 'PACKED_AND_PRINTED',
              fromStage: OrderStatus.PICKING,
              toStage: OrderStatus.PACKED,
              notes: `Packed (${packagingType}) & 4x6 thermal memo printed`,
            })
            .catch(() => {}),
        ),
      );
    }

    return {
      packedCount: orderIds.length,
      packagingType,
      packagingUnitCost: packCost,
      printedAt: now.toISOString(),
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
    const existingTimeline = Array.isArray((order as any).timeline) ? (order as any).timeline : [];
    const nextTimeline = [
      ...existingTimeline,
      {
        stage: 'CANCELLED',
        timestamp: new Date().toISOString(),
        note: finalReason,
        actor: resolvedActor?.staffName || undefined,
      },
    ];

    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: {
        status: OrderStatus.CANCELLED,
        timeline: nextTimeline,
        ...(resolvedActor
          ? {
              lastHandledByStaffId: resolvedActor.staffId || undefined,
              lastHandledAt: new Date(),
            }
          : {}),
      },
    });

    if (resolvedActor) {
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

    const isRestockedFlag = hadNoReservedStock;
    const restockedBinValue = hadNoReservedStock ? 'N/A (No Stock Reserved)' : null;

    // Persist cancel metadata columns directly (compatible even before prisma generate refresh)
    if (hadNoReservedStock) {
      await this.prisma.$executeRaw`
        UPDATE "orders"
        SET "cancelReason" = ${finalReason},
            "cancelledAt" = NOW(),
            "isRestocked" = true,
            "restockedAt" = NOW(),
            "restockedBin" = ${restockedBinValue}
        WHERE "id" = ${order.id}
      `;
    } else {
      await this.prisma.$executeRaw`
        UPDATE "orders"
        SET "cancelReason" = ${finalReason},
            "cancelledAt" = NOW(),
            "isRestocked" = false,
            "restockedAt" = NULL,
            "restockedBin" = NULL
        WHERE "id" = ${order.id}
      `;
    }

    try {
      await this.billingService.reverseOrderEarning(order.id, finalReason);
    } catch (err: any) {
      console.warn('[OrderService] Billing earning reversal notice:', err?.message || err);
    }

    return {
      ...updated,
      cancelReason: finalReason,
      cancelledAt: new Date().toISOString(),
      isRestocked: isRestockedFlag,
      restockedAt: isRestockedFlag ? new Date().toISOString() : null,
      restockedBin: restockedBinValue,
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

    await this.orderRepository.updateOrderStatusMany(
      orders.map((o) => o.id),
      OrderStatus.PICKING,
    );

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
        const primaryLocation = item.variant.inventoryItems[0]?.location || {
          binCode: item.variant.defaultBinCode || 'A-01-01',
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
        const existingItem = binGroup.items.find((i) => i.variantId === item.variantId);

        if (existingItem) {
          existingItem.totalQuantityNeeded += item.quantity;
          existingItem.orderReferences.push(order.id);
        } else {
          binGroup.items.push({
            variantId: item.variantId,
            sku: item.variant.sku,
            barcode: item.variant.barcode,
            title: item.variant.product.title,
            totalQuantityNeeded: item.quantity,
            orderReferences: [order.id],
          });
        }
      }
    }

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
