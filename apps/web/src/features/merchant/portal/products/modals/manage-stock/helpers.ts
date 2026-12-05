import { MerchantProductItem } from '../../../types';
import { AdjustSummary, PendingFormResult, StagedNewVariant } from './types';

export function getAvailableColors(product: MerchantProductItem | null): string[] {
  if (!product) return [];
  if (product.variantsList && product.variantsList.length > 0) {
    const fromVariants = Array.from(
      new Set(
        product.variantsList
          .map((v) => v.color)
          .filter((c): c is string => Boolean(c && c.trim()))
      )
    );
    if (fromVariants.length > 0) return fromVariants;
  }
  if (product.colors && product.colors.length > 0) {
    return product.colors.map((c) => c.name);
  }
  return [];
}

export function getAvailableSizes(
  product: MerchantProductItem | null,
  selectedColor: string
): string[] {
  if (!product) return [];
  if (product.variantsList && product.variantsList.length > 0) {
    const filtered = selectedColor
      ? product.variantsList.filter(
          (v) => (v.color || '').toLowerCase() === selectedColor.toLowerCase()
        )
      : product.variantsList;
    return Array.from(
      new Set(
        filtered
          .map((v) => v.size || v.attributeValue || '')
          .filter((s): s is string => Boolean(s && s.trim()))
      )
    );
  }
  if (product.sizes && product.sizes.length > 0) {
    return product.sizes;
  }
  return [];
}

export function findMatchedVariant(
  product: MerchantProductItem | null,
  selectedColor: string,
  selectedSize: string
) {
  if (!product?.variantsList || product.variantsList.length === 0) return null;
  const isGenericSize = (s?: string) =>
    ['', 'standard', 'free size', 'free', 'default', 'one size'].includes(
      (s || '').trim().toLowerCase()
    );
  const tColor = selectedColor.trim().toLowerCase();
  const tSize = selectedSize.trim().toLowerCase();
  return (
    product.variantsList.find((v) => {
      const vColor = (v.color || '').trim().toLowerCase();
      const vSize = (v.size || v.attributeValue || '').trim().toLowerCase();
      return (!tColor || vColor === tColor) && (!tSize || vSize === tSize);
    }) ||
    product.variantsList.find((v) => {
      const vColor = (v.color || '').trim().toLowerCase();
      const vSize = (v.size || v.attributeValue || '').trim().toLowerCase();
      return (!tColor || vColor === tColor) && isGenericSize(tSize) && isGenericSize(vSize);
    }) ||
    (tColor
      ? product.variantsList.find((v) => (v.color || '').trim().toLowerCase() === tColor) || null
      : null)
  );
}

export function getTotalProductStock(product: MerchantProductItem | null): number {
  if (!product) return 0;
  if (product.variantsList && product.variantsList.length > 0) {
    return product.variantsList.reduce((sum, v) => sum + (Number(v.stock) || 0), 0);
  }
  return Number(product.stock) || 0;
}

export function isVariantDuplicate(
  product: MerchantProductItem | null,
  stagedNewVariants: StagedNewVariant[],
  colorName: string,
  sizeName: string
): boolean {
  const cLower = colorName.trim().toLowerCase();
  const sLower = sizeName.trim().toLowerCase();
  const inExisting = (product?.variantsList || []).some(
    (v) =>
      (v.color || '').trim().toLowerCase() === cLower &&
      (v.size || v.attributeValue || '').trim().toLowerCase() === sLower
  );
  const inStaged = stagedNewVariants.some(
    (v) =>
      (v.color || '').trim().toLowerCase() === cLower &&
      (v.size || v.attributeValue || '').trim().toLowerCase() === sLower
  );
  return inExisting || inStaged;
}

export function computePendingFormResult(params: {
  showAddVariantForm: boolean;
  activeProduct: MerchantProductItem | null;
  newColorName: string;
  newColorHex: string;
  newVariantImageUrl: string;
  activeChosenSizes: string[];
  perSizeQtys: Record<string, number>;
  newVariantQty: number;
  stagedNewVariants: StagedNewVariant[];
}): PendingFormResult {
  const {
    showAddVariantForm,
    activeProduct,
    newColorName,
    newColorHex,
    newVariantImageUrl,
    activeChosenSizes,
    perSizeQtys,
    newVariantQty,
    stagedNewVariants,
  } = params;

  if (!showAddVariantForm || !activeProduct) {
    return { entries: [], skipped: [] };
  }
  const trimmedColor = newColorName.trim();
  if (!trimmedColor && activeChosenSizes.length === 0) {
    return { entries: [], skipped: [] };
  }

  const sizesToCreate = activeChosenSizes.length > 0 ? activeChosenSizes : [''];
  const existingList = activeProduct.variantsList || [];
  const entries: StagedNewVariant[] = [];
  const skipped: string[] = [];

  for (const sz of sizesToCreate) {
    if (isVariantDuplicate(activeProduct, stagedNewVariants, trimmedColor, sz)) {
      skipped.push([trimmedColor, sz].filter(Boolean).join(' / ') || 'Standard');
      continue;
    }

    const varCode =
      [trimmedColor, sz]
        .filter(Boolean)
        .join('-')
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '-') ||
      `V${existingList.length + stagedNewVariants.length + entries.length + 1}`;

    const qty = Math.max(
      0,
      Math.round(Number(sz ? perSizeQtys[sz] ?? newVariantQty : newVariantQty) || 0)
    );

    entries.push({
      tempId: `new-form-${trimmedColor}-${sz || 'std'}-${entries.length}`,
      color: trimmedColor || undefined,
      hex: newColorHex || '#111827',
      size: sz || undefined,
      price: activeProduct.price,
      imageUrl: newVariantImageUrl || undefined,
      stock: qty,
      previewSku: `${activeProduct.sku}-${varCode}`,
    });
  }

  return { entries, skipped };
}

export function computeAdjustSummary(
  activeProduct: MerchantProductItem | null,
  adjustedQtys: Record<string, number>,
  stagedNewVariants: StagedNewVariant[],
  pendingFormResult: PendingFormResult
): AdjustSummary {
  if (!activeProduct) return { currentTotal: 0, newTotal: 0, changedCount: 0 };
  const existingList = activeProduct.variantsList || [];
  let currentTotal = 0;
  let existingNewTotal = 0;
  let changedCount = 0;

  if (existingList.length > 0) {
    for (const v of existingList) {
      const orig = Math.max(0, Number(v.stock) || 0);
      const next = adjustedQtys[v.id] !== undefined ? adjustedQtys[v.id] : orig;
      currentTotal += orig;
      existingNewTotal += next;
      if (next !== orig) changedCount += 1;
    }
  } else {
    const orig = Math.max(0, Number(activeProduct.stock) || 0);
    const next = adjustedQtys['__default__'] !== undefined ? adjustedQtys['__default__'] : orig;
    currentTotal = orig;
    existingNewTotal = next;
    if (next !== orig) changedCount = 1;
  }

  const stagedTotal = stagedNewVariants.reduce((s, nv) => s + (Number(nv.stock) || 0), 0);
  const pendingFormTotal = pendingFormResult.entries.reduce(
    (s, nv) => s + (Number(nv.stock) || 0),
    0
  );
  return {
    currentTotal,
    newTotal: existingNewTotal + stagedTotal + pendingFormTotal,
    changedCount,
  };
}
