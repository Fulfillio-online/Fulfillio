'use client';

import React from 'react';
import { MerchantProductItem } from '../../../types';
import { ManageStockMode } from '../../types';
import { ProductVariantItem } from './types';

interface VariantScopeSelectorProps {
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
  onSelectAllVariants: () => void;
}

export function VariantScopeSelector({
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
  onSelectAllVariants,
}: VariantScopeSelectorProps) {
  const existingVariants = activeProduct.variantsList || [];
  const shouldShow =
    availableColors.length > 0 ||
    availableSizes.length > 0 ||
    (activeMode === 'RETURN' && existingVariants.length > 1);

  if (!shouldShow) return null;

  return (
    <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-navy-950/70 border border-slate-200 dark:border-white/10 space-y-3">
      {activeMode === 'RETURN' && existingVariants.length > 1 && (
        <div className="space-y-1.5">
          <span className="block text-[11px] font-bold text-navy-900 dark:text-slate-200">
            Recall Scope:
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setRecallScope('VARIANT')}
              className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                recallScope === 'VARIANT'
                  ? 'bg-orange-600 text-white border-orange-500 shadow-xs'
                  : 'bg-white dark:bg-navy-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-orange-400'
              }`}
            >
              Specific Variant
            </button>
            <button
              type="button"
              onClick={onSelectAllVariants}
              className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                recallScope === 'ALL_VARIANTS'
                  ? 'bg-orange-600 text-white border-orange-500 shadow-xs'
                  : 'bg-white dark:bg-navy-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-orange-400'
              }`}
            >
              All Variants ({totalProductStock} pcs)
            </button>
          </div>
        </div>
      )}

      {!(activeMode === 'RETURN' && recallScope === 'ALL_VARIANTS') &&
        (availableColors.length > 0 || availableSizes.length > 0) && (
          <>
            <div className="flex items-center justify-between text-xs font-bold text-navy-900 dark:text-slate-200">
              <span>Select Color &amp; Size Variant:</span>
              <span className="text-[11px] text-slate-500 font-normal">
                {activeMode === 'RESTOCK' ? 'Target for restock' : 'Target for return'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {availableColors.length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Color:
                  </label>
                  <select
                    value={selectedColor}
                    onChange={(e) => setSelectedColor(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-semibold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500 cursor-pointer"
                  >
                    {availableColors.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {availableSizes.length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Size / Spec:
                  </label>
                  <select
                    value={selectedSize}
                    onChange={(e) => setSelectedSize(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-semibold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500 cursor-pointer"
                  >
                    {availableSizes.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </>
        )}

      <div className="p-2.5 rounded-lg bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 flex items-center justify-between text-xs">
        <div>
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            {activeMode === 'RETURN' && recallScope === 'ALL_VARIANTS'
              ? 'Target Scope'
              : 'Target Variant SKU'}
          </span>
          <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold block mt-0.5">
            {activeMode === 'RETURN' && recallScope === 'ALL_VARIANTS'
              ? `${activeProduct.sku} · All Variants (${existingVariants.length} variants)`
              : matchedVariant?.variantSku || activeProduct.sku}
          </span>
        </div>
        <div className="text-right">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            Available Warehouse Stock
          </span>
          <span
            className={`font-mono font-extrabold text-sm block mt-0.5 ${
              (activeMode === 'RETURN'
                ? effectiveReturnAvailableStock
                : currentVariantStock) > 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-500 dark:text-rose-400'
            }`}
          >
            {activeMode === 'RETURN'
              ? effectiveReturnAvailableStock
              : currentVariantStock}{' '}
            units
          </span>
        </div>
      </div>
    </div>
  );
}
