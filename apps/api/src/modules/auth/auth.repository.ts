import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { UserRole } from '@fulfillio/contracts';

@Injectable()
export class AuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findUserByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      include: { merchant: true },
    });
  }

  async findUserByEmailOrStaffCode(identifier: string) {
    const clean = (identifier || '').trim();
    if (!clean) return null;
    return this.prisma.user.findFirst({
      where: {
        OR: [
          { email: { equals: clean, mode: 'insensitive' } },
          { staffCode: { equals: clean.toUpperCase(), mode: 'insensitive' } },
        ],
      },
      include: { merchant: true },
    });
  }

  async findUserById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      include: { merchant: true },
    });
  }

  async findOperatorByCodeOrEmail(operatorCode: string) {
    const clean = (operatorCode || '').trim();
    if (!clean) return null;
    return this.prisma.user.findFirst({
      where: {
        role: { in: [UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT] },
        OR: [
          { staffCode: { equals: clean.toUpperCase(), mode: 'insensitive' } },
          { email: { equals: clean, mode: 'insensitive' } },
        ],
      },
      include: { merchant: true },
    });
  }

  async touchLastActive(userId: string) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { lastActiveAt: new Date() },
    });
  }

  async updateWorkerPinHash(userId: string, workerPin: string) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { workerPin },
    });
  }

  async registerMerchantWithUser(data: {
    businessName: string;
    ownerName?: string;
    email: string;
    phone?: string;
    passwordHash: string;
  }) {
    return this.prisma.$transaction(async (tx) => {
      const existingMerchants = await tx.merchant.findMany({ select: { merchantCode: true } });
      const maxNum = existingMerchants.reduce((max, m) => {
        const num = parseInt(m.merchantCode.replace(/[^0-9]/g, ''), 10);
        return Number.isFinite(num) && num > max ? num : max;
      }, 105);
      const merchantCode = `MC-${maxNum + 1}`;

      const normalizedEmail = data.email.trim().toLowerCase();
      const merchant = await tx.merchant.create({
        data: {
          merchantCode,
          businessName: data.businessName.trim(),
          ownerName: (data.ownerName || data.businessName).trim(),
          email: normalizedEmail,
          phone: data.phone?.trim(),
          status: 'PENDING',
        },
      });

      const user = await tx.user.create({
        data: {
          merchantId: merchant.id,
          name: (data.ownerName || data.businessName).trim(),
          email: normalizedEmail,
          passwordHash: data.passwordHash,
          role: UserRole.MERCHANT,
        },
      });

      return {
        merchantId: merchant.id,
        merchantCode: merchant.merchantCode,
        businessName: merchant.businessName,
        ownerName: user.name,
        email: merchant.email,
        phone: merchant.phone,
        userId: user.id,
        status: merchant.status,
      };
    });
  }

  async getMerchantApiKeyHash(merchantId: string): Promise<string | null> {
    const merchant = await this.prisma.merchant.findUnique({
      where: { id: merchantId },
      select: { apiKeyHash: true },
    });
    return merchant?.apiKeyHash || null;
  }

  async updateMerchantApiKey(merchantId: string, apiKeyHash: string) {
    return this.prisma.merchant.update({
      where: { id: merchantId },
      data: { apiKeyHash },
    });
  }
}
