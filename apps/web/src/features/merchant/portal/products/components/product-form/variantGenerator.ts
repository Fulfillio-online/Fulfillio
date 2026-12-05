import { MerchantProductItem } from '../../../types';
import { ColorSwatch, ProductType, ProductVariantConfig } from '../../types';
import { InitialVariantMatch, ProductStageFlags } from './types';

export const DEFAULT_SIZES = ['S', 'M', 'L', 'XL', 'XXL', '3XL'];

export const DEFAULT_COLORS: ColorSwatch[] = [
  {
    id: 'c-1',
    name: 'Jet Black',
    hex: '#111827',
    imageUrl: '',
    sizes: ['S', 'M', 'L', 'XL', 'XXL'],
  },
];

export const DEFAULT_FEATURES = [
  'Heavyweight cotton-blend fleece',
  'Tailored oversized relaxed fit',
  'Preshrunk brushed interior',
];

export const COLOR_PALETTE = [
  { name: 'Pure White', hex: '#FFFFFF' },
  { name: 'Navy Blue', hex: '#1E3A8A' },
  { name: 'Charcoal Grey', hex: '#374151' },
  { name: 'Olive Green', hex: '#4D7C0F' },
  { name: 'Crimson Red', hex: '#DC2626' },
  { name: 'Warm Beige', hex: '#F5F5DC' },
];

export function deriveProductStageFlags(
  initialProduct?: MerchantProductItem | null,
  isPublishedEditMode?: boolean
): ProductStageFlags {
  const isEdit = Boolean(initialProduct);
  const isInitialDraft = initialProduct?.status === 'DRAFT' || Boolean(initialProduct?.isDraft);
  const isInitialPending =
    !isInitialDraft &&
    (initialProduct?.status === 'PENDING_APPROVAL' ||
      !initialProduct?.bin ||
      initialProduct?.bin === 'Pending Approval' ||
      initialProduct?.bin === 'Assigned on intake');
  const isPublishedEdit =
    Boolean(isPublishedEditMode) ||
    (Boolean(isEdit) &&
      !isInitialDraft &&
      !isInitialPending &&
      (initialProduct?.status === 'APPROVED' ||
        initialProduct?.status === 'STOCK_STORED' ||
        initialProduct?.status === 'PUBLISHED' ||
        initialProduct?.stockAccepted === true));
  const pendingEditSnapshot =
    isPublishedEdit &&
    initialProduct?.editState === 'EDIT_APPROVAL_PENDING' &&
    initialProduct?.pendingEdit?.status === 'PENDING'
      ? initialProduct.pendingEdit.proposedSnapshot
      : null;
  const editSeed = pendingEditSnapshot || initialProduct;

  const isFirstTimePending = isInitialPending && initialProduct?.stockAccepted !== true;
  const isAcceptedByAdmin = isPublishedEdit;
  const isBlockedFromEdit = Boolean(
    isEdit &&
      (initialProduct?.isSuspended ||
        initialProduct?.status === 'REJECTED' ||
        (isInitialPending && initialProduct?.stockAccepted === true))
  );
  const canDirectEdit = !isBlockedFromEdit;
  const isApprovedByAdmin = Boolean(
    isEdit &&
      initialProduct?.bin &&
      initialProduct.bin !== 'Pending Approval' &&
      initialProduct.bin !== 'Assigned on intake' &&
      initialProduct.status !== 'PENDING_APPROVAL'
  );

  return {
    isEdit,
    isInitialDraft,
    isInitialPending,
    isPublishedEdit,
    isFirstTimePending,
    isAcceptedByAdmin,
    isBlockedFromEdit,
    canDirectEdit,
    isApprovedByAdmin,
    editSeed,
  };
}

export function getArchetypeCategoryDefaults(type: ProductType): {
  category: string;
  subcategory: string;
} {
  if (type === 'FASHION') {
    return { category: 'Fashion', subcategory: 'Hoodie' };
  }
  if (type === 'ELECTRONICS') {
    return { category: 'Electronics', subcategory: 'Gadgets' };
  }
  if (type === 'BEAUTY') {
    return { category: 'Beauty', subcategory: 'Skincare' };
  }
  if (type === 'GROCERY') {
    return { category: 'Food & Grocery', subcategory: 'Packaged Goods' };
  }
  return { category: 'General', subcategory: 'Standard Item' };
}

export function buildInitialVariantsLookup(
  variantsList?: ProductVariantConfig[]
): Map<string, InitialVariantMatch> {
  const map = new Map<string, InitialVariantMatch>();
  (variantsList || []).forEach((v) => {
    const cKey = (v.color || 'Standard').trim().toLowerCase();
    const sKey = (v.size || v.attributeValue || 'Standard').trim().toLowerCase();
    map.set(`${cKey}::${sKey}`, {
      id: v.id,
      variantSku: v.variantSku,
      stock: typeof v.stock === 'number' ? v.stock : 0,
    });
  });
  return map;
}

interface GenerateVariantsParams {
  productType: ProductType;
  masterSku: string;
  colors: ColorSwatch[];
  allSizes: string[];
  electronicStorages: string[];
  beautyVolumes: string[];
  groceryPacks: string[];
  variantStockMap: Record<string, number>;
  excludedVariantIds: string[];
  initialVariantsLookup: Map<string, InitialVariantMatch>;
  isPublishedEdit: boolean;
}

export function generateProductVariants({
  productType,
  masterSku,
  colors,
  allSizes,
  electronicStorages,
  beautyVolumes,
  groceryPacks,
  variantStockMap,
  excludedVariantIds,
  initialVariantsLookup,
  isPublishedEdit,
}: GenerateVariantsParams): ProductVariantConfig[] {
  const baseSkuClean = masterSku.trim() || 'SKU';
  const defaultNewStock = isPublishedEdit ? 0 : 15;

  if (productType === 'FASHION') {
    const list: ProductVariantConfig[] = [];
    colors.forEach((c, cIdx) => {
      const colorSizes = c.sizes && c.sizes.length > 0 ? c.sizes : allSizes;
      const colorNameClean = (c.name || '').trim();
      const origColorName = (c.originalName || colorNameClean || `Color ${cIdx + 1}`).trim();
      const cleanAlpha = colorNameClean.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      const colorCode =
        cleanAlpha.length >= 3
          ? cleanAlpha.substring(0, 3)
          : cleanAlpha.length > 0
          ? cleanAlpha
          : `C${cIdx + 1}`;

      colorSizes.forEach((s) => {
        const liveMatch =
          initialVariantsLookup.get(`${origColorName.toLowerCase()}::${s.trim().toLowerCase()}`) ||
          initialVariantsLookup.get(
            `${(colorNameClean || `Color ${cIdx + 1}`).toLowerCase()}::${s.trim().toLowerCase()}`
          );
        const id = liveMatch?.id || `${c.id}-${s.toLowerCase()}`;
        if (excludedVariantIds.includes(id)) return;
        const variantSku = liveMatch?.variantSku || `${baseSkuClean}-${colorCode}-${s}`;
        const stock = variantStockMap[id] ?? liveMatch?.stock ?? defaultNewStock;
        list.push({
          id,
          variantSku,
          color: colorNameClean || `Color ${cIdx + 1}`,
          originalColor: origColorName,
          size: s,
          originalSize: s,
          imageUrl: c.imageUrl || '',
          stock,
        });
      });
    });
    return list;
  }

  if (productType === 'ELECTRONICS') {
    const list: ProductVariantConfig[] = [];
    colors.forEach((c) => {
      const origColorName = (c.originalName || c.name || 'Standard').trim();
      electronicStorages.forEach((storage) => {
        const liveMatch =
          initialVariantsLookup.get(`${origColorName.toLowerCase()}::${storage.toLowerCase()}`) ||
          initialVariantsLookup.get(`${c.name.trim().toLowerCase()}::${storage.toLowerCase()}`);
        const id =
          liveMatch?.id ||
          `${c.name.toLowerCase().replace(/\s+/g, '-')}-${storage.toLowerCase()}`;
        if (excludedVariantIds.includes(id)) return;
        const variantSku =
          liveMatch?.variantSku ||
          `${baseSkuClean}-${storage}-${c.name.substring(0, 3).toUpperCase()}`;
        const stock = variantStockMap[id] ?? liveMatch?.stock ?? (isPublishedEdit ? 0 : 10);
        list.push({
          id,
          variantSku,
          color: c.name,
          originalColor: origColorName,
          imageUrl: c.imageUrl || '',
          attributeName: 'Storage',
          attributeValue: storage,
          originalSize: storage,
          stock,
        });
      });
    });
    return list;
  }

  if (productType === 'BEAUTY') {
    const list: ProductVariantConfig[] = [];
    beautyVolumes.forEach((vol) => {
      colors.forEach((c) => {
        const origColorName = (c.originalName || c.name || 'Standard').trim();
        const liveMatch =
          initialVariantsLookup.get(`${origColorName.toLowerCase()}::${vol.toLowerCase()}`) ||
          initialVariantsLookup.get(`${c.name.trim().toLowerCase()}::${vol.toLowerCase()}`);
        const id =
          liveMatch?.id ||
          `${vol.toLowerCase()}-${c.name.toLowerCase().replace(/\s+/g, '-')}`;
        if (excludedVariantIds.includes(id)) return;
        const variantSku =
          liveMatch?.variantSku ||
          `${baseSkuClean}-${vol}-${c.name.substring(0, 3).toUpperCase()}`;
        const stock = variantStockMap[id] ?? liveMatch?.stock ?? defaultNewStock;
        list.push({
          id,
          variantSku,
          attributeName: 'Volume',
          attributeValue: vol,
          originalSize: vol,
          color: c.name,
          originalColor: origColorName,
          imageUrl: c.imageUrl || '',
          stock,
        });
      });
    });
    return list;
  }

  if (productType === 'GROCERY') {
    const list: ProductVariantConfig[] = [];
    groceryPacks.forEach((pack) => {
      const liveMatch = initialVariantsLookup.get(`standard::${pack.toLowerCase()}`);
      const id = liveMatch?.id || `pack-${pack.toLowerCase()}`;
      if (excludedVariantIds.includes(id)) return;
      const variantSku = liveMatch?.variantSku || `${baseSkuClean}-${pack}`;
      const stock = variantStockMap[id] ?? liveMatch?.stock ?? (isPublishedEdit ? 0 : 25);
      list.push({
        id,
        variantSku,
        attributeName: 'Pack Size',
        attributeValue: pack,
        originalSize: pack,
        stock,
      });
    });
    return list;
  }

  return [];
}
