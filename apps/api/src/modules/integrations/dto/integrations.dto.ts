import { Type } from 'class-transformer';
import {
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class SyncWooCommerceProductDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  externalId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(240)
  title: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  sku: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  price: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  barcode?: string;
}

export class WooCommerceOrderWebhookDto {
  @IsOptional()
  id?: string | number;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  externalId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  orderNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  status?: string;

  @IsOptional()
  total?: string | number;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  customerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  customerPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  customerAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  memoCode?: string;

  @IsOptional()
  @IsObject()
  billing?: Record<string, any>;

  @IsOptional()
  @IsObject()
  shipping?: Record<string, any>;

  @IsOptional()
  @IsArray()
  line_items?: Array<Record<string, any>>;

  @IsOptional()
  @IsArray()
  items?: Array<Record<string, any>>;
}
