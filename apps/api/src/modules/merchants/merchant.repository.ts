import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MerchantStatus, UserRole } from '@fulfillio/contracts';

@Injectable()
export class MerchantRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(options: {
    status?: MerchantStatus;
    search?: string;
    limit?: number;
    offset?: number;
  }) {
    const { status, search, limit = 50, offset = 0 } = options;

    const where: any = {};
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { businessName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { merchantCode: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
      ];
    }

    return this.prisma.merchant.findMany({
      where,
      include: {
        users: { select: { name: true, email: true, role: true } },
        _count: {
          select: {
            orders: true,
            products: true,
            memoTemplates: true,
            inboundShipments: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    });
  }

  async countAll(options: { status?: MerchantStatus; search?: string }) {
    const { status, search } = options;
    const where: any = {};
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { businessName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { merchantCode: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
      ];
    }
    return this.prisma.merchant.count({ where });
  }

  async findById(id: string) {
    return this.prisma.merchant.findUnique({
      where: { id },
      include: {
        users: { select: { name: true, email: true, role: true } },
        memoTemplates: true,
        _count: {
          select: {
            orders: true,
            products: true,
            settlements: true,
            inboundShipments: true,
          },
        },
      },
    });
  }

  async findByIdOrCode(idOrCode: string) {
    const clean = (idOrCode || '').trim();
    if (!clean) return null;

    const codeCandidate = clean.toUpperCase();
    const codeFromLocalId = clean.toLowerCase().startsWith('m-')
      ? `MC-${clean.slice(2)}`.toUpperCase()
      : codeCandidate;

    return this.prisma.merchant.findFirst({
      where: {
        OR: [
          { id: clean },
          { merchantCode: { equals: codeCandidate, mode: 'insensitive' } },
          { merchantCode: { equals: codeFromLocalId, mode: 'insensitive' } },
          { email: clean.toLowerCase() },
        ],
      },
      include: {
        users: { select: { name: true, email: true, role: true } },
        memoTemplates: true,
        _count: {
          select: {
            orders: true,
            products: true,
            settlements: true,
            inboundShipments: true,
          },
        },
      },
    });
  }

  async findByCode(merchantCode: string) {
    return this.prisma.merchant.findUnique({
      where: { merchantCode },
      include: {
        users: { select: { name: true, email: true, role: true } },
      },
    });
  }

  async update(idOrCode: string, data: any) {
    const clean = (idOrCode || '').trim();
    const codeCandidate = clean.toUpperCase();
    const codeFromLocalId = clean.toLowerCase().startsWith('m-')
      ? `MC-${clean.slice(2)}`.toUpperCase()
      : codeCandidate;

    const existing = await this.prisma.merchant.findFirst({
      where: {
        OR: [
          { id: clean },
          { merchantCode: { equals: codeCandidate, mode: 'insensitive' } },
          { merchantCode: { equals: codeFromLocalId, mode: 'insensitive' } },
          { email: clean.toLowerCase() },
        ],
      },
    });

    if (!existing) {
      throw new NotFoundException(`Merchant '${idOrCode}' not found.`);
    }

    return this.prisma.merchant.update({
      where: { id: existing.id },
      data,
    });
  }

  async updateProfileWithEmail(
    merchantId: string,
    merchantData: Record<string, any>,
    emailChange: { newEmail: string; oldEmail?: string | null; actingUserId?: string },
  ) {
    const newEmail = emailChange.newEmail;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const merchantRoles = [UserRole.MERCHANT, UserRole.RESELLER];
        let targetUser: { id: string; email: string } | null = null;

        if (emailChange.actingUserId) {
          targetUser = await tx.user.findFirst({
            where: {
              id: emailChange.actingUserId,
              merchantId,
              role: { in: merchantRoles },
            },
            select: { id: true, email: true },
          });
        }

        if (!targetUser && emailChange.oldEmail?.trim()) {
          targetUser = await tx.user.findFirst({
            where: {
              merchantId,
              role: { in: merchantRoles },
              email: { equals: emailChange.oldEmail.trim(), mode: 'insensitive' },
            },
            select: { id: true, email: true },
          });
        }

        if (!targetUser) {
          targetUser = await tx.user.findFirst({
            where: {
              merchantId,
              role: { in: merchantRoles },
            },
            orderBy: { createdAt: 'asc' },
            select: { id: true, email: true },
          });
        }

        const existingMerchantConflict = await tx.merchant.findFirst({
          where: {
            email: { equals: newEmail, mode: 'insensitive' },
            id: { not: merchantId },
          },
          select: { id: true },
        });
        if (existingMerchantConflict) {
          throw new ConflictException(
            `Email '${newEmail}' is already in use by another account.`,
          );
        }

        const existingUserConflict = await tx.user.findFirst({
          where: {
            email: { equals: newEmail, mode: 'insensitive' },
            ...(targetUser ? { id: { not: targetUser.id } } : {}),
          },
          select: { id: true },
        });
        if (existingUserConflict) {
          throw new ConflictException(
            `Email '${newEmail}' is already in use by another account.`,
          );
        }

        const updatedMerchant = await tx.merchant.update({
          where: { id: merchantId },
          data: {
            ...merchantData,
            email: newEmail,
          },
        });

        if (targetUser) {
          await tx.user.update({
            where: { id: targetUser.id },
            data: { email: newEmail },
          });
        }

        return updatedMerchant;
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictException(
          `Email '${newEmail}' is already in use by another account.`,
        );
      }
      throw err;
    }
  }

  async getDashboardCounts(merchantId: string) {
    const [totalOrders, pendingOrders, totalProducts, memoTemplates, inboundShipments] =
      await Promise.all([
        this.prisma.order.count({ where: { merchantId } }),
        this.prisma.order.count({ where: { merchantId, status: 'PENDING' } }),
        this.prisma.product.count({ where: { merchantId } }),
        this.prisma.memoTemplate.findMany({
          where: { merchantId },
          select: { id: true, memoCode: true, name: true, isDefault: true, updatedAt: true },
        }),
        this.prisma.inboundShipment.count({ where: { merchantId } }),
      ]);

    return {
      totalOrders,
      pendingOrders,
      totalProducts,
      inboundShipments,
      memoTemplates,
    };
  }

  async findWebhookDeliveryLogs(merchantId: string, limit = 25) {
    return this.prisma.webhookDeliveryLog.findMany({
      where: { merchantId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async createWebhookDeliveryLog(data: {
    merchantId: string;
    event: string;
    payload: any;
    endpointUrl: string;
    attempts: number;
    statusCode: number | null;
    responseBody: string | null;
    isSuccess: boolean;
    failedReason: string | null;
    nextRetryAt?: Date | null;
  }) {
    return this.prisma.webhookDeliveryLog.create({
      data,
    });
  }

  async findActiveApiKeyHashes(merchantId: string): Promise<string[]> {
    const model = (this.prisma as any).merchantApiKey;
    if (!model?.findMany) {
      return [];
    }
    const rows = await model.findMany({
      where: { merchantId, isActive: true },
      select: { keyHash: true },
    });
    if (!Array.isArray(rows)) {
      return [];
    }
    return rows
      .map((row: any) => row?.keyHash)
      .filter((hash: unknown): hash is string => typeof hash === 'string' && hash.length > 0);
  }
}
