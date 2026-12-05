import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class ProductVariantInputDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  sku?: string;

  @IsOptional()
  @IsString()
  barcode?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  variantCode: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  price: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  wholesalePrice?: number;

  @IsOptional()
  @IsString()
  defaultBinCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  initialStock?: number;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsObject()
  attributes?: Record<string, any>;
}

export class CreateProductDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(240)
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  baseSku: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  brand?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  purchasePrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  sellingPrice?: number;

  @IsOptional()
  @IsString()
  weight?: string;

  @IsOptional()
  @IsString()
  dimensions?: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  images?: string[];

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsBoolean()
  saveAsDraft?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ProductVariantInputDto)
  variants: ProductVariantInputDto[];
}

export class UpdateProductVariantInputDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  sku?: string;

  @IsOptional()
  @IsString()
  barcode?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  variantCode?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  price: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  wholesalePrice?: number;

  @IsOptional()
  @IsString()
  defaultBinCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  initialStock?: number;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsObject()
  attributes?: Record<string, any>;
}

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  baseSku?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  brand?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  purchasePrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  sellingPrice?: number;

  @IsOptional()
  @IsString()
  weight?: string;

  @IsOptional()
  @IsString()
  dimensions?: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  images?: string[];

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsBoolean()
  saveAsDraft?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateProductVariantInputDto)
  variants?: UpdateProductVariantInputDto[];
}

export class UpdateProductStatusDto {
  @IsString()
  @IsNotEmpty()
  status: string;
}

export class ApproveProductDto {
  @IsOptional()
  @IsString()
  binCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  finalQty?: number;

  @IsOptional()
  @IsBoolean()
  acceptStockNow?: boolean;

  @IsOptional()
  @IsObject()
  variantStocks?: Record<string, number>;

  @IsOptional()
  @IsString()
  qcNotes?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  declaredQty?: number;
}

export class TransferProductBinDto {
  @IsString()
  @IsNotEmpty()
  binCode: string;
}

export class AcceptStockDto {
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  quantity: number;

  @IsOptional()
  @IsString()
  binCode?: string;

  @IsOptional()
  @IsString()
  challanOrTracking?: string;

  @IsOptional()
  @IsString()
  note?: string;
}

export class CreateLocationDto {
  @IsString()
  @IsNotEmpty()
  zone: string;

  @IsString()
  @IsNotEmpty()
  aisle: string;

  @IsString()
  @IsNotEmpty()
  rack: string;

  @IsString()
  @IsNotEmpty()
  shelf: string;

  @IsString()
  @IsNotEmpty()
  binCode: string;

  @IsOptional()
  @IsBoolean()
  isDamaged?: boolean;
}

export class AdjustStockDto {
  @IsString()
  @IsNotEmpty()
  variantId: string;

  @IsString()
  @IsNotEmpty()
  locationId: string;

  @Type(() => Number)
  @IsInt()
  quantityDelta: number;

  @IsOptional()
  @IsBoolean()
  isDamaged?: boolean;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class NewVariantStockDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsString()
  hex?: string;

  @IsOptional()
  @IsString()
  size?: string;

  @IsOptional()
  @IsString()
  attributeName?: string;

  @IsOptional()
  @IsString()
  attributeValue?: string;

  @IsOptional()
  @IsString()
  variantCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  price?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  wholesalePrice?: number;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  stock: number;
}

export class StockAdjustmentItemDto {
  @IsOptional()
  @IsString()
  variantId?: string;

  @IsOptional()
  @IsString()
  variantSku?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsString()
  size?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  newQuantity: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  previousQuantity?: number;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class ManageProductStockDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => NewVariantStockDto)
  newVariants?: NewVariantStockDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockAdjustmentItemDto)
  adjustments?: StockAdjustmentItemDto[];
}

export class ReceiveInitialStockDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  expectedQuantity: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  actualQuantity: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  acceptedQuantity: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  damagedQuantity: number;

  @IsOptional()
  @IsString()
  warehouseLocation?: string;

  @IsString()
  @IsNotEmpty()
  binCode: string;

  @IsOptional()
  @IsString()
  receivingNotes?: string;

  @IsOptional()
  @IsString()
  receivedBy?: string;
}

export class SubmitStockManageRequestDto {
  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantCode?: string;

  @IsOptional()
  @IsIn(['ADJUST', 'RESTOCK', 'RETURN'])
  operationType?: 'ADJUST' | 'RESTOCK' | 'RETURN';

  @IsOptional()
  @IsIn(['VARIANT', 'ALL_VARIANTS'])
  scope?: 'VARIANT' | 'ALL_VARIANTS';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  requestedQty?: number;

  @IsOptional()
  @IsString()
  variantId?: string;

  @IsOptional()
  @IsString()
  variantSku?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsString()
  size?: string;

  @IsOptional()
  @IsString()
  destination?: string;

  @IsOptional()
  @IsString()
  carrier?: string;

  @IsOptional()
  @IsString()
  trackingRef?: string;

  @IsOptional()
  @IsString()
  gatePassNo?: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => NewVariantStockDto)
  newVariants?: NewVariantStockDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockAdjustmentItemDto)
  adjustments?: StockAdjustmentItemDto[];
}
