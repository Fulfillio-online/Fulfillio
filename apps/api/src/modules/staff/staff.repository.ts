import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { OrderStatus, UserRole } from '@fulfillio/contracts';

const STAFF_ROLES: UserRole[] = [UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT];

const ACTIVE_PIPELINE_STATUSES: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.ALLOCATED,
  OrderStatus.PICKING,
  OrderStatus.PACKED,
  OrderStatus.ON_HOLD_STOCK,
  OrderStatus.ON_HOLD_FRAUD,
];

@Injectable()
export class StaffRepository {
  constructor(private readonly prisma: PrismaService) {}

  async generateNextStaffCode(): Promise<string> {
    const existing = await this.prisma.user.findMany({
      where: { staffCode: { startsWith: 'STF-' } },
      select: { staffCode: true },
    });
    const maxNum = existing.reduce((max, row) => {
      const num = parseInt(String(row.staffCode || '').replace(/[^0-9]/g, ''), 10);
      return Number.isFinite(num) && num > max ? num : max;
    }, 0);
    return `STF-${String(maxNum + 1).padStart(3, '0')}`;
  }

  async findMany(filters?: {
    search?: string;
    isActive?: boolean;
    shift?: string;
    department?: string;
    role?: UserRole;
  }) {
    if (filters?.role && !STAFF_ROLES.includes(filters.role)) {
      return [];
    }

    const where: any = {
      role: filters?.role ? filters.role : { in: STAFF_ROLES },
    };

    if (filters?.isActive !== undefined) {
      where.isActive = filters.isActive;
    }
    if (filters?.shift && filters.shift !== 'ALL') {
      where.shift = { contains: filters.shift, mode: 'insensitive' };
    }
    if (filters?.department && filters.department !== 'ALL') {
      where.department = { contains: filters.department, mode: 'insensitive' };
    }
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { staffCode: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
        { designation: { contains: q, mode: 'insensitive' } },
        { assignedStation: { contains: q, mode: 'insensitive' } },
      ];
    }

    return this.prisma.user.findMany({
      where,
      select: {
        id: true,
        staffCode: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        designation: true,
        department: true,
        shift: true,
        assignedStation: true,
        assignedZone: true,
        assignedBins: true,
        isActive: true,
        avatarUrl: true,
        notes: true,
        lastActiveAt: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async getStaffWorkloadStats(staffIds: string[]) {
    if (staffIds.length === 0) return new Map<string, any>();

    const [assignedGroups, pickedGroups, packedGroups, dispatchedGroups, handledGroups] =
      await Promise.all([
        this.prisma.order.groupBy({
          by: ['assignedStaffId'],
          where: {
            assignedStaffId: { in: staffIds },
            status: { in: ACTIVE_PIPELINE_STATUSES },
          },
          _count: { id: true },
        }),
        this.prisma.order.groupBy({
          by: ['pickedByStaffId'],
          where: { pickedByStaffId: { in: staffIds } },
          _count: { id: true },
        }),
        this.prisma.order.groupBy({
          by: ['packedByStaffId'],
          where: { packedByStaffId: { in: staffIds } },
          _count: { id: true },
        }),
        this.prisma.order.groupBy({
          by: ['dispatchedByStaffId'],
          where: { dispatchedByStaffId: { in: staffIds } },
          _count: { id: true },
        }),
        this.prisma.orderStaffActivity.groupBy({
          by: ['staffId'],
          where: {
            staffId: { in: staffIds },
            action: {
              in: [
                'PICKED',
                'PUT_ON_HOLD',
                'RESUMED_PICK',
                'PACKED_AND_PRINTED',
                'COURIER_BOOKED',
                'HANDED_OVER',
                'CANCELLED',
              ],
            },
          },
          _count: { id: true },
        }),
      ]);

    const map = new Map<
      string,
      {
        assignedActive: number;
        pickedCount: number;
        packedCount: number;
        dispatchedCount: number;
        totalHandled: number;
      }
    >();

    for (const id of staffIds) {
      map.set(id, {
        assignedActive: 0,
        pickedCount: 0,
        packedCount: 0,
        dispatchedCount: 0,
        totalHandled: 0,
      });
    }

    for (const g of assignedGroups) {
      if (g.assignedStaffId && map.has(g.assignedStaffId)) {
        map.get(g.assignedStaffId)!.assignedActive = g._count.id;
      }
    }
    for (const g of pickedGroups) {
      if (g.pickedByStaffId && map.has(g.pickedByStaffId)) {
        map.get(g.pickedByStaffId)!.pickedCount = g._count.id;
      }
    }
    for (const g of packedGroups) {
      if (g.packedByStaffId && map.has(g.packedByStaffId)) {
        map.get(g.packedByStaffId)!.packedCount = g._count.id;
      }
    }
    for (const g of dispatchedGroups) {
      if (g.dispatchedByStaffId && map.has(g.dispatchedByStaffId)) {
        map.get(g.dispatchedByStaffId)!.dispatchedCount = g._count.id;
      }
    }
    for (const g of handledGroups) {
      if (g.staffId && map.has(g.staffId)) {
        map.get(g.staffId)!.totalHandled = g._count.id;
      }
    }

    // Fallback: ensure totalHandled is at least the sum of stage stamps
    for (const [, stat] of map.entries()) {
      const stageSum = stat.pickedCount + stat.packedCount + stat.dispatchedCount;
      if (stat.totalHandled < stageSum) {
        stat.totalHandled = stageSum;
      }
    }

    return map;
  }

  async findById(id: string) {
    const clean = (id || '').trim();
    if (!clean) return null;
    return this.prisma.user.findFirst({
      where: {
        role: { in: STAFF_ROLES },
        OR: [{ id: clean }, { staffCode: clean.toUpperCase() }],
      },
    });
  }

  async findByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
    });
  }

  async findByStaffCode(staffCode: string) {
    return this.prisma.user.findUnique({
      where: { staffCode: staffCode.trim().toUpperCase() },
    });
  }

  async create(data: {
    staffCode: string;
    name: string;
    email: string;
    phone?: string | null;
    passwordHash: string;
    workerPin?: string | null;
    role: UserRole;
    designation?: string | null;
    department?: string | null;
    shift?: string | null;
    assignedStation?: string | null;
    assignedZone?: string | null;
    assignedBins?: string[];
    isActive: boolean;
    notes?: string | null;
  }) {
    return this.prisma.user.create({
      data,
    });
  }

  async update(id: string, data: Record<string, any>) {
    return this.prisma.user.update({
      where: { id },
      data,
    });
  }

  async delete(id: string) {
    return this.prisma.user.delete({
      where: { id },
    });
  }

  async findStaffOrdersAndActivities(staffId: string) {
    const [assignedOrders, handledOrders, activities] = await Promise.all([
      this.prisma.order.findMany({
        where: { assignedStaffId: staffId },
        include: {
          merchant: { select: { merchantCode: true, businessName: true } },
          items: { select: { id: true, sku: true, productTitle: true, quantity: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
      this.prisma.order.findMany({
        where: {
          OR: [
            { lastHandledByStaffId: staffId },
            { pickedByStaffId: staffId },
            { packedByStaffId: staffId },
            { dispatchedByStaffId: staffId },
          ],
        },
        include: {
          merchant: { select: { merchantCode: true, businessName: true } },
          items: { select: { id: true, sku: true, productTitle: true, quantity: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
      this.prisma.orderStaffActivity.findMany({
        where: { staffId },
        include: {
          order: {
            select: {
              id: true,
              externalOrderId: true,
              customerName: true,
              status: true,
              codAmount: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);

    return { assignedOrders, handledOrders, activities };
  }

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

  async findProductFulfillmentAudit(filters?: {
    search?: string;
    staffId?: string;
    stage?: string;
    merchantCode?: string;
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(filters?.page || 1));
    const limit = Math.min(200, Math.max(1, Number(filters?.limit || 50)));
    const skip = (page - 1) * limit;

    const orderWhere: any = {};

    if (filters?.merchantCode && filters.merchantCode !== 'ALL') {
      orderWhere.merchant = {
        merchantCode: { equals: filters.merchantCode.trim(), mode: 'insensitive' },
      };
    }

    const fromDate = this.parseDateBound(filters?.dateFrom, false);
    const toDate = this.parseDateBound(filters?.dateTo, true);
    if (fromDate || toDate) {
      orderWhere.createdAt = {
        ...(fromDate ? { gte: fromDate } : {}),
        ...(toDate ? { lte: toDate } : {}),
      };
    }

    if (filters?.staffId && filters.staffId !== 'ALL') {
      const cleanStaff = filters.staffId.trim();
      orderWhere.AND = [
        ...(orderWhere.AND || []),
        {
          OR: [
            { pickedByStaffId: cleanStaff },
            { packedByStaffId: cleanStaff },
            { dispatchedByStaffId: cleanStaff },
            { pickedByStaffName: { equals: cleanStaff, mode: 'insensitive' } },
            { packedByStaffName: { equals: cleanStaff, mode: 'insensitive' } },
            { dispatchedByStaffName: { equals: cleanStaff, mode: 'insensitive' } },
          ],
        },
      ];
    }

    if (filters?.stage && filters.stage !== 'ALL') {
      const st = filters.stage.toUpperCase();
      if (st === 'PICKED') {
        orderWhere.pickedByStaffName = { not: null };
      } else if (st === 'PACKED') {
        orderWhere.packedByStaffName = { not: null };
      } else if (st === 'HANDED_OVER') {
        orderWhere.dispatchedByStaffName = { not: null };
      } else if (st === 'COMPLETED_ALL_3') {
        orderWhere.pickedByStaffName = { not: null };
        orderWhere.packedByStaffName = { not: null };
        orderWhere.dispatchedByStaffName = { not: null };
      } else if (st === 'PENDING_PICK') {
        orderWhere.pickedByStaffName = null;
      }
    }

    const itemWhere: any = {};
    if (Object.keys(orderWhere).length > 0) {
      itemWhere.order = orderWhere;
    }

    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim();
      itemWhere.AND = [
        ...(itemWhere.AND || []),
        {
          OR: [
            { sku: { contains: q, mode: 'insensitive' } },
            { productTitle: { contains: q, mode: 'insensitive' } },
            { variantLabel: { contains: q, mode: 'insensitive' } },
            { variant: { sku: { contains: q, mode: 'insensitive' } } },
            { variant: { product: { title: { contains: q, mode: 'insensitive' } } } },
            { order: { id: { contains: q, mode: 'insensitive' } } },
            { order: { externalOrderId: { contains: q, mode: 'insensitive' } } },
            { order: { customerName: { contains: q, mode: 'insensitive' } } },
            { order: { customerPhone: { contains: q } } },
            { order: { trackingCode: { contains: q, mode: 'insensitive' } } },
            { order: { pickedByStaffName: { contains: q, mode: 'insensitive' } } },
            { order: { packedByStaffName: { contains: q, mode: 'insensitive' } } },
            { order: { dispatchedByStaffName: { contains: q, mode: 'insensitive' } } },
          ],
        },
      ];
    }

    const [items, total, pickedItems, packedItems, handedOverItems] = await Promise.all([
      this.prisma.orderItem.findMany({
        where: itemWhere,
        include: {
          variant: {
            include: {
              product: {
                select: {
                  id: true,
                  title: true,
                  imageUrl: true,
                  baseSku: true,
                },
              },
            },
          },
          order: {
            select: {
              id: true,
              externalOrderId: true,
              status: true,
              customerName: true,
              customerPhone: true,
              courierProvider: true,
              trackingCode: true,
              consignmentId: true,
              isMemoPrinted: true,
              pickedByStaffId: true,
              pickedByStaffName: true,
              pickedAt: true,
              packedByStaffId: true,
              packedByStaffName: true,
              packedAt: true,
              dispatchedByStaffId: true,
              dispatchedByStaffName: true,
              dispatchedAt: true,
              createdAt: true,
              updatedAt: true,
              merchant: {
                select: {
                  merchantCode: true,
                  businessName: true,
                },
              },
            },
          },
        },
        orderBy: [{ order: { createdAt: 'desc' } }, { id: 'asc' }],
        take: limit,
        skip,
      }),
      this.prisma.orderItem.count({ where: itemWhere }),
      this.prisma.orderItem.count({
        where: {
          ...itemWhere,
          order: { ...(itemWhere.order || {}), pickedByStaffName: { not: null } },
        },
      }),
      this.prisma.orderItem.count({
        where: {
          ...itemWhere,
          order: { ...(itemWhere.order || {}), packedByStaffName: { not: null } },
        },
      }),
      this.prisma.orderItem.count({
        where: {
          ...itemWhere,
          order: { ...(itemWhere.order || {}), dispatchedByStaffName: { not: null } },
        },
      }),
    ]);

    // Batch resolve staffCode for all referenced staff IDs
    const staffIdSet = new Set<string>();
    for (const item of items) {
      if (item.order.pickedByStaffId) staffIdSet.add(item.order.pickedByStaffId);
      if (item.order.packedByStaffId) staffIdSet.add(item.order.packedByStaffId);
      if (item.order.dispatchedByStaffId) staffIdSet.add(item.order.dispatchedByStaffId);
    }

    const staffCodeMap = new Map<string, string | null>();
    if (staffIdSet.size > 0) {
      const users = await this.prisma.user.findMany({
        where: { id: { in: Array.from(staffIdSet) } },
        select: { id: true, staffCode: true },
      });
      for (const u of users) {
        staffCodeMap.set(u.id, u.staffCode || null);
      }
    }

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      summary: {
        totalItems: total,
        pickedItems,
        packedItems,
        handedOverItems,
      },
      staffCodeMap,
    };
  }
}
