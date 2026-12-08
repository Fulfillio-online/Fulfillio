import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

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

  @IsArray()
  @ArrayMinSize(1, { message: 'Provide at least one QC decision item' })
  @ValidateNested({ each: true })
  @Type(() => QcDecisionItemDto)
  decisions: QcDecisionItemDto[];
}
