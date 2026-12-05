import { MerchantProductItem } from '../../../types';
import {
  ManageStockMode,
  ManageVariantsAndStockPayload,
  NewVariantStockInput,
  StockRequestType,
} from '../../types';

export type ProductVariantItem = NonNullable<MerchantProductItem['variantsList']>[number];

export interface SubmitStockRequestPayload {
  productId: string;
  type: StockRequestType;
  scope?: 'VARIANT' | 'ALL_VARIANTS';
  requestedQty: number;
  variantId?: string;
  variantSku?: string;
  color?: string;
  size?: string;
  note?: string;
  reason?: string;
  destination?: string;
  carrier?: string;
  trackingRef?: string;
}

export interface ManageStockModalProps {
  isOpen: boolean;
  product: MerchantProductItem | null;
  products?: MerchantProductItem[];
  initialMode?: ManageStockMode;
  onClose: () => void;
  onSubmitRequest: (
    payload: SubmitStockRequestPayload
  ) => void | Promise<{ ok: boolean; error?: string } | void>;
  onManageVariantsAndStock?: (
    payload: ManageVariantsAndStockPayload
  ) => Promise<{ ok: boolean; error?: string }>;
}

export interface StagedNewVariant extends NewVariantStockInput {
  tempId: string;
  previewSku: string;
}

export interface PendingFormResult {
  entries: StagedNewVariant[];
  skipped: string[];
}

export interface AdjustSummary {
  currentTotal: number;
  newTotal: number;
  changedCount: number;
}

export const RETURN_REASONS = [
  'Shop / Retail Demand (দোকানের সরাসরি বিক্রির জন্য স্টক প্রত্যাহার)',
  'Defective / QC Inspection (ত্রুটিপূর্ণ পণ্য ওয়্যারহাউস থেকে ফেরত)',
  'Seasonal Pullout (মৌসুম শেষে অবিক্রিত পণ্য আউটলেটে স্থানান্তর)',
  'Outlet Relocation (অন্য শো-রুমে স্থানান্তর)',
  'Other Custom Reason (অন্যান্য কারণ)',
];

export const COURIER_OPTIONS = [
  'Steadfast Courier Consignment',
  'Pathao Logistics',
  'RedX Parcel',
  'SA Paribahan Cargo',
  'Merchant Own Delivery Van / Agent',
];

export const QUICK_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', 'Free Size'];
export const EMPTY_PRODUCTS: MerchantProductItem[] = [];
