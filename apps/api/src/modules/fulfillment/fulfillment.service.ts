import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { FulfillmentRepository } from './fulfillment.repository';

export type FulfillmentStatus = 'PENDING' | 'PICKING' | 'PACKING' | 'SHIPPED' | 'COMPLETED' | 'CANCELLED';

const VALID_TRANSITIONS: Record<FulfillmentStatus, FulfillmentStatus[]> = {
  PENDING:   ['PICKING', 'CANCELLED'],
  PICKING:   ['PACKING', 'CANCELLED'],
  PACKING:   ['SHIPPED', 'CANCELLED'],
  SHIPPED:   ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

@Injectable()
export class FulfillmentService {
  constructor(private readonly fulfillmentRepo: FulfillmentRepository) {}

  async getAll(merchantId?: string, status?: string) {
    return this.fulfillmentRepo.findAll(merchantId, { status });
  }

  async getByOrder(merchantId: string | undefined, orderId: string) {
    const fulfillment = await this.fulfillmentRepo.findByOrderId(merchantId, orderId);
    if (!fulfillment) throw new NotFoundException(`No fulfillment record for order ${orderId}`);
    return fulfillment;
  }

  async initiate(
    merchantId: string | undefined,
    body: { orderId: string; warehouseId: string; assignedTo?: string },
  ) {
    const order = await this.fulfillmentRepo.findOrderForFulfillment(body.orderId, merchantId);
    if (!order) {
      throw new NotFoundException(`Order '${body.orderId}' not found.`);
    }
    return this.fulfillmentRepo.create({
      merchantId: order.merchantId,
      orderId: order.id,
      warehouseId: body.warehouseId,
      assignedTo: body.assignedTo,
    });
  }

  async transition(merchantId: string | undefined, fulfillmentId: string, toStatus: FulfillmentStatus) {
    const record = await this.fulfillmentRepo.findById(fulfillmentId, merchantId);
    if (!record) throw new NotFoundException('Fulfillment not found');

    const currentStatus = record.status as FulfillmentStatus;
    const allowed = VALID_TRANSITIONS[currentStatus] ?? [];
    if (!allowed.includes(toStatus)) {
      throw new BadRequestException(`Cannot transition from ${currentStatus} -> ${toStatus}`);
    }

    await this.fulfillmentRepo.updateStatus(record.merchantId, fulfillmentId, toStatus);
    return { fulfillmentId, from: currentStatus, to: toStatus };
  }
}
