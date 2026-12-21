import { Injectable } from '@nestjs/common';
import { CourierProvider } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OrderStatus, PackagingType } from '@fulfillio/contracts';

function normalizeCourierProvider(raw?: string | null): CourierProvider | null {
  const upper = (raw || '').trim().toUpperCase();
  if (!upper) return null;
  if (upper === 'STEADFAST') return CourierProvider.STEADFAST;
  if (upper === 'PATHAO') return CourierProvider.PATHAO;
  if (upper === 'REDX') return CourierProvider.REDX;
  if (upper === 'PAPERFLY') return CourierProvider.PAPERFLY;
  if (upper === 'CUSTOM') return CourierProvider.CUSTOM;
  return null;
}

@Injectable()
export class OrderRepository {
  constructor(private readonly prisma: PrismaService) {}

  private parseDateBound(raw?: string, isEndOfDay = false): Date | undefined {
    if (!raw) return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
      ? `${trimmed}${isEndOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z'}`
      : trimmed;
    const parsed = new Date(normalized);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }

  private buildWhereClause(options: {
    merchantId?: string;
    status?: OrderStatus;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    courier?: string;
    assignedStaffId?: string;
    handledByStaffId?: string;
  }) {
    const {
      merchantId,
      status,
      search,
      dateFrom,
      dateTo,
      courier,
      assignedStaffId,
      handledByStaffId,
    } = options;
    const where: any = {};

    if (merchantId) where.merchantId = merchantId;
    if (status) where.status = status;

    if (assignedStaffId && assignedStaffId.trim() && assignedStaffId !== 'ALL') {
      const cleanStaff = assignedStaffId.trim();
      if (cleanStaff.toUpperCase() === 'UNASSIGNED') {
        where.assignedStaffId = null;
      } else {
        where.assignedStaffId = cleanStaff;
      }
    }

    if (handledByStaffId && handledByStaffId.trim() && handledByStaffId !== 'ALL') {
      const cleanHandler = handledByStaffId.trim();
      where.AND = [
        ...(where.AND || []),
        {
          OR: [
            { lastHandledByStaffId: cleanHandler },
            { pickedByStaffId: cleanHandler },
            { packedByStaffId: cleanHandler },
            { dispatchedByStaffId: cleanHandler },
            { staffActivities: { some: { staffId: cleanHandler } } },
          ],
        },
      ];
    }

    if (courier && courier.trim()) {
      const upperCourier = courier.trim().toUpperCase();
      if (upperCourier === 'UNASSIGNED') {
        where.courierProvider = null;
      } else {
        const normalizedCourier = normalizeCourierProvider(courier);
        if (normalizedCourier) {
          where.courierProvider = normalizedCourier;
        }
      }
    }

    const fromDate = this.parseDateBound(dateFrom, false);
    const toDate = this.parseDateBound(dateTo, true);
    if (fromDate || toDate) {
      where.createdAt = {
        ...(fromDate && { gte: fromDate }),
        ...(toDate && { lte: toDate }),
      };
    }

    if (search) {
      where.OR = [
        { id: { contains: search, mode: 'insensitive' } },
        { externalOrderId: { contains: search, mode: 'insensitive' } },
        { customerName: { contains: search, mode: 'insensitive' } },
        { customerPhone: { contains: search } },
        { trackingCode: { contains: search, mode: 'insensitive' } },
        { memoCode: { contains: search, mode: 'insensitive' } },
        {
          items: {
            some: {
              OR: [
                { sku: { contains: search, mode: 'insensitive' } },
                { productTitle: { contains: search, mode: 'insensitive' } },
              ],
            },
          },
        },
      ];
    }

    return where;
  }

  private getStaffRelationsInclude() {
    return {
      assignedStaff: {
        select: {
          id: true,
          staffCode: true,
          name: true,
          designation: true,
          assignedStation: true,
        },
      },
      lastHandledByStaff: {
        select: {
          id: true,
          staffCode: true,
          name: true,
          designation: true,
        },
      },
      staffActivities: {
        orderBy: { createdAt: 'desc' as const },
        take: 20,
      },
    };
  }

  async findManyWithFilters(options: {
    merchantId?: string;
    status?: OrderStatus;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    courier?: string;
    assignedStaffId?: string;
    handledByStaffId?: string;
    limit?: number;
    offset?: number;
  }) {
    const { limit = 50, offset = 0 } = options;
    const where = this.buildWhereClause(options);

    return this.prisma.order.findMany({
      where,
      include: {
        merchant: {
          select: {
            merchantCode: true,
            businessName: true,
            email: true,
            phone: true,
            location: true,
            logoUrl: true,
          },
        },
        ...this.getStaffRelationsInclude(),
        items: {
          include: {
            variant: {
              include: {
                product: {
                  select: {
                    id: true,
                    title: true,
                    baseSku: true,
                    merchantId: true,
                    status: true,
                    imageUrl: true,
                  },
                },
                inventoryItems: {
                  include: {
                    location: true,
                  },
                  orderBy: {
                    updatedAt: 'desc',
                  },
                },
              },
            },
          },
        },
        fulfillments: true,
        orderReturn: true,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    });
  }

  async countWithFilters(options: {
    merchantId?: string;
    status?: OrderStatus;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    courier?: string;
    assignedStaffId?: string;
    handledByStaffId?: string;
  }) {
    const where = this.buildWhereClause(options);
    return this.prisma.order.count({ where });
  }

  async findById(id: string, merchantId?: string) {
    const cleanId = (id || '').replace(/^#/, '').trim();
    const where: any = {
      OR: [
        { id },
        { id: cleanId },
        { externalOrderId: id },
        { externalOrderId: cleanId },
        { externalOrderId: `#${cleanId}` },
      ],
    };
    if (merchantId) where.merchantId = merchantId;

    return this.prisma.order.findFirst({
      where,
      include: {
        merchant: {
          select: {
            id: true,
            merchantCode: true,
            businessName: true,
            email: true,
            phone: true,
            location: true,
            logoUrl: true,
            status: true,
          },
        },
        ...this.getStaffRelationsInclude(),
        items: {
          include: {
            variant: {
              include: {
                product: {
                  select: {
                    id: true,
                    title: true,
                    baseSku: true,
                    merchantId: true,
                    status: true,
                    imageUrl: true,
                  },
                },
                inventoryItems: {
                  include: {
                    location: true,
                  },
                  orderBy: {
                    updatedAt: 'desc',
                  },
                },
              },
            },
          },
        },
        fulfillments: true,
      },
    });
  }

  async countCustomerOrders(cleanPhone: string, status: OrderStatus | OrderStatus[]) {
    const statusClause = Array.isArray(status) ? { in: status } : status;
    const digits = String(cleanPhone || '').replace(/\D/g, '').slice(-11);
    const candidates = Array.from(
      new Set(
        digits.length === 11 && digits.startsWith('01')
          ? [digits, `88${digits}`, `+88${digits}`]
          : [cleanPhone],
      ),
    );
    return this.prisma.order.count({
      where: {
        OR: [
          { customerPhone: { in: candidates } },
          { customerPhone: { endsWith: cleanPhone } },
        ],
        status: statusClause,
      },
    });
  }

  async createOrderWithItems(
    data: {
      merchantId: string;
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
      status: OrderStatus;
      customerRiskScore: number;
      customerRiskLevel: string;
      totalAmount: number;
      codAmount: number;
      subtotal?: number;
      deliveryFee?: number;
      discount?: number;
      advancePayment?: number;
      paymentMethod?: string;
      paymentStatus?: string;
      advancePaymentMethod?: string;
      advanceTrxId?: string;
      timeline?: any;
      items: Array<{
        variantId?: string | null;
        sku?: string | null;
        productTitle?: string | null;
        variantLabel?: string | null;
        quantity: number;
        unitPrice: number;
        isVerifiedAtPacking?: boolean;
      }>;
    },
    txClient?: any,
  ) {
    const db = txClient ?? this.prisma;
    const totalAmount = isNaN(Number(data.totalAmount)) ? 0 : Number(data.totalAmount);
    const codAmount = isNaN(Number(data.codAmount)) ? totalAmount : Number(data.codAmount);
    const subtotal = isNaN(Number(data.subtotal)) ? totalAmount : Number(data.subtotal);
    const deliveryFee = isNaN(Number(data.deliveryFee)) ? 0 : Number(data.deliveryFee);
    const discount = isNaN(Number(data.discount)) ? 0 : Number(data.discount);
    const advancePayment = isNaN(Number(data.advancePayment)) ? 0 : Number(data.advancePayment);

    try {
      return await db.order.create({
        data: {
          merchant: { connect: { id: data.merchantId } },
          externalOrderId: data.externalOrderId,
          customerName: data.customerName,
          customerPhone: data.customerPhone,
          customerAddress: data.customerAddress,
          city: data.city || 'Dhaka',
          notes: data.notes?.trim() || null,
          personalNote: data.personalNote?.trim() || null,
          courierNote: data.courierNote?.trim() || null,
          memoCode: data.memoCode ? data.memoCode.trim().toUpperCase() : null,
          courierProvider: normalizeCourierProvider(data.courierProvider),
          status: data.status,
          customerRiskScore: data.customerRiskScore,
          customerRiskLevel: data.customerRiskLevel,
          totalAmount,
          codAmount,
          subtotal,
          deliveryFee,
          discount,
          advancePayment,
          paymentMethod: data.paymentMethod,
          paymentStatus: data.paymentStatus ?? 'Unpaid',
          advancePaymentMethod: data.advancePaymentMethod,
          advanceTrxId: data.advanceTrxId,
          timeline: data.timeline ?? undefined,
          items: {
            create: data.items.map((i) => ({
              variantId: i.variantId || null,
              sku: i.sku,
              productTitle: i.productTitle,
              variantLabel: i.variantLabel,
              quantity: Math.max(1, Number(i.quantity) || 1),
              unitPrice: isNaN(Number(i.unitPrice)) ? 0 : Number(i.unitPrice),
              isVerifiedAtPacking: i.isVerifiedAtPacking ?? false,
            })),
          },
        },
        include: {
          merchant: {
            select: {
              id: true,
              merchantCode: true,
              businessName: true,
              email: true,
              phone: true,
              location: true,
              logoUrl: true,
            },
          },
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
      });
    } catch (createErr: any) {
      if (txClient) {
        // Inside an interactive PostgreSQL transaction, any failed statement aborts the transaction;
        // rethrow immediately so the entire transaction (including stock reservation) rolls back cleanly.
        throw createErr;
      }
      console.warn('[OrderRepository] Full order insert failed, attempting safe fallback:', createErr.message);
      // Fallback: insert using minimal fields with connected merchant
      return await db.order.create({
        data: {
          merchant: { connect: { id: data.merchantId } },
          externalOrderId: data.externalOrderId,
          customerName: data.customerName,
          customerPhone: data.customerPhone,
          customerAddress: data.customerAddress,
          city: data.city || 'Dhaka',
          notes: data.notes?.trim() || null,
          personalNote: data.personalNote?.trim() || null,
          courierNote: data.courierNote?.trim() || null,
          memoCode: data.memoCode ? data.memoCode.trim().toUpperCase() : null,
          courierProvider: normalizeCourierProvider(data.courierProvider),
          status: data.status,
          totalAmount,
          codAmount,
          items: {
            create: data.items.map((i) => ({
              variantId: i.variantId || null,
              productTitle: i.productTitle,
              variantLabel: i.variantLabel,
              sku: i.sku,
              quantity: Math.max(1, Number(i.quantity) || 1),
              unitPrice: isNaN(Number(i.unitPrice)) ? 0 : Number(i.unitPrice),
              isVerifiedAtPacking: i.isVerifiedAtPacking ?? false,
            })),
          },
        },
        include: {
          merchant: {
            select: {
              id: true,
              merchantCode: true,
              businessName: true,
              email: true,
              phone: true,
              location: true,
              logoUrl: true,
            },
          },
          items: true,
        },
      });
    }
  }

  async updateStatus(
    id: string,
    status: OrderStatus,
    options?: {
      isMemoPrinted?: boolean;
      extraData?: Record<string, any>;
    },
  ) {
    const data: any = { status, ...(options?.extraData || {}) };
    if (status === OrderStatus.DELIVERED || status === OrderStatus.PARTIAL_DELIVERED) {
      data.deliveredAt = new Date();
    } else if (status === OrderStatus.RETURNED) {
      data.returnedAt = new Date();
    }
    if (options?.isMemoPrinted === true) {
      data.isMemoPrinted = true;
      data.memoPrintedAt = new Date();
    } else if (options?.isMemoPrinted === false) {
      data.isMemoPrinted = false;
      data.memoPrintedAt = null;
    }

    return this.prisma.order.update({
      where: { id },
      data,
      include: {
        merchant: {
          select: {
            id: true,
            merchantCode: true,
            businessName: true,
            email: true,
            phone: true,
            location: true,
            logoUrl: true,
          },
        },
        items: true,
        ...this.getStaffRelationsInclude(),
      },
    });
  }

  async verifyOrderItem(orderId: string, itemId: string, isVerified: boolean = true) {
    return this.prisma.orderItem.updateMany({
      where: {
        id: itemId,
        orderId,
      },
      data: {
        isVerifiedAtPacking: isVerified,
      },
    });
  }

  async updateOrderItemPickStatus(
    orderId: string,
    itemId: string,
    data: {
      isPicked: boolean;
      pickedAt: Date | null;
      pickedByStaffId: string | null;
      pickedByStaffName: string | null;
    },
  ) {
    return this.prisma.orderItem.updateMany({
      where: {
        id: itemId,
        orderId,
      },
      data: {
        isPicked: data.isPicked,
        pickedAt: data.pickedAt,
        pickedByStaffId: data.pickedByStaffId,
        pickedByStaffName: data.pickedByStaffName,
      },
    });
  }

  async lockBatchMemoPrintAndPack(
    orderIds: string[],
    packagingType: PackagingType,
    packagingCost: number,
    extraData?: Record<string, any>,
  ) {
    return this.prisma.order.updateMany({
      where: {
        id: { in: orderIds },
        memoPrintedAt: null,
        status: { in: [OrderStatus.ALLOCATED, OrderStatus.PICKING, OrderStatus.PACKED] },
      },
      data: {
        status: OrderStatus.PACKED,
        isMemoPrinted: true,
        memoPrintedAt: new Date(),
        packagingType,
        packagingCost,
        ...(extraData || {}),
      },
    });
  }

  async findAllocatedOrders(orderIds?: string[]) {
    const where: any = { status: OrderStatus.ALLOCATED };
    if (orderIds && orderIds.length > 0) {
      where.id = { in: orderIds };
    }

    return this.prisma.order.findMany({
      where,
      include: {
        items: {
          include: {
            variant: {
              include: {
                product: {
                  select: {
                    id: true,
                    title: true,
                    baseSku: true,
                    merchantId: true,
                    status: true,
                    imageUrl: true,
                  },
                },
                inventoryItems: {
                  include: {
                    location: true,
                  },
                  orderBy: {
                    updatedAt: 'desc',
                  },
                },
              },
            },
          },
        },
      },
    });
  }

  async updateOrderStatusMany(orderIds: string[], status: OrderStatus) {
    return this.prisma.order.updateMany({
      where: { id: { in: orderIds } },
      data: { status },
    });
  }

  async updateOrderCourier(
    orderId: string,
    courierProvider?: string | null,
    extraData?: Record<string, any>,
  ) {
    const normalized = normalizeCourierProvider(courierProvider);
    const existing = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: orderId }, { externalOrderId: orderId }],
      },
      select: { id: true, status: true },
    });
    if (!existing) return null;
    return this.prisma.order.update({
      where: { id: existing.id },
      data: { courierProvider: normalized, ...(extraData || {}) },
      include: {
        ...this.getStaffRelationsInclude(),
      },
    });
  }

  async updateOrderNotes(
    orderId: string,
    notesData: {
      personalNote?: string | null;
      courierNote?: string | null;
    },
    extraData?: Record<string, any>,
  ) {
    const cleanId = (orderId || '').replace(/^#/, '').trim();
    const existing = await this.prisma.order.findFirst({
      where: {
        OR: [
          { id: orderId },
          { id: cleanId },
          { externalOrderId: orderId },
          { externalOrderId: cleanId },
          { externalOrderId: `#${cleanId}` },
        ],
      },
      select: { id: true, status: true },
    });
    if (!existing) return null;

    const updateData: Record<string, any> = { ...(extraData || {}) };
    if (notesData.personalNote !== undefined) {
      updateData.personalNote = notesData.personalNote ? notesData.personalNote.trim() || null : null;
    }
    if (notesData.courierNote !== undefined) {
      updateData.courierNote = notesData.courierNote ? notesData.courierNote.trim() || null : null;
    }

    return this.prisma.order.update({
      where: { id: existing.id },
      data: updateData,
      include: {
        ...this.getStaffRelationsInclude(),
      },
    });
  }

  async findStaffByIdOrCode(identifier: string) {
    const clean = (identifier || '').trim();
    if (!clean) return null;
    return this.prisma.user.findFirst({
      where: {
        OR: [
          { id: clean },
          { staffCode: { equals: clean.toUpperCase(), mode: 'insensitive' } },
          { email: { equals: clean, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        staffCode: true,
        name: true,
        email: true,
        role: true,
        designation: true,
        assignedStation: true,
        isActive: true,
      },
    });
  }

  async assignStaffToOrder(
    orderId: string,
    staffId: string | null,
    assignedByName?: string | null,
  ) {
    return this.prisma.order.update({
      where: { id: orderId },
      data: {
        assignedStaffId: staffId,
        assignedAt: staffId ? new Date() : null,
        assignedByName: staffId ? assignedByName || 'Admin' : null,
      },
      include: {
        ...this.getStaffRelationsInclude(),
      },
    });
  }

  async recordStaffActivity(entry: {
    orderId: string;
    staffId?: string | null;
    staffCode?: string | null;
    staffName: string;
    action: string;
    fromStage?: string | null;
    toStage?: string | null;
    notes?: string | null;
  }) {
    return this.prisma.orderStaffActivity.create({
      data: {
        orderId: entry.orderId,
        staffId: entry.staffId || null,
        staffCode: entry.staffCode || null,
        staffName: entry.staffName,
        action: entry.action,
        fromStage: entry.fromStage || null,
        toStage: entry.toStage || null,
        notes: entry.notes || null,
      },
    });
  }

  async getOrderStaffActivities(orderId: string) {
    return this.prisma.orderStaffActivity.findMany({
      where: { orderId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }
}
