'use client';

import React from 'react';
import { AlertCircle, Plus, Check, Loader2 } from 'lucide-react';
import { MerchantProductItem } from '../../../types';
import { AdjustSummary, PendingFormResult, StagedNewVariant } from './types';
import { AddVariantForm } from './AddVariantForm';
import { VariantStockMatrix } from './VariantStockMatrix';

interface AdjustStockTabProps {
  activeProduct: MerchantProductItem;
  availableColors: string[];
  isProductLocked: boolean;
  hasAdjustChanges: boolean;
  isSavingAdjust: boolean;
  showAddVariantForm: boolean;
  setShowAddVariantForm: React.Dispatch<React.SetStateAction<boolean>>;
  newColorName: string;
  setNewColorName: (val: string) => void;
  newColorHex: string;
  setNewColorHex: (val: string) => void;
  newVariantImageUrl: string;
  setNewVariantImageUrl: (val: string) => void;
  quickSizeOptions: string[];
  selectedQuickSizes: string[];
  activeChosenSizes: string[];
  perSizeQtys: Record<string, number>;
  setPerSizeQtys: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  customSizeInput: string;
  setCustomSizeInput: (val: string) => void;
  newVariantQty: number;
  setNewVariantQty: (val: number) => void;
  adjustedQtys: Record<string, number>;
  setAdjustedQtys: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  addedQtys: Record<string, string>;
  setAddedQtys: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  stagedNewVariants: StagedNewVariant[];
  setStagedNewVariants: React.Dispatch<React.SetStateAction<StagedNewVariant[]>>;
  pendingFormResult: PendingFormResult;
  adjustSummary: AdjustSummary;
  adjustReason: string;
  setAdjustReason: (val: string) => void;
  adjustError: string | null;
  setAdjustError: (val: string | null) => void;
  checkVariantDuplicate: (colorName: string, sizeName: string) => boolean;
  onToggleQuickSize: (sz: string) => void;
  onOpenAddSizeForColor: (colorName: string) => void;
  onAddStagedVariants: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function AdjustStockTab({
  activeProduct,
  availableColors,
  isProductLocked,
  hasAdjustChanges,
  isSavingAdjust,
  showAddVariantForm,
  setShowAddVariantForm,
  newColorName,
  setNewColorName,
  newColorHex,
  setNewColorHex,
  newVariantImageUrl,
  setNewVariantImageUrl,
  quickSizeOptions,
  selectedQuickSizes,
  activeChosenSizes,
  perSizeQtys,
  setPerSizeQtys,
  customSizeInput,
  setCustomSizeInput,
  newVariantQty,
  setNewVariantQty,
  adjustedQtys,
  setAdjustedQtys,
  addedQtys,
  setAddedQtys,
  stagedNewVariants,
  setStagedNewVariants,
  pendingFormResult,
  adjustSummary,
  adjustReason,
  setAdjustReason,
  adjustError,
  setAdjustError,
  checkVariantDuplicate,
  onToggleQuickSize,
  onOpenAddSizeForColor,
  onAddStagedVariants,
  onSubmit,
  onClose,
}: AdjustStockTabProps) {
  const existingVariants = activeProduct.variantsList || [];

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {isProductLocked && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            This product is {activeProduct.isSuspended ? 'suspended' : 'rejected'} and cannot be modified.
          </span>
        </div>
      )}

      {/* Add New Variant Toggle Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h4 className="text-xs font-bold text-navy-900 dark:text-white">
            Variant &amp; Size Stock Matrix (
            {existingVariants.length +
              stagedNewVariants.length +
              pendingFormResult.entries.length}
            )
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Add stock via <strong className="text-emerald-600 dark:text-emerald-400">+Add</strong> or edit total directly, or add a new color / size variant.
          </p>
        </div>
        {!isProductLocked && (
          <button
            type="button"
            onClick={() => {
              setShowAddVariantForm((prev) => !prev);
              setAdjustError(null);
            }}
            className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm shadow-orange-500/20"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{showAddVariantForm ? 'Close Form' : 'Add New Variant'}</span>
          </button>
        )}
      </div>

      {/* Quick 1-click "+ Size" strip for existing colors */}
      {!isProductLocked && availableColors.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950/70 border border-slate-200/80 dark:border-white/10">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
            Quick + Size:
          </span>
          {availableColors.map((colorName) => {
            const matchedColorObj = activeProduct.colors?.find(
              (co) => co.name.toLowerCase() === colorName.toLowerCase()
            );
            return (
              <button
                key={colorName}
                type="button"
                onClick={() => onOpenAddSizeForColor(colorName)}
                className="px-2.5 py-1 rounded-full text-[11px] font-semibold border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 text-navy-900 dark:text-slate-200 hover:border-orange-500 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full border border-black/15 shrink-0"
                  style={{ backgroundColor: matchedColorObj?.hex || '#64748b' }}
                />
                <span>{colorName}</span>
                <Plus className="h-3 w-3 text-orange-500" />
              </button>
            );
          })}
        </div>
      )}

      {/* Inline Add New Variant / Size Form */}
      {showAddVariantForm && !isProductLocked && (
        <AddVariantForm
          activeProduct={activeProduct}
          availableColors={availableColors}
          quickSizeOptions={quickSizeOptions}
          newColorName={newColorName}
          setNewColorName={setNewColorName}
          newColorHex={newColorHex}
          setNewColorHex={setNewColorHex}
          newVariantImageUrl={newVariantImageUrl}
          setNewVariantImageUrl={setNewVariantImageUrl}
          selectedQuickSizes={selectedQuickSizes}
          activeChosenSizes={activeChosenSizes}
          perSizeQtys={perSizeQtys}
          setPerSizeQtys={setPerSizeQtys}
          customSizeInput={customSizeInput}
          setCustomSizeInput={setCustomSizeInput}
          newVariantQty={newVariantQty}
          setNewVariantQty={setNewVariantQty}
          pendingFormResult={pendingFormResult}
          checkVariantDuplicate={checkVariantDuplicate}
          onToggleQuickSize={onToggleQuickSize}
          onAddStagedVariants={onAddStagedVariants}
          onError={setAdjustError}
        />
      )}

      {adjustError && (
        <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{adjustError}</span>
        </div>
      )}

      {/* Variants & Sizes Table */}
      <VariantStockMatrix
        activeProduct={activeProduct}
        isProductLocked={isProductLocked}
        adjustedQtys={adjustedQtys}
        setAdjustedQtys={setAdjustedQtys}
        addedQtys={addedQtys}
        setAddedQtys={setAddedQtys}
        stagedNewVariants={stagedNewVariants}
        setStagedNewVariants={setStagedNewVariants}
        adjustSummary={adjustSummary}
      />

      {/* Adjustment Note */}
      <div>
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
          Adjustment Reason / Note (Optional)
        </label>
        <input
          type="text"
          value={adjustReason}
          onChange={(e) => setAdjustReason(e.target.value)}
          placeholder="e.g. Added new XL/XXL sizes and updated physical count"
          className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-navy-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-orange-500"
        />
      </div>

      {/* Actions */}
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
          disabled={isProductLocked || !hasAdjustChanges || isSavingAdjust}
          className="px-5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold transition-all cursor-pointer shadow-md shadow-orange-500/20 flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSavingAdjust ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Saving...</span>
            </>
          ) : (
            <>
              <Check className="h-3.5 w-3.5" />
              <span>Save Variants &amp; Stock</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
