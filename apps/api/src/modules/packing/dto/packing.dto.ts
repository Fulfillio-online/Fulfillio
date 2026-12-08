import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PackagingType } from '@fulfillio/contracts';

export class PackingBatchPrintDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Select at least one order to print and pack' })
  @IsString({ each: true })
  orderIds: string[];

  @IsOptional()
  @IsEnum(PackagingType)
  packagingType?: PackagingType;

  @IsOptional()
  @IsString()
  actorStaffId?: string;
}

export class VerifyPackingBarcodeDto {
  @IsString()
  @IsNotEmpty({ message: 'orderId is required' })
  orderId: string;

  @IsString()
  @IsNotEmpty({ message: 'barcode is required' })
  @MaxLength(200)
  barcode: string;

  @IsOptional()
  @IsString()
  actorStaffId?: string;
}
