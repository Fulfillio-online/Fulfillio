'use client';

import React from 'react';
import { AlertCircle, ArrowUpRight, RotateCcw, Loader2 } from 'lucide-react';
import { MerchantProductItem } from '../../../types';
import { ManageStockMode } from '../../types';
import { ProductVariantItem } from './types';
import { VariantScopeSelector } from './VariantScopeSelector';
import { RestockFormFields } from './RestockFormFields';
import { ReturnFormFields } from './ReturnFormFields';

interface StockRequestTabProps {
  activeMode: ManageStockMode;
  activeProduct: MerchantProductItem;
  availableColors: string[];
  availableSizes: string[];
  selectedColor: string;
  setSelectedColor: (val: string) => void;
  selectedSize: string;
  setSelectedSize: (val: string) => void;
  recallScope: 'VARIANT' | 'ALL_VARIANTS';
  setRecallScope: (val: 'VARIANT' | 'ALL_VARIANTS') => void;
  totalProductStock: number;
  currentVariantStock: number;
  effectiveReturnAvailableStock: number;
  matchedVariant: ProductVariantItem | null;
  restockQty: number;
  setRestockQty: (val: number) => void;
  carrier: string;
  setCarrier: (val: string) => void;
  trackingRef: string;
  setTrackingRef: (val: string) => void;
  restockNote: string;
  setRestockNote: (val: string) => void;
  returnQty: number;
  setReturnQty: (val: number) => void;
  returnReason: string;
  setReturnReason: (val: string) => void;
  customReason: string;
  setCustomReason: (val: string) => void;
  destination: string;
  setDestination: (val: string) => void;
  recipientContact: string;
  setRecipientContact: (val: string) => void;
  returnNote: string;
  setReturnNote: (val: string) => void;
  requestError: string | null;
  isSubmittingOp: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function StockRequestTab({
  activeMode,
  activeProduct,
  availableColors,
  availableSizes,
  selectedColor,
  setSelectedColor,
  selectedSize,
  setSelectedSize,
  recallScope,
  setRecallScope,
  totalProductStock,
  currentVariantStock,
  effectiveReturnAvailableStock,
  matchedVariant,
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
  isSubmittingOp,
  onSubmit,
  onClose,
}: StockRequestTabProps) {
  const targetSku = matchedVariant?.variantSku || activeProduct.sku;

  return (
    <>
      <VariantScopeSelector
        activeMode={activeMode}
        activeProduct={activeProduct}
        availableColors={availableColors}
        availableSizes={availableSizes}
        selectedColor={selectedColor}
        setSelectedColor={setSelectedColor}
        selectedSize={selectedSize}
        setSelectedSize={setSelectedSize}
        recallScope={recallScope}
        setRecallScope={setRecallScope}
        totalProductStock={totalProductStock}
        currentVariantStock={currentVariantStock}
        effectiveReturnAvailableStock={effectiveReturnAvailableStock}
        matchedVariant={matchedVariant}
        onSelectAllVariants={() => {
          setRecallScope('ALL_VARIANTS');
          if (totalProductStock > 0) {
            setReturnQty(totalProductStock);
          }
        }}
      />

      <form onSubmit={onSubmit} className="space-y-4">
        {activeMode === 'RESTOCK' ? (
          <RestockFormFields
            restockQty={restockQty}
            setRestockQty={setRestockQty}
            carrier={carrier}
            setCarrier={setCarrier}
            trackingRef={trackingRef}
            setTrackingRef={setTrackingRef}
            restockNote={restockNote}
            setRestockNote={setRestockNote}
            targetSku={targetSku}
          />
        ) : (
          <ReturnFormFields
            recallScope={recallScope}
            selectedColor={selectedColor}
            selectedSize={selectedSize}
            effectiveReturnAvailableStock={effectiveReturnAvailableStock}
            returnQty={returnQty}
            setReturnQty={setReturnQty}
            returnReason={returnReason}
            setReturnReason={setReturnReason}
            customReason={customReason}
            setCustomReason={setCustomReason}
            destination={destination}
            setDestination={setDestination}
            recipientContact={recipientContact}
            setRecipientContact={setRecipientContact}
            returnNote={returnNote}
            setReturnNote={setReturnNote}
            targetSku={targetSku}
          />
        )}

        {requestError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{requestError}</span>
          </div>
        )}

        <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={
              isSubmittingOp ||
              (activeMode === 'RETURN' && effectiveReturnAvailableStock <= 0)
            }
            className={`px-5 py-2 rounded-lg text-white text-xs font-bold transition-all cursor-pointer shadow-md flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed ${
              activeMode === 'RESTOCK'
                ? 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-500/20'
                : 'bg-orange-600 hover:bg-orange-500 shadow-orange-500/20'
            }`}
          >
            {isSubmittingOp ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Submitting...</span>
              </>
            ) : activeMode === 'RESTOCK' ? (
              <>
                <ArrowUpRight className="h-3.5 w-3.5" />
                <span>Submit Restock for Admin Approval (+{restockQty})</span>
              </>
            ) : (
              <>
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Submit Recall / Return for Approval (-{returnQty})</span>
              </>
            )}
          </button>
        </div>
      </form>
    </>
  );
}
