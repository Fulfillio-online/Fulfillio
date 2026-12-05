'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { MerchantProductItem } from '../../../types';
import { ManageStockMode } from '../../types';
import { COURIER_OPTIONS, RETURN_REASONS, SubmitStockRequestPayload } from './types';
import {
  findMatchedVariant,
  getAvailableSizes,
  getTotalProductStock,
} from './helpers';

interface UseStockRequestStateParams {
  activeProduct: MerchantProductItem | null;
  activeMode: ManageStockMode;
  availableColors: string[];
  onClose: () => void;
  onSubmitRequest: (
    payload: SubmitStockRequestPayload
  ) => void | Promise<{ ok: boolean; error?: string } | void>;
}

export function useStockRequestState({
  activeProduct,
  activeMode,
  availableColors,
  onClose,
  onSubmitRequest,
}: UseStockRequestStateParams) {
  const [selectedColor, setSelectedColor] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<string>('');

  const [restockQty, setRestockQty] = useState(50);
  const [carrier, setCarrier] = useState(COURIER_OPTIONS[0]);
  const [trackingRef, setTrackingRef] = useState('');
  const [restockNote, setRestockNote] = useState('');

  const [returnQty, setReturnQty] = useState(1);
  const [recallScope, setRecallScope] = useState<'VARIANT' | 'ALL_VARIANTS'>('VARIANT');
  const [returnReason, setReturnReason] = useState(RETURN_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [destination, setDestination] = useState('');
  const [recipientContact, setRecipientContact] = useState('');
  const [returnNote, setReturnNote] = useState('');
  const [requestError, setRequestError] = useState<string | null>(null);
  const [isSubmittingOp, setIsSubmittingOp] = useState(false);

  const resetRequestState = useCallback(() => {
    setRequestError(null);
    setIsSubmittingOp(false);
    setRecallScope('VARIANT');
  }, []);

  useEffect(() => {
    setRecallScope('VARIANT');
  }, [activeProduct]);

  useEffect(() => {
    if (availableColors.length > 0) {
      if (!selectedColor || !availableColors.includes(selectedColor)) {
        setSelectedColor(availableColors[0]);
      }
    } else {
      setSelectedColor('');
    }
  }, [availableColors, selectedColor]);

  const availableSizes = useMemo(
    () => getAvailableSizes(activeProduct, selectedColor),
    [activeProduct, selectedColor]
  );

  useEffect(() => {
    if (availableSizes.length > 0) {
      if (!selectedSize || !availableSizes.includes(selectedSize)) {
        setSelectedSize(availableSizes[0]);
      }
    } else {
      setSelectedSize('');
    }
  }, [availableSizes, selectedSize]);

  const matchedVariant = useMemo(
    () => findMatchedVariant(activeProduct, selectedColor, selectedSize),
    [activeProduct, selectedColor, selectedSize]
  );

  const currentVariantStock = useMemo(() => {
    if (!activeProduct) return 0;
    if (matchedVariant !== null) return matchedVariant.stock;
    return activeProduct.variantsList && activeProduct.variantsList.length > 0
      ? 0
      : activeProduct.stock;
  }, [activeProduct, matchedVariant]);

  const totalProductStock = useMemo(
    () => getTotalProductStock(activeProduct),
    [activeProduct]
  );

  const effectiveReturnAvailableStock =
    activeMode === 'RETURN' && recallScope === 'ALL_VARIANTS'
      ? totalProductStock
      : currentVariantStock;

  useEffect(() => {
    if (effectiveReturnAvailableStock > 0) {
      setReturnQty((prev) =>
        Math.min(prev > 0 ? prev : 1, effectiveReturnAvailableStock)
      );
    } else {
      setReturnQty(0);
    }
  }, [effectiveReturnAvailableStock]);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct) return;
    setRequestError(null);
    const existingVariants = activeProduct.variantsList || [];

    if (activeMode === 'RESTOCK') {
      if (restockQty <= 0) {
        setRequestError('Restock quantity must be at least 1 unit.');
        return;
      }
      setIsSubmittingOp(true);
      try {
        const res = await onSubmitRequest({
          productId: activeProduct.id,
          type: 'RESTOCK',
          requestedQty: restockQty,
          variantId: matchedVariant?.id,
          variantSku: matchedVariant?.variantSku || activeProduct.sku,
          color: selectedColor || undefined,
          size: selectedSize || undefined,
          carrier,
          trackingRef: trackingRef.trim() || undefined,
          note: restockNote.trim() || undefined,
        });
        if (res && typeof res === 'object' && 'ok' in res && !res.ok) {
          setRequestError(res.error || 'Failed to submit inbound restock request.');
          return;
        }
        onClose();
      } finally {
        setIsSubmittingOp(false);
      }
    } else if (activeMode === 'RETURN') {
      const isAllVariantsScope =
        recallScope === 'ALL_VARIANTS' && existingVariants.length > 1;
      const availableForReturn = isAllVariantsScope
        ? totalProductStock
        : currentVariantStock;

      if (returnQty <= 0) {
        setRequestError('Recall / Return quantity must be at least 1 unit.');
        return;
      }
      if (returnQty > availableForReturn) {
        setRequestError(
          `Cannot recall more than available warehouse stock (${availableForReturn} units) for ${
            isAllVariantsScope
              ? 'all variants'
              : [selectedColor, selectedSize].filter(Boolean).join(' / ') || 'this product'
          }.`
        );
        return;
      }
      const finalReason =
        returnReason.startsWith('Other') && customReason.trim()
          ? customReason.trim()
          : returnReason;

      setIsSubmittingOp(true);
      try {
        const res = await onSubmitRequest({
          productId: activeProduct.id,
          type: 'RETURN',
          scope: isAllVariantsScope ? 'ALL_VARIANTS' : 'VARIANT',
          requestedQty: returnQty,
          variantId: isAllVariantsScope ? undefined : matchedVariant?.id,
          variantSku: isAllVariantsScope
            ? activeProduct.sku
            : matchedVariant?.variantSku || activeProduct.sku,
          color: isAllVariantsScope ? undefined : selectedColor || undefined,
          size: isAllVariantsScope ? undefined : selectedSize || undefined,
          reason: finalReason,
          destination: `${destination.trim()}${
            recipientContact.trim() ? ` (Contact: ${recipientContact.trim()})` : ''
          }`,
          note: returnNote.trim() || undefined,
          trackingRef: `RET-${Date.now().toString().slice(-6)}`,
        });
        if (res && typeof res === 'object' && 'ok' in res && !res.ok) {
          setRequestError(res.error || 'Failed to submit product recall / return request.');
          return;
        }
        onClose();
      } finally {
        setIsSubmittingOp(false);
      }
    }
  };

  return {
    selectedColor,
    setSelectedColor,
    selectedSize,
    setSelectedSize,
    availableSizes,
    matchedVariant,
    currentVariantStock,
    totalProductStock,
    effectiveReturnAvailableStock,
    restockQty,
    setRestockQty,
    carrier,
    setCarrier,
    trackingRef,
    setTrackingRef,
    restockNote,
    setRestockNote,
    returnQty,
    setReturnQty,
    recallScope,
    setRecallScope,
    returnReason,
    setReturnReason,
    customReason,
    setCustomReason,
    destination,
    setDestination,
    recipientContact,
    setRecipientContact,
    returnNote,
    setReturnNote,
    requestError,
    setRequestError,
    isSubmittingOp,
    resetRequestState,
    handleSubmitRequest,
  };
}
