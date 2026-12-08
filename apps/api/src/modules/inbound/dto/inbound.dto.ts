import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateInboundAsnItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  variantId: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedQuantity: number;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  assignedBinCode?: string;
}

export class CreateInboundAsnDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  carrierName: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  trackingReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  expectedArrivalDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateInboundAsnItemDto)
  items: CreateInboundAsnItemDto[];
}

export class ReceiveInboundItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  variantId: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  receivedGoodQuantity: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  receivedDamagedQuantity: number;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  assignedBinCode?: string;
}

export class ReceiveInboundShipmentDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReceiveInboundItemDto)
  items: ReceiveInboundItemDto[];
}
