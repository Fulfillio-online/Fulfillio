import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CourierConnectionStatus, CourierProvider, OrderStatus } from '@fulfillio/contracts';

const DEFAULT_INTEGRATIONS: Array<{
  provider: CourierProvider;
  displayName: string;
  baseUrl: string;
  insideDhakaRate: number;
  outsideDhakaRate: number;
  codChargePercent: number;
}> = [
  {
    provider: CourierProvider.STEADFAST,
    displayName: 'Steadfast Courier',
    baseUrl: 'https://portal.packzy.com/api/v1',
    insideDhakaRate: 60,
    outsideDhakaRate: 120,
    codChargePercent: 1,
  },
  {
    provider: CourierProvider.PATHAO,
    displayName: 'Pathao Logistics',
    baseUrl: 'https://api-hermes.pathao.com',
    insideDhakaRate: 60,
    outsideDhakaRate: 130,
    codChargePercent: 1,
  },
  {
    provider: CourierProvider.REDX,
    displayName: 'RedX Logistics',
    baseUrl: 'https://openapi.redx.com.bd/v1.0.0-beta',
    insideDhakaRate: 60,
    outsideDhakaRate: 120,
    codChargePercent: 1,
  },
];

@Injectable()
export class ShippingRepository {
  constructor(private readonly prisma: PrismaService) {}

  async ensureDefaultIntegrations() {
    for (const def of DEFAULT_INTEGRATIONS) {
      await this.prisma.courierIntegration.upsert({
        where: { provider: def.provider as any },
        update: {},
        create: {
          provider: def.provider as any,
          displayName: def.displayName,
          baseUrl: def.baseUrl,
          status: CourierConnectionStatus.DISCONNECTED as any,
          isSandbox: false,
          insideDhakaRate: def.insideDhakaRate,
          outsideDhakaRate: def.outsideDhakaRate,
          codChargePercent: def.codChargePercent,
        },
      });
    }
  }

  async findAllIntegrations() {
    await this.ensureDefaultIntegrations();
    return this.prisma.courierIntegration.findMany({
      orderBy: { createdAt: 'asc' },
    });
  }

  async findIntegrationByProvider(provider: CourierProvider) {
    await this.ensureDefaultIntegrations();
    return this.prisma.courierIntegration.findUnique({
      where: { provider: provider as any },
    });
  }

  async upsertIntegration(provider: CourierProvider, data: Record<string, any>) {
    const def = DEFAULT_INTEGRATIONS.find((d) => d.provider === provider);
    return this.prisma.courierIntegration.upsert({
      where: { provider: provider as any },
      update: data,
      create: {
        provider: provider as any,
        displayName: data.displayName || def?.displayName || provider,
        baseUrl: data.baseUrl || def?.baseUrl || '',
        ...data,
      },
    });
  }

  async updateIntegrationHealth(
    provider: CourierProvider,
    health: {
      lastHealthStatus: string;
      lastLatencyMs?: number | null;
      lastBalance?: number | null;
      lastError?: string | null;
      lastCheckedAt: Date;
      status?: CourierConnectionStatus;
    },
  ) {
    return this.prisma.courierIntegration.update({
      where: { provider: provider as any },
      data: {
        lastHealthStatus: health.lastHealthStatus,
        lastLatencyMs: health.lastLatencyMs ?? null,
        ...(health.lastBalance !== undefined ? { lastBalance: health.lastBalance } : {}),
        lastError: health.lastError ?? null,
        lastCheckedAt: health.lastCheckedAt,
        ...(health.status ? { status: health.status as any } : {}),
      },
    });
  }

  async listHandedOverConsignments(filters?: {
    provider?: CourierProvider;
    status?: string;
    search?: string;
    limit?: number;
  }) {
    const cleanSearch = (filters?.search || '').trim();
    const statusFilter =
      filters?.status && filters.status !== 'ALL'
        ? (filters.status as any)
        : { in: ['DISPATCHED', 'DELIVERED', 'PARTIAL_DELIVERED', 'RETURNED'] };

    return this.prisma.order.findMany({
      where: {
        courierProvider: filters?.provider ? (filters.provider as any) : { not: null },
        status: statusFilter,
        ...(cleanSearch
          ? {
              OR: [
                { id: { contains: cleanSearch, mode: 'insensitive' } },
                { externalOrderId: { contains: cleanSearch, mode: 'insensitive' } },
                { trackingCode: { contains: cleanSearch, mode: 'insensitive' } },
                { consignmentId: { contains: cleanSearch, mode: 'insensitive' } },
                { customerName: { contains: cleanSearch, mode: 'insensitive' } },
                { customerPhone: { contains: cleanSearch, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        merchant: {
          select: {
            id: true,
            merchantCode: true,
            businessName: true,
          },
        },
        orderReturn: {
          select: {
            id: true,
            status: true,
            returnCourier: true,
            returnTrackingCode: true,
          },
        },
        items: {
          select: {
            id: true,
            sku: true,
            productTitle: true,
            quantity: true,
            unitPrice: true,
          },
        },
      },
      orderBy: [{ dispatchedAt: 'desc' }, { updatedAt: 'desc' }],
      take: Math.min(200, Math.max(1, filters?.limit || 100)),
    });
  }

  async countActiveConsignmentsByProvider(): Promise<Record<string, number>> {
    const grouped = await this.prisma.order.groupBy({
      by: ['courierProvider'],
      where: {
        courierProvider: { not: null },
        consignmentId: { not: null },
        status: { in: ['PACKED', 'DISPATCHED'] },
      },
      _count: { id: true },
    });

    const result: Record<string, number> = {};
    for (const row of grouped) {
      if (row.courierProvider) {
        result[row.courierProvider] = row._count.id;
      }
    }
    return result;
  }

  async findOrderForBooking(orderId: string) {
    const cleanId = String(orderId || '').replace(/^#/, '').trim();
    return this.prisma.order.findFirst({
      where: {
        OR: [{ id: cleanId }, { externalOrderId: cleanId }],
      },
      include: {
        orderReturn: true,
        items: {
          include: {
            variant: {
              include: { product: true },
            },
          },
        },
        merchant: {
          select: {
            id: true,
            merchantCode: true,
            businessName: true,
            phone: true,
            location: true,
            logoUrl: true,
            status: true,
          },
        },
      },
    });
  }

  async findOrdersForBulkBooking(orderIds: string[]) {
    const cleanIds = orderIds.map((id) => String(id || '').replace(/^#/, '').trim()).filter(Boolean);
    return this.prisma.order.findMany({
      where: {
        OR: [{ id: { in: cleanIds } }, { externalOrderId: { in: cleanIds } }],
      },
      include: {
        orderReturn: true,
        items: {
          include: {
            variant: {
              include: { product: true },
            },
          },
        },
        merchant: {
          select: {
            id: true,
            merchantCode: true,
            businessName: true,
            phone: true,
            location: true,
            logoUrl: true,
            status: true,
          },
        },
      },
    });
  }

  async assignCourier(
    orderId: string,
    provider: CourierProvider,
    trackingCode: string,
    consignmentId: string,
    trackingLink?: string | null,
    courierDeliveryStatus?: string | null,
    actor?: { staffId?: string | null; staffCode?: string | null; staffName?: string | null },
  ) {
    const existing = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { timeline: true, status: true, dispatchedAt: true },
    });
    const timeline = Array.isArray(existing?.timeline) ? [...(existing.timeline as any[])] : [];
    timeline.push({
      status: 'COURIER_BOOKED',
      provider,
      consignmentId,
      trackingCode,
      actor: actor?.staffName || undefined,
      message: `Booked with ${provider} (Consignment: ${consignmentId}, Tracking: ${trackingCode})`,
      timestamp: new Date().toISOString(),
    });

    let validStaffId: string | undefined = undefined;
    if (actor?.staffId) {
      const staffExists = await this.prisma.user
        .findUnique({ where: { id: actor.staffId }, select: { id: true } })
        .catch(() => null);
      if (staffExists?.id) {
        validStaffId = staffExists.id;
      }
    }

    const now = new Date();
    const isAlreadyDispatched = existing?.status === OrderStatus.DISPATCHED;
    const updated = await this.prisma.order.update({
      where: { id: orderId },
      data: {
        courierProvider: provider as any,
        trackingCode,
        consignmentId,
        courierTrackingLink: trackingLink ?? null,
        courierDeliveryStatus: courierDeliveryStatus ?? 'in_review',
        courierSyncedAt: now,
        timeline,
        ...(actor?.staffName
          ? {
              ...(validStaffId ? { lastHandledByStaffId: validStaffId } : {}),
              lastHandledAt: now,
              ...(isAlreadyDispatched
                ? {
                    ...(validStaffId ? { dispatchedByStaffId: validStaffId } : {}),
                    dispatchedByStaffName: actor.staffName,
                    dispatchedAt: existing?.dispatchedAt ?? now,
                  }
                : {}),
            }
          : {}),
      },
    });

    if (actor?.staffName) {
      await this.prisma.orderStaffActivity
        .create({
          data: {
            orderId,
            staffId: validStaffId || null,
            staffCode: actor.staffCode || null,
            staffName: actor.staffName,
            action: 'COURIER_BOOKED',
            fromStage: existing?.status || 'PACKED',
            toStage: existing?.status || 'PACKED',
            notes: `Booked with ${provider} (Tracking: ${trackingCode})`,
          },
        })
        .catch(() => {});
    }

    return updated;
  }

  async getManifestOrders(provider: CourierProvider) {
    return this.prisma.order.findMany({
      where: {
        courierProvider: provider as any,
        status: 'PACKED',
      },
      include: {
        merchant: {
          select: {
            id: true,
            merchantCode: true,
            businessName: true,
            phone: true,
            location: true,
            logoUrl: true,
            status: true,
          },
        },
      },
    });
  }

  async getOrderByTrackingCode(trackingCode: string) {
    return this.prisma.order.findFirst({
      where: {
        OR: [{ trackingCode }, { consignmentId: trackingCode }],
      },
      include: {
        merchant: {
          select: {
            merchantCode: true,
            businessName: true,
          },
        },
        items: {
          include: {
            variant: true,
          },
        },
      },
    });
  }

  async findOrderByCourierRefs(refs: {
    provider?: CourierProvider;
    trackingCode?: string | null;
    consignmentId?: string | null;
    invoice?: string | null;
  }) {
    const providerScope = refs.provider ? { courierProvider: refs.provider as any } : {};
    const includeSpec = { items: true, orderReturn: true };

    // 1. Prioritize globally/courier-unique identifiers before falling back to non-unique invoice/externalOrderId
    if (refs.consignmentId) {
      const byConsignment = await this.prisma.order.findFirst({
        where: { ...providerScope, consignmentId: String(refs.consignmentId) },
        include: includeSpec,
      });
      if (byConsignment) return byConsignment;

      const byReturnConsignment = await this.prisma.order.findFirst({
        where: {
          orderReturn: {
            ...(refs.provider ? { returnCourier: refs.provider as any } : {}),
            returnConsignmentId: String(refs.consignmentId),
          },
        },
        include: includeSpec,
      });
      if (byReturnConsignment) return byReturnConsignment;
    }

    if (refs.trackingCode) {
      const byTracking = await this.prisma.order.findFirst({
        where: { ...providerScope, trackingCode: String(refs.trackingCode) },
        include: includeSpec,
      });
      if (byTracking) return byTracking;

      const byReturnTracking = await this.prisma.order.findFirst({
        where: {
          orderReturn: {
            ...(refs.provider ? { returnCourier: refs.provider as any } : {}),
            returnTrackingCode: String(refs.trackingCode),
          },
        },
        include: includeSpec,
      });
      if (byReturnTracking) return byReturnTracking;
    }

    if (refs.invoice) {
      const invoiceRef = String(refs.invoice);
      const byId = await this.prisma.order.findFirst({
        where: { ...providerScope, id: invoiceRef },
        include: includeSpec,
      });
      if (byId) return byId;

      const matches = await this.prisma.order.findMany({
        where: { ...providerScope, externalOrderId: invoiceRef },
        include: includeSpec,
        take: 2,
      });
      if (matches.length === 1) {
        return matches[0];
      }
      if (matches.length > 1) {
        console.warn(
          `[ShippingRepository] Ambiguous courier webhook invoice '${invoiceRef}' matched multiple orders without unique consignmentId/trackingCode; ignoring to prevent cross-merchant misattribution.`,
        );
      }
    }

    return null;
  }

  async updateOrderFromCourierEvent(
    orderId: string,
    opts: {
      courierDeliveryStatus?: string | null;
      status?: OrderStatus | null;
      timelineEntry?: Record<string, any>;
    },
  ) {
    const existing = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!existing) return null;

    const previousStatus = existing.status;
    const timeline = Array.isArray(existing.timeline) ? [...(existing.timeline as any[])] : [];
    if (opts.timelineEntry) {
      timeline.push(opts.timelineEntry);
    }

    const data: any = {
      courierSyncedAt: new Date(),
      timeline,
    };

    if (opts.courierDeliveryStatus) {
      data.courierDeliveryStatus = opts.courierDeliveryStatus;
    }

    if (opts.status) {
      data.status = opts.status;
      if (opts.status === OrderStatus.DELIVERED || opts.status === OrderStatus.PARTIAL_DELIVERED) {
        data.deliveredAt = new Date();
      } else if (opts.status === OrderStatus.RETURNED) {
        data.returnedAt = new Date();
      } else if (opts.status === OrderStatus.CANCELLED) {
        const now = new Date();
        data.cancelledAt = now;
        if (
          previousStatus === OrderStatus.PENDING ||
          previousStatus === OrderStatus.ON_HOLD_STOCK
        ) {
          data.isRestocked = true;
          data.restockedAt = now;
          data.restockedBin = 'N/A (No Stock Reserved)';
        }
      }
    }

    const updated = await this.prisma.order.update({
      where: { id: existing.id },
      data,
      include: { items: true },
    });

    return {
      ...updated,
      previousStatus,
    };
  }

  async findWebhookLogByIdempotencyKey(idempotencyKey: string) {
    return this.prisma.courierWebhookLog.findUnique({
      where: { idempotencyKey },
    });
  }

  async createWebhookLog(data: {
    provider: CourierProvider;
    idempotencyKey?: string | null;
    notificationType?: string | null;
    consignmentId?: string | null;
    invoice?: string | null;
    orderId?: string | null;
    rawStatus?: string | null;
    mappedOrderStatus?: OrderStatus | null;
    signatureValid: boolean;
    processed: boolean;
    errorMessage?: string | null;
    payload: any;
  }) {
    return this.prisma.courierWebhookLog.create({
      data: {
        provider: data.provider as any,
        idempotencyKey: data.idempotencyKey || null,
        notificationType: data.notificationType || null,
        consignmentId: data.consignmentId || null,
        invoice: data.invoice || null,
        orderId: data.orderId || null,
        rawStatus: data.rawStatus || null,
        mappedOrderStatus: (data.mappedOrderStatus as any) || null,
        signatureValid: data.signatureValid,
        processed: data.processed,
        errorMessage: data.errorMessage || null,
        payload: data.payload ?? {},
      },
    });
  }

  async updateWebhookLog(
    id: string,
    data: {
      orderId?: string | null;
      processed?: boolean;
      errorMessage?: string | null;
    },
  ) {
    return this.prisma.courierWebhookLog.update({
      where: { id },
      data,
    });
  }

  async listRecentWebhookLogs(provider?: CourierProvider, limit = 30) {
    return this.prisma.courierWebhookLog.findMany({
      where: provider ? { provider: provider as any } : undefined,
      orderBy: { createdAt: 'desc' },
      take: Math.min(100, Math.max(1, limit)),
    });
  }

  async syncOrderReturnFromCourierEvent(
    order: any,
    data: {
      status: string;
      returnCourier?: CourierProvider;
      returnTrackingCode?: string | null;
      returnConsignmentId?: string | null;
      courierStatus?: string | null;
      source?: string;
      returnReason?: string | null;
      courierAssignedAt?: Date;
      arrivedAt?: Date;
      transitEntry?: Record<string, any>;
    },
  ) {
    const orderReturnClient = (this.prisma as any)?.orderReturn;
    if (!orderReturnClient || typeof orderReturnClient.upsert !== 'function') {
      return null;
    }

    const existing =
      typeof orderReturnClient.findUnique === 'function'
        ? await orderReturnClient.findUnique({ where: { orderId: order.id } })
        : null;

    const history = Array.isArray(existing?.transitHistory) ? [...existing.transitHistory] : [];
    if (data.transitEntry) {
      history.push(data.transitEntry);
    }

    return orderReturnClient.upsert({
      where: { orderId: order.id },
      create: {
        orderId: order.id,
        merchantId: order.merchantId,
        status: data.status as any,
        source: data.source || 'COURIER_WEBHOOK',
        returnReason: data.returnReason || 'Courier RTO Return',
        returnCourier: (data.returnCourier as any) || order.courierProvider || null,
        returnTrackingCode: data.returnTrackingCode ?? order.trackingCode ?? null,
        returnConsignmentId: data.returnConsignmentId ?? order.consignmentId ?? null,
        courierStatus: data.courierStatus || null,
        courierAssignedAt: data.courierAssignedAt ?? null,
        arrivedAt: data.arrivedAt ?? null,
        transitHistory: history,
      },
      update: {
        status: data.status as any,
        ...(data.returnCourier ? { returnCourier: data.returnCourier as any } : {}),
        ...(data.returnTrackingCode !== undefined ? { returnTrackingCode: data.returnTrackingCode } : {}),
        ...(data.returnConsignmentId !== undefined ? { returnConsignmentId: data.returnConsignmentId } : {}),
        ...(data.courierStatus !== undefined ? { courierStatus: data.courierStatus } : {}),
        ...(data.courierAssignedAt ? { courierAssignedAt: data.courierAssignedAt } : {}),
        ...(data.arrivedAt ? { arrivedAt: data.arrivedAt } : {}),
        transitHistory: history,
      },
    });
  }
}
