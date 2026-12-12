import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { CourierConnectionStatus } from '@fulfillio/contracts';

export class UpsertCourierIntegrationDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  displayName?: string;

  @IsOptional()
  @IsEnum(CourierConnectionStatus)
  status?: CourierConnectionStatus;

  @IsOptional()
  @IsBoolean()
  isSandbox?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  baseUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  storeId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  webhookSecret?: string | null;

  @IsOptional()
  @IsObject()
  credentials?: Record<string, string>;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  codChargePercent?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  insideDhakaRate?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  outsideDhakaRate?: number;

  @IsOptional()
  @IsBoolean()
  autoBookingEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  allowPipelineOverride?: boolean;
}

export class BookConsignmentDto {
  @IsString()
  @IsNotEmpty()
  orderId: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  provider?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @Type(() => Number)
  @IsIn([0, 1])
  deliveryType?: 0 | 1;

  @IsOptional()
  @IsBoolean()
  exchange?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  alternativePhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  recipientEmail?: string;

  @IsOptional()
  @IsBoolean()
  forceRebook?: boolean;

  @IsOptional()
  @IsString()
  actorStaffId?: string;
}

export class BookBulkConsignmentsDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  orderIds: string[];

  @IsOptional()
  @IsString()
  @MaxLength(60)
  provider?: string;

  @IsOptional()
  @IsString()
  actorStaffId?: string;
}

export class CourierReturnRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class SimulateCourierStatusDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  courierStatus: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  note?: string;

  @IsOptional()
  @IsString()
  actorStaffId?: string;
}
