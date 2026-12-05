import { useState, useMemo } from 'react';
import { MerchantProductItem } from '../../../types';
import { ColorSwatch, ProductType } from '../../types';
import { ProductEditSeed } from './types';
import {
  COLOR_PALETTE,
  DEFAULT_COLORS,
  DEFAULT_SIZES,
  buildInitialVariantsLookup,
  generateProductVariants,
} from './variantGenerator';

interface UseProductVariantsParams {
  editSeed: ProductEditSeed;
  initialProduct?: MerchantProductItem | null;
  productType: ProductType;
  masterSku: string;
  isPublishedEdit: boolean;
}

export function useProductVariants({
  editSeed,
  initialProduct,
  productType,
  masterSku,
  isPublishedEdit,
}: UseProductVariantsParams) {
  const [colors, setColors] = useState<ColorSwatch[]>(() => {
    const seedColors =
      editSeed?.colors && editSeed.colors.length > 0
        ? editSeed.colors
        : initialProduct?.colors && initialProduct.colors.length > 0
        ? initialProduct.colors
        : DEFAULT_COLORS;
    return seedColors.map((c) => ({
      ...c,
      originalName: (c as any).originalName || c.name,
    }));
  });

  const [allSizes, setAllSizes] = useState<string[]>(() => {
    const existing = editSeed?.sizes || initialProduct?.sizes || [];
    const merged = [...DEFAULT_SIZES];
    existing.forEach((sz) => {
      if (!merged.includes(sz)) merged.push(sz);
    });
    return merged;
  });

  const [customSizeInputs, setCustomSizeInputs] = useState<Record<string, string>>({});
  const [electronicStorages, setElectronicStorages] = useState<string[]>(['64GB', '128GB', '256GB']);
  const [newStorageInput, setNewStorageInput] = useState('');
  const [beautyVolumes, setBeautyVolumes] = useState<string[]>(['30ml', '50ml', '100ml']);
  const [newVolumeInput, setNewVolumeInput] = useState('');
  const [groceryPacks, setGroceryPacks] = useState<string[]>(['500g', '1kg', '2kg']);
  const [newPackInput, setNewPackInput] = useState('');
  const [bulkStockValue, setBulkStockValue] = useState<string>('20');

  const initialVariantsLookup = useMemo(
    () => buildInitialVariantsLookup(initialProduct?.variantsList),
    [initialProduct?.variantsList]
  );

  const [variantStockMap, setVariantStockMap] = useState<Record<string, number>>(() => {
    const initialMap: Record<string, number> = {};
    if (initialProduct?.variantsList && initialProduct.variantsList.length > 0) {
      initialProduct.variantsList.forEach((v) => {
        initialMap[v.id] = v.stock;
      });
    }
    return initialMap;
  });
  const [excludedVariantIds, setExcludedVariantIds] = useState<string[]>([]);
  const [standardStock, setStandardStock] = useState(String(initialProduct?.stock || 30));

  const generatedVariants = useMemo(
    () =>
      generateProductVariants({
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
      }),
    [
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
    ]
  );

  const computedTotalStock = useMemo(() => {
    if (productType === 'STANDARD' || generatedVariants.length === 0) {
      return Math.max(0, Number(standardStock) || 0);
    }
    return generatedVariants.reduce((sum, v) => sum + (v.stock || 0), 0);
  }, [productType, generatedVariants, standardStock]);

  const handleStockChange = (variantId: string, val: number) => {
    setVariantStockMap((prev) => ({
      ...prev,
      [variantId]: Math.max(0, val),
    }));
  };

  const handleBulkApplyStock = () => {
    const val = Math.max(0, parseInt(bulkStockValue, 10) || 0);
    const updated: Record<string, number> = { ...variantStockMap };
    generatedVariants.forEach((v) => {
      updated[v.id] = val;
    });
    setVariantStockMap(updated);
  };

  const handleAddColor = () => {
    const newId = `c-${Date.now()}`;
    const fallbackChoice = COLOR_PALETTE[(colors.length - 1) % COLOR_PALETTE.length] || {
      name: `Color ${colors.length + 1}`,
      hex: '#6B7280',
    };
    setColors((prev) => [
      ...prev,
      {
        id: newId,
        name: fallbackChoice.name,
        hex: fallbackChoice.hex,
        imageUrl: '',
        sizes: [...allSizes],
      },
    ]);
  };

  const handleUpdateColorHex = (colorId: string, hex: string, suggestedName?: string) => {
    setColors((prev) =>
      prev.map((item) =>
        item.id === colorId
          ? {
              ...item,
              hex,
              name:
                !item.name || item.name === 'New Color'
                  ? suggestedName || item.name
                  : item.name,
            }
          : item
      )
    );
  };

  const handleUpdateColorName = (colorId: string, name: string) => {
    setColors((prev) => prev.map((item) => (item.id === colorId ? { ...item, name } : item)));
  };

  const handleToggleColorSize = (colorId: string, size: string) => {
    setColors((prev) =>
      prev.map((c) => {
        if (c.id !== colorId) return c;
        const currentSizes = c.sizes && c.sizes.length > 0 ? c.sizes : allSizes;
        const nextSizes = currentSizes.includes(size)
          ? currentSizes.filter((s) => s !== size)
          : [...currentSizes, size];
        return { ...c, sizes: nextSizes };
      })
    );
  };

  const handleAddCustomSizeToColor = (colorId: string) => {
    const val = (customSizeInputs[colorId] || '').trim();
    if (!val) return;
    const formatted = val.toUpperCase();
    if (!allSizes.includes(formatted)) {
      setAllSizes((prev) => [...prev, formatted]);
    }
    setColors((prev) =>
      prev.map((c) => {
        if (c.id !== colorId) return c;
        const current = c.sizes && c.sizes.length > 0 ? c.sizes : allSizes;
        if (current.includes(formatted)) return c;
        return { ...c, sizes: [...current, formatted] };
      })
    );
    setCustomSizeInputs((prev) => ({ ...prev, [colorId]: '' }));
  };

  const handleRemoveVariant = (variantId: string) => {
    setExcludedVariantIds((prev) => [...prev, variantId]);
  };

  const handleRemoveColor = (id: string) => {
    if (colors.length <= 1) return;
    setColors(colors.filter((c) => c.id !== id));
  };

  return {
    colors,
    setColors,
    allSizes,
    setAllSizes,
    customSizeInputs,
    setCustomSizeInputs,
    electronicStorages,
    setElectronicStorages,
    newStorageInput,
    setNewStorageInput,
    beautyVolumes,
    setBeautyVolumes,
    newVolumeInput,
    setNewVolumeInput,
    groceryPacks,
    setGroceryPacks,
    newPackInput,
    setNewPackInput,
    bulkStockValue,
    setBulkStockValue,
    standardStock,
    setStandardStock,
    generatedVariants,
    computedTotalStock,
    handleStockChange,
    handleBulkApplyStock,
    handleAddColor,
    handleUpdateColorHex,
    handleUpdateColorName,
    handleToggleColorSize,
    handleAddCustomSizeToColor,
    handleRemoveVariant,
    handleRemoveColor,
  };
}
