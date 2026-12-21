import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { OrderStatus, PackagingType } from '@fulfillio/contracts';

export class ActorMetadataDto {
  @IsOptional()
  @IsString()
  actorStaffId?: string;
}

export class CreateOrderItemDto {
  @IsOptional()
  @IsString()
  variantId?: string | null;

  @IsOptional()
  @IsString()
  productId?: string | null;

  @IsOptional()
  @IsString()
  sku?: string | null;

  @IsOptional()
  @IsString()
  title?: string | null;

  @IsOptional()
  @IsString()
  productTitle?: string | null;

  @IsOptional()
  @IsString()
  variantLabel?: string | null;

  @IsOptional()
  @IsString()
  variant?: string | null;

  @IsOptional()
  @IsString()
  color?: string | null;

  @IsOptional()
  @IsString()
  size?: string | null;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice?: number;
}

export class CreateOrderDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  idempotencyKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  externalOrderId?: string;

  @IsString()
  @IsNotEmpty({ message: 'customerName is required' })
  @MaxLength(160)
  customerName: string;

  @IsString()
  @IsNotEmpty({ message: 'customerPhone is required' })
  @MaxLength(40)
  customerPhone: string;

  @IsString()
  @IsNotEmpty({ message: 'customerAddress is required' })
  @MaxLength(500)
  customerAddress: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  personalNote?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  courierNote?: string;

  @IsString()
  @IsNotEmpty({ message: 'memoCode is required' })
  @MaxLength(80)
  memoCode: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  courierProvider?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  totalAmount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  codAmount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  subtotal?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  deliveryFee?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  discount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  advancePayment?: number;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  paymentMethod?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  paymentStatus?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  advancePaymentMethod?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  advanceTrxId?: string;

  @IsOptional()
  timeline?: any;

  @IsOptional()
  @IsBoolean()
  allowBackorder?: boolean;

  @IsArray()
  @ArrayMinSize(1, { message: 'Order must contain at least one item' })
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];
}

export class BulkCreateOrdersDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'Provide a non-empty orders array' })
  @ArrayMaxSize(500, {
    message: 'Bulk order import is limited to a maximum of 500 orders per request',
  })
  @ValidateNested({ each: true })
  @Type(() => CreateOrderDto)
  orders: CreateOrderDto[];
}

export class BulkAssignStaffDto extends ActorMetadataDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  orderIds: string[];

  @IsOptional()
  @IsString()
  staffId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class AssignStaffDto extends ActorMetadataDto {
  @IsOptional()
  @IsString()
  staffId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateOrderStatusDto extends ActorMetadataDto {
  @IsEnum(OrderStatus)
  status: OrderStatus;

  @IsOptional()
  @IsBoolean()
  isMemoPrinted?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateOrderCourierDto extends ActorMetadataDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  courierProvider?: string | null;
}

export class UpdateOrderNotesDto extends ActorMetadataDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  personalNote?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  courierNote?: string | null;
}

export class VerifyOrderItemDto {
  @IsOptional()
  @IsBoolean()
  isVerified?: boolean;
}

export class PickOrderItemDto extends ActorMetadataDto {
  @IsOptional()
  @IsBoolean()
  isPicked?: boolean;
}

export class BatchPrintLockDto extends ActorMetadataDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  orderIds: string[];

  @IsOptional()
  @IsEnum(PackagingType)
  packagingType?: PackagingType;
}

export class CancelOrderDto extends ActorMetadataDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class RevertOrderToPendingDto extends ActorMetadataDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class WavePickDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  orderIds?: string[];
}
