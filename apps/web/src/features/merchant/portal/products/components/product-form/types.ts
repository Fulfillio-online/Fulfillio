import type { ProductRevisionSnapshot } from '@/lib/productRevision';
import { MerchantProductItem } from '../../../types';

export interface ProductFormProps {
  initialProduct?: MerchantProductItem | null;
  merchantCode: string;
  isPublishedEditMode?: boolean;
  onSave: (product: MerchantProductItem) => Promise<{ ok: boolean; error?: string } | void> | void;
}

export type ImageInputMode = 'UPLOAD' | 'URL' | 'PRESET';

export type SubmitActionType = 'DRAFT' | 'PENDING_APPROVAL';

export type ProductEditSeed = ProductRevisionSnapshot | MerchantProductItem | null | undefined;

export interface InitialVariantMatch {
  id: string;
  variantSku: string;
  stock: number;
}

export interface ProductStageFlags {
  isEdit: boolean;
  isInitialDraft: boolean;
  isInitialPending: boolean;
  isPublishedEdit: boolean;
  isFirstTimePending: boolean;
  isAcceptedByAdmin: boolean;
  isBlockedFromEdit: boolean;
  canDirectEdit: boolean;
  isApprovedByAdmin: boolean;
  editSeed: ProductEditSeed;
}
