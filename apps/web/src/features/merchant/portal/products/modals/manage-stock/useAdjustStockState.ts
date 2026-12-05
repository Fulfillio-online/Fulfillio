'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { MerchantProductItem } from '../../../types';
import {
  ManageVariantsAndStockPayload,
  NewVariantStockInput,
  VariantQuantityAdjustmentInput,
} from '../../types';
import { QUICK_SIZES, StagedNewVariant } from './types';
import {
  computeAdjustSummary,
  computePendingFormResult,
  isVariantDuplicate,
} from './helpers';

interface UseAdjustStockStateParams {
  activeProduct: MerchantProductItem | null;
  onClose: () => void;
  onManageVariantsAndStock?: (
    payload: ManageVariantsAndStockPayload
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function useAdjustStockState({
  activeProduct,
  onClose,
  onManageVariantsAndStock,
}: UseAdjustStockStateParams) {
  const [adjustedQtys, setAdjustedQtys] = useState<Record<string, number>>({});
  const [addedQtys, setAddedQtys] = useState<Record<string, string>>({});
  const [stagedNewVariants, setStagedNewVariants] = useState<StagedNewVariant[]>([]);
  const [showAddVariantForm, setShowAddVariantForm] = useState(false);
  const [newColorName, setNewColorName] = useState('');
  const [newColorHex, setNewColorHex] = useState('#111827');
  const [newVariantImageUrl, setNewVariantImageUrl] = useState('');
  const [selectedQuickSizes, setSelectedQuickSizes] = useState<string[]>([]);
  const [perSizeQtys, setPerSizeQtys] = useState<Record<string, number>>({});
  const [customSizeInput, setCustomSizeInput] = useState('');
  const [newVariantQty, setNewVariantQty] = useState<number>(10);
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [isSavingAdjust, setIsSavingAdjust] = useState(false);

  const resetAdjustState = useCallback(() => {
    setStagedNewVariants([]);
    setAddedQtys({});
    setShowAddVariantForm(false);
    setNewColorName('');
    setNewColorHex('#111827');
    setNewVariantImageUrl('');
    setSelectedQuickSizes([]);
    setPerSizeQtys({});
    setCustomSizeInput('');
    setNewVariantQty(10);
    setAdjustReason('');
    setAdjustError(null);
  }, []);

  useEffect(() => {
    if (!activeProduct) {
      setAdjustedQtys({});
      setAddedQtys({});
      return;
    }
    const map: Record<string, number> = {};
    if (activeProduct.variantsList && activeProduct.variantsList.length > 0) {
      activeProduct.variantsList.forEach((v) => {
        map[v.id] = Math.max(0, Number(v.stock) || 0);
      });
    } else {
      map['__default__'] = Math.max(0, Number(activeProduct.stock) || 0);
    }
    setAdjustedQtys(map);
    setAddedQtys({});
    setStagedNewVariants([]);
    setPerSizeQtys({});
    setAdjustError(null);
  }, [activeProduct]);

  const quickSizeOptions = useMemo(() => {
    const prodSizes = activeProduct?.sizes || [];
    return Array.from(new Set([...QUICK_SIZES, ...prodSizes.filter(Boolean)]));
  }, [activeProduct]);

  const parsedCustomSizes = useMemo(
    () =>
      customSizeInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [customSizeInput]
  );

  const activeChosenSizes = useMemo(
    () => Array.from(new Set([...selectedQuickSizes, ...parsedCustomSizes])),
    [selectedQuickSizes, parsedCustomSizes]
  );

  const checkVariantDuplicate = useCallback(
    (colorName: string, sizeName: string) =>
      isVariantDuplicate(activeProduct, stagedNewVariants, colorName, sizeName),
    [activeProduct, stagedNewVariants]
  );

  const pendingFormResult = useMemo(
    () =>
      computePendingFormResult({
        showAddVariantForm,
        activeProduct,
        newColorName,
        newColorHex,
        newVariantImageUrl,
        activeChosenSizes,
        perSizeQtys,
        newVariantQty,
        stagedNewVariants,
      }),
    [
      showAddVariantForm,
      activeProduct,
      newColorName,
      newColorHex,
      newVariantImageUrl,
      activeChosenSizes,
      perSizeQtys,
      newVariantQty,
      stagedNewVariants,
    ]
  );

  const adjustSummary = useMemo(
    () =>
      computeAdjustSummary(activeProduct, adjustedQtys, stagedNewVariants, pendingFormResult),
    [activeProduct, adjustedQtys, stagedNewVariants, pendingFormResult]
  );

  const isProductLocked =
    Boolean(activeProduct?.isSuspended) || activeProduct?.status === 'REJECTED';

  const hasAdjustChanges =
    adjustSummary.changedCount > 0 ||
    stagedNewVariants.length > 0 ||
    pendingFormResult.entries.length > 0;

  const handleToggleQuickSize = (sz: string) => {
    setSelectedQuickSizes((prev) => {
      if (prev.includes(sz)) {
        return prev.filter((item) => item !== sz);
      }
      setPerSizeQtys((qMap) =>
        qMap[sz] !== undefined ? qMap : { ...qMap, [sz]: newVariantQty }
      );
      return [...prev, sz];
    });
  };

  const handleOpenAddSizeForColor = (colorName: string) => {
    if (!activeProduct) return;
    const matchedColorObj = activeProduct.colors?.find(
      (co) => co.name.toLowerCase() === colorName.toLowerCase()
    );
    setShowAddVariantForm(true);
    setNewColorName(colorName);
    if (matchedColorObj?.hex) setNewColorHex(matchedColorObj.hex);
    setNewVariantImageUrl(matchedColorObj?.imageUrl || '');
    setSelectedQuickSizes([]);
    setPerSizeQtys({});
    setCustomSizeInput('');
    setAdjustError(null);
  };

  const handleAddStagedVariants = () => {
    setAdjustError(null);
    const trimmedColor = newColorName.trim();

    if (!trimmedColor && activeChosenSizes.length === 0) {
      setAdjustError('Please enter a Color name or select/enter at least one Size.');
      return;
    }

    const { entries, skipped } = pendingFormResult;
    if (entries.length === 0 && skipped.length > 0) {
      setAdjustError(
        `Variant already exists: ${skipped.join(', ')}. Adjust its quantity in the list below.`
      );
      return;
    }

    if (entries.length > 0) {
      const stamped = entries.map((entry, idx) => ({
        ...entry,
        tempId: `new-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      }));
      setStagedNewVariants((prev) => [...prev, ...stamped]);
      setSelectedQuickSizes([]);
      setPerSizeQtys({});
      setCustomSizeInput('');
      setNewVariantImageUrl('');
      setShowAddVariantForm(false);
    }

    if (skipped.length > 0) {
      setAdjustError(`Skipped duplicate(s): ${skipped.join(', ')}`);
    }
  };

  const handleSaveAdjustments = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct || isProductLocked) return;

    const existingList = activeProduct.variantsList || [];
    const adjustments: VariantQuantityAdjustmentInput[] = [];

    if (existingList.length > 0) {
      for (const v of existingList) {
        const orig = Math.max(0, Number(v.stock) || 0);
        const next = adjustedQtys[v.id] !== undefined ? adjustedQtys[v.id] : orig;
        if (next !== orig) {
          adjustments.push({
            variantId: v.id,
            variantSku: v.variantSku,
            color: v.color,
            size: v.size,
            newQuantity: Math.max(0, Math.round(next)),
            reason: adjustReason.trim() || undefined,
          });
        }
      }
    } else {
      const orig = Math.max(0, Number(activeProduct.stock) || 0);
      const next = adjustedQtys['__default__'] !== undefined ? adjustedQtys['__default__'] : orig;
      if (next !== orig) {
        adjustments.push({
          variantSku: activeProduct.sku,
          newQuantity: Math.max(0, Math.round(next)),
          reason: adjustReason.trim() || undefined,
        });
      }
    }

    const combinedNewVariants = [...stagedNewVariants, ...pendingFormResult.entries];
    const newVariants: NewVariantStockInput[] = combinedNewVariants.map((nv) => ({
      color: nv.color,
      hex: nv.hex,
      size: nv.size,
      price: nv.price,
      imageUrl: nv.imageUrl,
      stock: Math.max(0, Math.round(Number(nv.stock) || 0)),
    }));

    if (adjustments.length === 0 && newVariants.length === 0) {
      if (pendingFormResult.skipped.length > 0) {
        setAdjustError(
          `Variant already exists: ${pendingFormResult.skipped.join(', ')}. Adjust its quantity directly in the list below.`
        );
      } else {
        setAdjustError('No quantity changes or new variants to save.');
      }
      return;
    }

    if (!onManageVariantsAndStock) {
      onClose();
      return;
    }

    setIsSavingAdjust(true);
    setAdjustError(null);
    const res = await onManageVariantsAndStock({
      productId: activeProduct.id,
      newVariants,
      adjustments,
      reason: adjustReason.trim() || undefined,
    });
    setIsSavingAdjust(false);

    if (res.ok) {
      onClose();
    } else if (res.error) {
      setAdjustError(res.error);
    }
  };

  return {
    adjustedQtys,
    setAdjustedQtys,
    addedQtys,
    setAddedQtys,
    stagedNewVariants,
    setStagedNewVariants,
    showAddVariantForm,
    setShowAddVariantForm,
    newColorName,
    setNewColorName,
    newColorHex,
    setNewColorHex,
    newVariantImageUrl,
    setNewVariantImageUrl,
    selectedQuickSizes,
    perSizeQtys,
    setPerSizeQtys,
    customSizeInput,
    setCustomSizeInput,
    newVariantQty,
    setNewVariantQty,
    adjustReason,
    setAdjustReason,
    adjustError,
    setAdjustError,
    isSavingAdjust,
    quickSizeOptions,
    activeChosenSizes,
    checkVariantDuplicate,
    pendingFormResult,
    adjustSummary,
    isProductLocked,
    hasAdjustChanges,
    resetAdjustState,
    handleToggleQuickSize,
    handleOpenAddSizeForColor,
    handleAddStagedVariants,
    handleSaveAdjustments,
  };
}
