import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MemoTemplateLayout } from '@fulfillio/contracts';

const MERCHANT_SELECT = {
  id: true,
  merchantCode: true,
  businessName: true,
  email: true,
  phone: true,
  location: true,
  logoUrl: true,
} as const;

@Injectable()
export class MemoEngineRepository {
  constructor(private readonly prisma: PrismaService) {}

  async resolveMerchantId(merchantIdOrCode: string): Promise<string | null> {
    const clean = (merchantIdOrCode || '').trim();
    if (!clean) return null;
    const merchant = await this.prisma.merchant.findFirst({
      where: {
        OR: [
          { id: clean },
          { merchantCode: { equals: clean, mode: 'insensitive' } },
        ],
      },
      select: { id: true },
    });
    return merchant?.id ?? null;
  }

  async findByCode(merchantId: string, memoCode: string) {
    return this.prisma.memoTemplate.findUnique({
      where: {
        merchantId_memoCode: {
          merchantId,
          memoCode: memoCode.toUpperCase(),
        },
      },
    });
  }

  async findDefault(merchantId: string) {
    return this.prisma.memoTemplate.findFirst({
      where: { merchantId, isDefault: true },
    });
  }

  async unsetDefault(merchantId: string) {
    return this.prisma.memoTemplate.updateMany({
      where: { merchantId, isDefault: true },
      data: { isDefault: false },
    });
  }

  async create(data: {
    merchantId: string;
    memoCode: string;
    name: string;
    isDefault: boolean;
    layout: MemoTemplateLayout;
  }) {
    return this.prisma.memoTemplate.create({
      data: {
        merchantId: data.merchantId,
        memoCode: data.memoCode.toUpperCase(),
        name: data.name,
        isDefault: data.isDefault,
        layout: data.layout as any,
      },
      include: {
        merchant: {
          select: MERCHANT_SELECT,
        },
      },
    });
  }

  async listByMerchant(merchantId?: string) {
    return this.prisma.memoTemplate.findMany({
      where: merchantId ? { merchantId } : undefined,
      include: {
        merchant: {
          select: MERCHANT_SELECT,
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findByIdForMerchant(merchantId: string, id: string) {
    return this.prisma.memoTemplate.findFirst({
      where: { id, merchantId },
    });
  }

  async setDefaultById(merchantId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.memoTemplate.updateMany({
        where: { merchantId, isDefault: true },
        data: { isDefault: false },
      });
      return tx.memoTemplate.update({
        where: { id },
        data: { isDefault: true },
        include: {
          merchant: {
            select: MERCHANT_SELECT,
          },
        },
      });
    });
  }

  async updateById(
    merchantId: string,
    id: string,
    data: {
      name?: string;
      isDefault?: boolean;
      layout?: MemoTemplateLayout;
    },
  ) {
    return this.prisma.$transaction(async (tx) => {
      if (data.isDefault === true) {
        await tx.memoTemplate.updateMany({
          where: { merchantId, isDefault: true, NOT: { id } },
          data: { isDefault: false },
        });
      }
      return tx.memoTemplate.update({
        where: { id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.isDefault !== undefined ? { isDefault: data.isDefault } : {}),
          ...(data.layout !== undefined ? { layout: data.layout as any } : {}),
        },
        include: {
          merchant: {
            select: MERCHANT_SELECT,
          },
        },
      });
    });
  }

  async deleteById(id: string) {
    return this.prisma.memoTemplate.delete({
      where: { id },
    });
  }

  async findOrderWithItemsAndMerchant(orderId: string) {
    return this.prisma.order.findUnique({
      where: { id: orderId },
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
  }
}
