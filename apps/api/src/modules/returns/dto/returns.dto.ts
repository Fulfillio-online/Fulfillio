import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CourierProvider, OrderReturnStatus } from '@fulfillio/contracts';

export class CreateOrderReturnRequestDto {
  @IsString()
  @IsNotEmpty({ message: 'orderId is required' })
  orderId: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  source?: string;

  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;
}

export class AssignReturnCourierDto {
  @IsEnum(CourierProvider, { message: 'courier must be a valid CourierProvider' })
  courier: CourierProvider;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  trackingCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class UpdateReturnTransitStatusDto {
  @IsEnum(OrderReturnStatus, { message: 'status must be a valid OrderReturnStatus' })
  status: OrderReturnStatus;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  courierStatus?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class RestockCancelledOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  binCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class IntakeReturnDto {
  @IsString()
  @IsNotEmpty({ message: 'orderId is required' })
  orderId: string;

  @IsBoolean({ message: 'isUndamaged must be a boolean' })
  isUndamaged: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reasonNotes?: string;
}

export class QcDecisionItemDto {
  @IsString()
  @IsNotEmpty({ message: 'variantId is required' })
  variantId: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  restockGoodQty?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  quarantineDamageQty?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  restockQty?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  damagedQty?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class QcInspectDto {
  @IsString()
  @IsNotEmpty({ message: 'orderId is required' })
  orderId: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  binCode?: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'Provide at least one QC decision item' })
  @ValidateNested({ each: true })
  @Type(() => QcDecisionItemDto)
  decisions: QcDecisionItemDto[];
}
