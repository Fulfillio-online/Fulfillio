import { MerchantProductItem } from '../../../types';
import { ColorSwatch, ProductType, ProductVariantConfig } from '../../types';
import { SubmitActionType } from './types';

interface ValidateSubmissionParams {
  actionType: SubmitActionType;
  isEdit: boolean;
  isAcceptedByAdmin: boolean;
  canDirectEdit: boolean;
  initialProduct?: MerchantProductItem | null;
  title: string;
  masterSku: string;
}

export function validateProductSubmission({
  actionType,
  isEdit,
  isAcceptedByAdmin,
  canDirectEdit,
  initialProduct,
  title,
  masterSku,
}: ValidateSubmissionParams): string | null {
  if (isEdit && isAcceptedByAdmin && actionType === 'DRAFT') {
    return 'Action Blocked: Published products cannot be moved directly to Draft.';
  }

  if (isEdit && !canDirectEdit) {
    return initialProduct?.isSuspended
      ? 'Action Blocked: Suspended products cannot be edited.'
      : initialProduct?.status === 'REJECTED'
      ? 'Action Blocked: Rejected products cannot be edited directly.'
      : 'This product already has stock stored in the warehouse and is waiting for publish approval from Draft.';
  }

  if (!title.trim()) {
    return 'Product name is required. Please provide a title.';
  }

  if (!masterSku.trim()) {
    return 'Product SKU is required for warehouse inventory tracking.';
  }

  return null;
}

interface BuildPayloadParams {
  actionType: SubmitActionType;
  isEdit: boolean;
  isPublishedEdit: boolean;
  isAcceptedByAdmin: boolean;
  initialProduct?: MerchantProductItem | null;
  title: string;
  masterSku: string;
  activeBarcodeString: string;
  category: string;
  subcategory: string;
  productType: ProductType;
  description: string;
  declaredValue: string;
  costPrice: string;
  computedTotalStock: number;
  status: 'PUBLISHED' | 'DRAFT';
  imageUrl: string;
  galleryImages: string[];
  features: string[];
  colors: ColorSwatch[];
  allSizes: string[];
  generatedVariants: ProductVariantConfig[];
}

export function buildProductPayload({
  actionType,
  isEdit,
  isPublishedEdit,
  isAcceptedByAdmin,
  initialProduct,
  title,
  masterSku,
  activeBarcodeString,
  category,
  subcategory,
  productType,
  description,
  declaredValue,
  costPrice,
  computedTotalStock,
  status,
  imageUrl,
  galleryImages,
  features,
  colors,
  allSizes,
  generatedVariants,
}: BuildPayloadParams): {
  productPayload: MerchantProductItem;
  finalProductStatus: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'STOCK_STORED';
} {
  const numValue = Number(declaredValue) || 850;
  const numCost = Number(costPrice) || Math.round(numValue * 0.7);
  const allActiveSizes = Array.from(
    new Set(colors.flatMap((c) => (c.sizes && c.sizes.length > 0 ? c.sizes : allSizes)))
  );
  const primaryImage = (imageUrl || galleryImages[0] || '').trim();

  const isApprovedByAdmin =
    isEdit &&
    initialProduct?.bin &&
    initialProduct.bin !== 'Pending Approval' &&
    initialProduct.bin !== 'Assigned on intake' &&
    initialProduct.status !== 'PENDING_APPROVAL' &&
    initialProduct.status !== 'DRAFT';

  const allActiveImages = Array.from(
    new Set(
      [
        primaryImage,
        ...galleryImages,
        ...colors.map((c) => (c.imageUrl || '').trim()),
      ].filter((u): u is string => Boolean(u && u.trim()))
    )
  );

  const cleanedVariants = generatedVariants.map((v) => {
    const matchColor = colors.find(
      (c) => (c.name || '').trim().toLowerCase() === (v.color || '').trim().toLowerCase()
    );
    const varImg = matchColor?.imageUrl || primaryImage;
    return {
      ...v,
      imageUrl: varImg,
    };
  });

  const finalProductStatus: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'STOCK_STORED' =
    isPublishedEdit
      ? ((initialProduct?.status as any) || 'STOCK_STORED')
      : actionType === 'DRAFT'
      ? 'DRAFT'
      : isApprovedByAdmin
      ? status === 'PUBLISHED'
        ? (initialProduct?.stock || 0) > 0
          ? 'STOCK_STORED'
          : 'APPROVED'
        : 'DRAFT'
      : 'PENDING_APPROVAL';

  const productPayload: MerchantProductItem = {
    id: initialProduct?.id || `p-${Date.now()}`,
    title: title.trim(),
    variantLabel: initialProduct?.variantLabel || 'Standard',
    sku: masterSku.trim(),
    barcode: activeBarcodeString,
    bin: isPublishedEdit
      ? initialProduct?.bin || 'A-01-01'
      : finalProductStatus === 'DRAFT' || !isApprovedByAdmin
      ? 'Pending Approval'
      : initialProduct!.bin,
    category,
    subcategory,
    productType,
    description,
    price: numValue,
    costPrice: numCost,
    stock: isPublishedEdit ? initialProduct?.stock || computedTotalStock : computedTotalStock,
    stockAccepted: isAcceptedByAdmin ? (initialProduct?.stockAccepted ?? true) : false,
    stockStatus: isAcceptedByAdmin ? initialProduct?.stockStatus || 'IN_STOCK' : 'AWAITING_STOCK',
    reserved: initialProduct?.reserved || 0,
    status: finalProductStatus,
    editState: isAcceptedByAdmin ? 'EDIT_APPROVAL_PENDING' : null,
    imageUrl: primaryImage,
    images: allActiveImages,
    keyFeatures: features,
    colors: colors.map((c) => ({
      ...c,
      imageUrl: (c.imageUrl || '').trim(),
      ...(isPublishedEdit && c.originalName ? { originalName: c.originalName } : {}),
    })),
    sizes: allActiveSizes.length > 0 ? allActiveSizes : allSizes,
    variantsList: cleanedVariants,
    totalOrders: initialProduct?.totalOrders || 0,
  };

  return { productPayload, finalProductStatus };
}
