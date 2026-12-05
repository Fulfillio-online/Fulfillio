'use client';

import React from 'react';
import { Plus, Minus } from 'lucide-react';
import { MerchantProductItem } from '../../../types';
import { ProductVariantItem } from './types';

interface ExistingVariantRowProps {
  variant: ProductVariantItem;
  activeProduct: MerchantProductItem;
  isProductLocked: boolean;
  adjustedVal: number | undefined;
  addedVal: string | undefined;
  onUpdateAdjusted: (key: string, nextVal: number, origQty: number) => void;
  onUpdateAdded: (key: string, raw: string, origQty: number) => void;
}

export function ExistingVariantRow({
  variant: v,
  activeProduct,
  isProductLocked,
  adjustedVal,
  addedVal,
  onUpdateAdjusted,
  onUpdateAdded,
}: ExistingVariantRowProps) {
  const origQty = Math.max(0, Number(v.stock) || 0);
  const currentVal = adjustedVal !== undefined ? adjustedVal : origQty;
  const delta = currentVal - origQty;
  const colorObj = activeProduct.colors?.find(
    (c) => c.name.toLowerCase() === (v.color || '').toLowerCase()
  );

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-2.5 bg-white dark:bg-navy-900/60 hover:bg-slate-50 dark:hover:bg-navy-800/40 transition-colors">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          {v.color && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-900 dark:text-white">
              <span
                className="h-2.5 w-2.5 rounded-full border border-black/15 shrink-0"
                style={{ backgroundColor: colorObj?.hex || '#64748b' }}
              />
              {v.color}
            </span>
          )}
          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-white/10 text-[11px] font-mono font-bold text-navy-900 dark:text-slate-200">
            {v.size || v.attributeValue || 'Standard'}
          </span>
          <span className="text-[10px] font-mono text-slate-400">
            Current: {origQty}
          </span>
          {delta !== 0 && (
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                delta > 0
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-orange-500/10 text-orange-600 dark:text-orange-400'
              }`}
            >
              {delta > 0 ? `+${delta}` : delta}
            </span>
          )}
        </div>
        <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
          {v.variantSku}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {/* Quick +Add Qty */}
        <div className="flex items-center gap-1">
          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
            +Add
          </span>
          <input
            type="number"
            min="0"
            disabled={isProductLocked}
            value={addedVal ?? ''}
            placeholder="0"
            onChange={(e) => onUpdateAdded(v.id, e.target.value, origQty)}
            title="Quickly add stock quantity to current count"
            className="w-14 h-7 px-1.5 text-center bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-300/80 dark:border-emerald-500/30 rounded-lg text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 placeholder-emerald-600/40 focus:outline-none focus:border-emerald-500"
          />
        </div>

        {/* Total Quantity Stepper */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={isProductLocked || currentVal <= 0}
            onClick={() => onUpdateAdjusted(v.id, Math.max(0, currentVal - 1), origQty)}
            className="h-7 w-7 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-navy-950 hover:bg-slate-100 dark:hover:bg-navy-800 flex items-center justify-center text-slate-600 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
            aria-label="Decrease quantity"
          >
            <Minus className="h-3 w-3" />
          </button>
          <input
            type="number"
            min="0"
            disabled={isProductLocked}
            value={currentVal}
            onChange={(e) =>
              onUpdateAdjusted(v.id, Math.max(0, Math.round(Number(e.target.value) || 0)), origQty)
            }
            aria-label={`Total quantity for ${v.variantSku}`}
            className="w-16 h-7 px-2 text-center bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-mono font-bold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
          />
          <button
            type="button"
            disabled={isProductLocked}
            onClick={() => onUpdateAdjusted(v.id, currentVal + 1, origQty)}
            className="h-7 w-7 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-navy-950 hover:bg-slate-100 dark:hover:bg-navy-800 flex items-center justify-center text-slate-600 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
            aria-label="Increase quantity"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}

interface BaseSkuStockRowProps {
  activeProduct: MerchantProductItem;
  isProductLocked: boolean;
  adjustedVal: number | undefined;
  addedVal: string | undefined;
  onUpdateAdjusted: (key: string, nextVal: number, origQty: number) => void;
  onUpdateAdded: (key: string, raw: string, origQty: number) => void;
}

export function BaseSkuStockRow({
  activeProduct,
  isProductLocked,
  adjustedVal,
  addedVal,
  onUpdateAdjusted,
  onUpdateAdded,
}: BaseSkuStockRowProps) {
  const orig = Math.max(0, Number(activeProduct.stock) || 0);
  const currentVal = adjustedVal ?? activeProduct.stock;

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-3 bg-white dark:bg-navy-900/60">
      <div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-navy-900 dark:text-white">
            Standard (Base SKU)
          </span>
          <span className="text-[10px] font-mono text-slate-400">
            Current: {orig}
          </span>
        </div>
        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
          {activeProduct.sku}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-1">
          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
            +Add
          </span>
          <input
            type="number"
            min="0"
            disabled={isProductLocked}
            value={addedVal ?? ''}
            placeholder="0"
            onChange={(e) => onUpdateAdded('__default__', e.target.value, orig)}
            className="w-14 h-7 px-1.5 text-center bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-300/80 dark:border-emerald-500/30 rounded-lg text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 focus:outline-none focus:border-emerald-500"
          />
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={isProductLocked || currentVal <= 0}
            onClick={() => onUpdateAdjusted('__default__', Math.max(0, (adjustedVal ?? orig) - 1), orig)}
            className="h-7 w-7 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-navy-950 flex items-center justify-center cursor-pointer"
          >
            <Minus className="h-3 w-3" />
          </button>
          <input
            type="number"
            min="0"
            disabled={isProductLocked}
            value={currentVal}
            onChange={(e) =>
              onUpdateAdjusted('__default__', Math.max(0, Math.round(Number(e.target.value) || 0)), orig)
            }
            className="w-16 h-7 px-2 text-center bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-mono font-bold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
          />
          <button
            type="button"
            disabled={isProductLocked}
            onClick={() => onUpdateAdjusted('__default__', (adjustedVal ?? orig) + 1, orig)}
            className="h-7 w-7 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-navy-950 flex items-center justify-center cursor-pointer"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
