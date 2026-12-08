import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ClaimEarningsDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  earningIds?: string[];

  @IsOptional()
  @IsBoolean()
  claimAll?: boolean;
}

export class UpdateMerchantBillingSettingsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  returnWindowDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minPayoutAmount?: number;
}

export class CreatePayoutRequestDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  method: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  provider: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  accountNumber: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  accountHolder?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  branchName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  routingNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

export class CancelPayoutRequestDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;
}

export class RejectPayoutRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  rejectionReason?: string;
}

export class BulkUpdatePayoutRequestsDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  ids: string[];

  @IsIn(['ACCEPT', 'REJECT'])
  action: 'ACCEPT' | 'REJECT';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  rejectionReason?: string;
}

export class CompletePayoutRequestDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  trxId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(10000000)
  proofDocumentUrl: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  proofDocumentName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  proofDocumentMime?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  proofChannel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  proofNotes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  paidByAdminName?: string;
}

export class GenerateCycleDto {
  @IsString()
  @IsNotEmpty()
  merchantId: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  grossCod?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  ordersCount?: number;
}

export class RecordDisbursementDto {
  @IsString()
  @IsNotEmpty()
  merchantId: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  paymentMethod?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  paidAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  trxId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000000)
  proofDocumentUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  proofDocumentName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  proofDocumentMime?: string;
}

export class CreateFinanceEntryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  type: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  category: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(240)
  title: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  entryDate?: string;

  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  paymentMethod?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  referenceNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateFinanceEntryDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  type?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  title?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  entryDate?: string;

  @IsOptional()
  @IsString()
  merchantId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  paymentMethod?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  referenceNo?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}
