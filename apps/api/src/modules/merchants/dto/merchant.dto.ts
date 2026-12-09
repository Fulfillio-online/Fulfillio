import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
} from 'class-validator';
import { MerchantStatus } from '@fulfillio/contracts';

export class UpdateMerchantStatusDto {
  @IsIn(['PENDING', 'APPROVED', 'SUSPENDED'])
  status: 'PENDING' | 'APPROVED' | 'SUSPENDED';
}

export class ReviewMerchantVerificationDto {
  @IsIn(['VERIFIED', 'REJECTED', 'PENDING_REVIEW'])
  status: 'VERIFIED' | 'REJECTED' | 'PENDING_REVIEW';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  rejectionReason?: string;
}

export class UpdateMerchantProfileDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  businessName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  storeName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  ownerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  personalAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000000)
  logoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000000)
  avatarUrl?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsBoolean()
  verified?: boolean;

  @IsOptional()
  @IsString()
  payoutMethod?: string;

  @IsOptional()
  @IsString()
  payoutSchedule?: string;

  @IsOptional()
  @IsObject()
  payoutAccount?: Record<string, any>;

  @IsOptional()
  @IsObject()
  kycData?: Record<string, any>;

  @IsOptional()
  @IsArray()
  socialChannels?: Array<Record<string, any>>;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsString()
  webhookUrl?: string;

  @IsOptional()
  @IsString()
  webhookSecret?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  baseHandlingFee?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthlyStorageFee?: number;
}

export class UploadMerchantDocumentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fileType?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(10000000)
  base64Data: string;

  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;
}

export class UpdateMerchantStatusAndRatesDto {
  @IsOptional()
  @IsEnum(MerchantStatus)
  status?: MerchantStatus;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  baseHandlingFee?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthlyStorageFee?: number;
}

export class ConfigureWebhookDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @IsString()
  @IsNotEmpty()
  @IsUrl({ require_protocol: true }, { message: 'webhookUrl must be a valid URL with protocol (http/https)' })
  webhookUrl: string;

  @IsOptional()
  @IsBoolean()
  rotateSecret?: boolean;
}
