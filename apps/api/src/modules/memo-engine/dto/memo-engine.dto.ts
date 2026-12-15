import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { MemoPaperSize } from '@fulfillio/contracts';

export class MemoHeaderDto {
  @IsOptional()
  @IsBoolean()
  showLogo?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(3000000)
  logoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  storeName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  brandColor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;
}

export class MemoFieldsDto {
  @IsOptional()
  @IsBoolean()
  showBarcode?: boolean;

  @IsOptional()
  @IsBoolean()
  showCourierSlip?: boolean;

  @IsOptional()
  @IsBoolean()
  showCustomerNotes?: boolean;

  @IsOptional()
  @IsBoolean()
  showSKU?: boolean;

  @IsOptional()
  @IsBoolean()
  showUnitPrice?: boolean;

  @IsOptional()
  @IsBoolean()
  showTaxTotal?: boolean;
}

export class MemoFooterDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  terms?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  thankYouMessage?: string;
}

export class MemoLayoutDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  resellerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  footerNote?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000000)
  logoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  accentColor?: string;

  @IsOptional()
  @IsEnum(MemoPaperSize)
  paperSize?: MemoPaperSize;

  @IsOptional()
  @ValidateNested()
  @Type(() => MemoHeaderDto)
  header?: MemoHeaderDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => MemoFieldsDto)
  fields?: MemoFieldsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => MemoFooterDto)
  footer?: MemoFooterDto;
}

export class CreateMemoDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  memoCode?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(3000000)
  logoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  footerNote?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => MemoLayoutDto)
  layout?: MemoLayoutDto;
}

export class UpdateMemoDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(3000000)
  logoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  footerNote?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => MemoLayoutDto)
  layout?: MemoLayoutDto;
}

export class UploadMemoLogoDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000000)
  logoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000000)
  base64Data?: string;
}
