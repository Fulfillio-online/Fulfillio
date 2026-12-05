'use client';

import React from 'react';
import { Check } from 'lucide-react';
import { MerchantProductItem } from '../../../types';
import { PendingFormResult } from './types';
import { VariantImageUpload } from './VariantImageUpload';

interface AddVariantFormProps {
  activeProduct: MerchantProductItem;
  availableColors: string[];
  quickSizeOptions: string[];
  newColorName: string;
  setNewColorName: (val: string) => void;
  newColorHex: string;
  setNewColorHex: (val: string) => void;
  newVariantImageUrl: string;
  setNewVariantImageUrl: (val: string) => void;
  selectedQuickSizes: string[];
  activeChosenSizes: string[];
  perSizeQtys: Record<string, number>;
  setPerSizeQtys: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  customSizeInput: string;
  setCustomSizeInput: (val: string) => void;
  newVariantQty: number;
  setNewVariantQty: (val: number) => void;
  pendingFormResult: PendingFormResult;
  checkVariantDuplicate: (colorName: string, sizeName: string) => boolean;
  onToggleQuickSize: (sz: string) => void;
  onAddStagedVariants: () => void;
  onError: (msg: string | null) => void;
}

export function AddVariantForm({
  activeProduct,
  availableColors,
  quickSizeOptions,
  newColorName,
  setNewColorName,
  newColorHex,
  setNewColorHex,
  newVariantImageUrl,
  setNewVariantImageUrl,
  selectedQuickSizes,
  activeChosenSizes,
  perSizeQtys,
  setPerSizeQtys,
  customSizeInput,
  setCustomSizeInput,
  newVariantQty,
  setNewVariantQty,
  pendingFormResult,
  checkVariantDuplicate,
  onToggleQuickSize,
  onAddStagedVariants,
  onError,
}: AddVariantFormProps) {
  return (
    <div className="p-4 rounded-xl bg-orange-50/70 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-500/30 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-orange-700 dark:text-orange-300">
          New Variant / Size Configuration
        </span>
        <span className="text-[10px] text-slate-500 dark:text-slate-400">
          Set color, sizes, and exact quantity per size
        </span>
      </div>

      {/* Color input + default qty */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Color / Variant Name (Optional)
          </label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={newColorHex}
              onChange={(e) => setNewColorHex(e.target.value)}
              title="Pick color swatch"
              className="h-8 w-9 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 cursor-pointer shrink-0 p-0.5"
            />
            <input
              type="text"
              value={newColorName}
              onChange={(e) => setNewColorName(e.target.value)}
              placeholder="e.g. Navy Blue, Olive, Black"
              className="w-full px-3 py-1.5 bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-navy-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-orange-500"
            />
          </div>
          {availableColors.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
              <span className="text-[10px] text-slate-500">Existing:</span>
              {availableColors.map((c) => {
                const matchedColorObj = activeProduct.colors?.find(
                  (co) => co.name.toLowerCase() === c.toLowerCase()
                );
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setNewColorName(c);
                      if (matchedColorObj?.hex) setNewColorHex(matchedColorObj.hex);
                      setNewVariantImageUrl(matchedColorObj?.imageUrl || '');
                    }}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer flex items-center gap-1 ${
                      newColorName.toLowerCase() === c.toLowerCase()
                        ? 'bg-orange-600 text-white border-orange-600'
                        : 'bg-white dark:bg-navy-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-orange-400'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full border border-black/10"
                      style={{ backgroundColor: matchedColorObj?.hex || '#64748b' }}
                    />
                    {c}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Default Qty
            </label>
            {activeChosenSizes.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const next: Record<string, number> = {};
                  activeChosenSizes.forEach((sz) => {
                    next[sz] = newVariantQty;
                  });
                  setPerSizeQtys(next);
                }}
                className="text-[10px] font-bold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
              >
                Apply to all
              </button>
            )}
          </div>
          <input
            type="number"
            min="0"
            value={newVariantQty}
            onChange={(e) => setNewVariantQty(Math.max(0, Number(e.target.value) || 0))}
            className="w-full px-3 py-1.5 bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-bold font-mono text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
          />
        </div>
      </div>

      {/* Color / Variant Image Upload */}
      <VariantImageUpload
        imageUrl={newVariantImageUrl}
        onChange={setNewVariantImageUrl}
        onError={onError}
      />

      {/* Size / Spec selector */}
      <div>
        <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
          Select Size(s) or Enter Custom Size / Spec
        </label>
        <div className="flex items-center gap-1.5 flex-wrap mb-2">
          {quickSizeOptions.map((sz) => {
            const active = selectedQuickSizes.includes(sz);
            const alreadyExists = checkVariantDuplicate(newColorName, sz);
            return (
              <button
                key={sz}
                type="button"
                disabled={alreadyExists}
                onClick={() => onToggleQuickSize(sz)}
                title={
                  alreadyExists
                    ? `${newColorName || 'Standard'} / ${sz} already exists`
                    : `Select size ${sz}`
                }
                className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold border transition-all ${
                  alreadyExists
                    ? 'bg-slate-100 dark:bg-navy-950 text-slate-400 dark:text-slate-600 border-slate-200 dark:border-white/5 cursor-not-allowed line-through'
                    : active
                    ? 'bg-orange-600 text-white border-orange-600 shadow-xs cursor-pointer'
                    : 'bg-white dark:bg-navy-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-orange-400 cursor-pointer'
                }`}
              >
                {sz}
                {alreadyExists ? ' (Exists)' : ''}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={customSizeInput}
            onChange={(e) => setCustomSizeInput(e.target.value)}
            placeholder="Custom size / spec (e.g. 42, 44 or 256GB, 500ml)"
            className="flex-1 px-3 py-1.5 bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-navy-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-orange-500"
          />
          <button
            type="button"
            onClick={onAddStagedVariants}
            className="px-3.5 py-1.5 rounded-lg bg-navy-900 dark:bg-orange-600 hover:bg-navy-800 dark:hover:bg-orange-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Add to List</span>
          </button>
        </div>
      </div>

      {/* Per-Size Quantity Grid */}
      {activeChosenSizes.length > 0 && (
        <div className="pt-2 border-t border-orange-200/70 dark:border-orange-500/20 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-navy-900 dark:text-white">
              Quantity per Selected Size
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              Customize stock for each size individually
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {activeChosenSizes.map((sz) => {
              const isDup = checkVariantDuplicate(newColorName, sz);
              const qtyVal = perSizeQtys[sz] ?? newVariantQty;
              return (
                <div
                  key={sz}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${
                    isDup
                      ? 'bg-slate-100 dark:bg-navy-950 border-slate-200 dark:border-white/5 opacity-60'
                      : 'bg-white dark:bg-navy-900 border-orange-200 dark:border-orange-500/30'
                  }`}
                >
                  <span className="text-[11px] font-mono font-bold text-navy-900 dark:text-white truncate">
                    {sz}
                  </span>
                  <input
                    type="number"
                    min="0"
                    disabled={isDup}
                    value={qtyVal}
                    onChange={(e) => {
                      const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                      setPerSizeQtys((prev) => ({ ...prev, [sz]: val }));
                    }}
                    aria-label={`Quantity for size ${sz}`}
                    className="w-16 h-6 px-1.5 text-center bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded text-xs font-mono font-bold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {pendingFormResult.entries.length > 0 && (
        <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span>
            <strong>{pendingFormResult.entries.length}</strong> new variant(s) ready (
            <strong>
              +{pendingFormResult.entries.reduce((s, e) => s + e.stock, 0)} pcs
            </strong>
            ). Click <strong>&ldquo;Add to List&rdquo;</strong> to add another color, or{' '}
            <strong>&ldquo;Save Variants &amp; Stock&rdquo;</strong> below.
          </span>
        </div>
      )}
    </div>
  );
}
