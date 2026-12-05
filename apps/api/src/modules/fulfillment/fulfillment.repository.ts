import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class FulfillmentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findOrderForFulfillment(orderId: string, merchantId?: string) {
    return this.prisma.order.findFirst({
      where: {
        id: orderId,
        ...(merchantId ? { merchantId } : {}),
      },
      select: { id: true, merchantId: true, status: true },
    });
  }

  async findById(id: string, merchantId?: string) {
    return this.prisma.fulfillment.findFirst({
      where: {
        id,
        ...(merchantId ? { merchantId } : {}),
      },
    });
  }

  async findByOrderId(merchantId: string | undefined, orderId: string) {
    return this.prisma.fulfillment.findFirst({
      where: {
        orderId,
        ...(merchantId ? { merchantId } : {}),
      },
      include: { order: true },
    });
  }

  async findAll(merchantId?: string, filters?: { status?: string }) {
    return this.prisma.fulfillment.findMany({
      where: {
        ...(merchantId ? { merchantId } : {}),
        ...(filters?.status ? { status: filters.status as any } : {}),
      },
      include: { order: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(data: {
    merchantId: string;
    orderId: string;
    warehouseId: string;
    assignedTo?: string;
  }) {
    return this.prisma.fulfillment.create({
      data: {
        ...data,
        status: 'PENDING',
      },
    });
  }

  async updateStatus(merchantId: string, fulfillmentId: string, status: string) {
    return this.prisma.fulfillment.updateMany({
      where: { id: fulfillmentId, merchantId },
      data: { status: status as any, updatedAt: new Date() },
    });
  }
}
