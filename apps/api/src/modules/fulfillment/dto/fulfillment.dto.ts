import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { FulfillmentStatus } from '../fulfillment.service';

const FULFILLMENT_STATUS_VALUES: FulfillmentStatus[] = [
  'PENDING',
  'PICKING',
  'PACKING',
  'SHIPPED',
  'COMPLETED',
  'CANCELLED',
];

export class InitiateFulfillmentDto {
  @IsString()
  @IsNotEmpty({ message: 'orderId is required' })
  orderId: string;

  @IsString()
  @IsNotEmpty({ message: 'warehouseId is required' })
  warehouseId: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  assignedTo?: string;

  @IsOptional()
  @IsString()
  merchantId?: string;
}

export class TransitionFulfillmentDto {
  @IsEnum(FULFILLMENT_STATUS_VALUES, {
    message: `status must be one of: ${FULFILLMENT_STATUS_VALUES.join(', ')}`,
  })
  status: FulfillmentStatus;
}
