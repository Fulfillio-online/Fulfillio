'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { MerchantProductItem } from '../../types';
import { ManageStockMode } from '../types';
import {
  EMPTY_PRODUCTS,
  ManageStockModalProps,
  SubmitStockRequestPayload,
} from './manage-stock/types';
import { getAvailableColors } from './manage-stock/helpers';
import { useAdjustStockState } from './manage-stock/useAdjustStockState';
import { useStockRequestState } from './manage-stock/useStockRequestState';
import { ManageStockHeader } from './manage-stock/ManageStockHeader';
import { AdjustStockTab } from './manage-stock/AdjustStockTab';
import { StockRequestTab } from './manage-stock/StockRequestTab';

export type { SubmitStockRequestPayload };

export function ManageStockModal({
  isOpen,
  product,
  products = EMPTY_PRODUCTS,
  initialMode = 'ADJUST',
  onClose,
  onSubmitRequest,
  onManageVariantsAndStock,
}: ManageStockModalProps) {
  const [activeProduct, setActiveProduct] = useState<MerchantProductItem | null>(product);
  const [activeMode, setActiveMode] = useState<ManageStockMode>(initialMode);

  const firstProduct = products.length > 0 ? products[0] : null;

  const availableColors = useMemo(
    () => getAvailableColors(activeProduct),
    [activeProduct]
  );

  const adjustState = useAdjustStockState({
    activeProduct,
    onClose,
    onManageVariantsAndStock,
  });

  const requestState = useStockRequestState({
    activeProduct,
    activeMode,
    availableColors,
    onClose,
    onSubmitRequest,
  });

  useEffect(() => {
    if (isOpen) {
      const target = product || firstProduct;
      setActiveProduct(target);
      setActiveMode(initialMode || 'ADJUST');
      adjustState.resetAdjustState();
      requestState.resetRequestState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialMode, product?.id, firstProduct?.id]);

  if (!isOpen || !activeProduct) return null;

  const handleModeChange = (mode: ManageStockMode) => {
    if (mode === 'RETURN') {
      requestState.setRequestError(null);
    }
    setActiveMode(mode);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 cursor-pointer"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-2xl w-full max-w-2xl p-5 sm:p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-200 cursor-default max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <ManageStockHeader
          activeMode={activeMode}
          activeProduct={activeProduct}
          products={products}
          onClose={onClose}
          onModeChange={handleModeChange}
          onProductChange={setActiveProduct}
        />

        {activeMode === 'ADJUST' ? (
          <AdjustStockTab
            activeProduct={activeProduct}
            availableColors={availableColors}
            isProductLocked={adjustState.isProductLocked}
            hasAdjustChanges={adjustState.hasAdjustChanges}
            isSavingAdjust={adjustState.isSavingAdjust}
            showAddVariantForm={adjustState.showAddVariantForm}
            setShowAddVariantForm={adjustState.setShowAddVariantForm}
            newColorName={adjustState.newColorName}
            setNewColorName={adjustState.setNewColorName}
            newColorHex={adjustState.newColorHex}
            setNewColorHex={adjustState.setNewColorHex}
            newVariantImageUrl={adjustState.newVariantImageUrl}
            setNewVariantImageUrl={adjustState.setNewVariantImageUrl}
            quickSizeOptions={adjustState.quickSizeOptions}
            selectedQuickSizes={adjustState.selectedQuickSizes}
            activeChosenSizes={adjustState.activeChosenSizes}
            perSizeQtys={adjustState.perSizeQtys}
            setPerSizeQtys={adjustState.setPerSizeQtys}
            customSizeInput={adjustState.customSizeInput}
            setCustomSizeInput={adjustState.setCustomSizeInput}
            newVariantQty={adjustState.newVariantQty}
            setNewVariantQty={adjustState.setNewVariantQty}
            adjustedQtys={adjustState.adjustedQtys}
            setAdjustedQtys={adjustState.setAdjustedQtys}
            addedQtys={adjustState.addedQtys}
            setAddedQtys={adjustState.setAddedQtys}
            stagedNewVariants={adjustState.stagedNewVariants}
            setStagedNewVariants={adjustState.setStagedNewVariants}
            pendingFormResult={adjustState.pendingFormResult}
            adjustSummary={adjustState.adjustSummary}
            adjustReason={adjustState.adjustReason}
            setAdjustReason={adjustState.setAdjustReason}
            adjustError={adjustState.adjustError}
            setAdjustError={adjustState.setAdjustError}
            checkVariantDuplicate={adjustState.checkVariantDuplicate}
            onToggleQuickSize={adjustState.handleToggleQuickSize}
            onOpenAddSizeForColor={adjustState.handleOpenAddSizeForColor}
            onAddStagedVariants={adjustState.handleAddStagedVariants}
            onSubmit={adjustState.handleSaveAdjustments}
            onClose={onClose}
          />
        ) : (
          <StockRequestTab
            activeMode={activeMode}
            activeProduct={activeProduct}
            availableColors={availableColors}
            availableSizes={requestState.availableSizes}
            selectedColor={requestState.selectedColor}
            setSelectedColor={requestState.setSelectedColor}
            selectedSize={requestState.selectedSize}
            setSelectedSize={requestState.setSelectedSize}
            recallScope={requestState.recallScope}
            setRecallScope={requestState.setRecallScope}
            totalProductStock={requestState.totalProductStock}
            currentVariantStock={requestState.currentVariantStock}
            effectiveReturnAvailableStock={requestState.effectiveReturnAvailableStock}
            matchedVariant={requestState.matchedVariant}
            restockQty={requestState.restockQty}
            setRestockQty={requestState.setRestockQty}
            carrier={requestState.carrier}
            setCarrier={requestState.setCarrier}
            trackingRef={requestState.trackingRef}
            setTrackingRef={requestState.setTrackingRef}
            restockNote={requestState.restockNote}
            setRestockNote={requestState.setRestockNote}
            returnQty={requestState.returnQty}
            setReturnQty={requestState.setReturnQty}
            returnReason={requestState.returnReason}
            setReturnReason={requestState.setReturnReason}
            customReason={requestState.customReason}
            setCustomReason={requestState.setCustomReason}
            destination={requestState.destination}
            setDestination={requestState.setDestination}
            recipientContact={requestState.recipientContact}
            setRecipientContact={requestState.setRecipientContact}
            returnNote={requestState.returnNote}
            setReturnNote={requestState.setReturnNote}
            requestError={requestState.requestError}
            isSubmittingOp={requestState.isSubmittingOp}
            onSubmit={requestState.handleSubmitRequest}
            onClose={onClose}
          />
        )}
      </div>
    </div>
  );
}
