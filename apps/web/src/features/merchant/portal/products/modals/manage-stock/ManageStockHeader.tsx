'use client';

import React from 'react';
import {
  X,
  ArrowUpRight,
  RotateCcw,
  Package,
  SlidersHorizontal,
} from 'lucide-react';
import { MerchantProductItem } from '../../../types';
import { ManageStockMode } from '../../types';

interface ManageStockHeaderProps {
  activeMode: ManageStockMode;
  activeProduct: MerchantProductItem;
  products: MerchantProductItem[];
  onClose: () => void;
  onModeChange: (mode: ManageStockMode) => void;
  onProductChange: (product: MerchantProductItem) => void;
}

export function ManageStockHeader({
  activeMode,
  activeProduct,
  products,
  onClose,
  onModeChange,
  onProductChange,
}: ManageStockHeaderProps) {
  return (
    <>
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
        <div className="flex items-center gap-2.5">
          <div
            className={`h-9 w-9 rounded-lg flex items-center justify-center ${
              activeMode === 'ADJUST'
                ? 'bg-orange-500/10 border border-orange-500/20 text-orange-500'
                : activeMode === 'RESTOCK'
                ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-500'
                : 'bg-amber-500/10 border border-amber-500/20 text-amber-500'
            }`}
          >
            {activeMode === 'ADJUST' ? (
              <SlidersHorizontal className="h-5 w-5" />
            ) : activeMode === 'RESTOCK' ? (
              <ArrowUpRight className="h-5 w-5" />
            ) : (
              <RotateCcw className="h-5 w-5" />
            )}
          </div>
          <div>
            <h3 className="font-bold text-base text-navy-900 dark:text-white">
              {activeMode === 'ADJUST'
                ? 'Manage Variants & Stock Quantities'
                : activeMode === 'RESTOCK'
                ? 'Inbound Restock Request'
                : 'Product Return & Recall Request'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeMode === 'ADJUST'
                ? 'Add new color/size variants and adjust stock quantities per variant & size.'
                : activeMode === 'RESTOCK'
                ? 'Send additional inventory to warehouse dock for intake & slotting.'
                : 'Withdraw inventory from warehouse back to your shop or physical outlet.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors cursor-pointer"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* 3-Tab Switcher: Variants & Qty | Restock | Return */}
      <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-navy-950 rounded-xl border border-slate-200/80 dark:border-white/10 text-xs font-semibold">
        <button
          type="button"
          onClick={() => onModeChange('ADJUST')}
          className={`py-2 px-2.5 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeMode === 'ADJUST'
              ? 'bg-white dark:bg-navy-800 text-orange-600 dark:text-orange-400 shadow-sm font-bold border border-orange-500/20'
              : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Variants &amp; Qty</span>
        </button>

        <button
          type="button"
          onClick={() => onModeChange('RESTOCK')}
          className={`py-2 px-2.5 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeMode === 'RESTOCK'
              ? 'bg-white dark:bg-navy-800 text-emerald-600 dark:text-emerald-400 shadow-sm font-bold border border-emerald-500/20'
              : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
          }`}
        >
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Restock (+)</span>
        </button>

        <button
          type="button"
          onClick={() => onModeChange('RETURN')}
          className={`py-2 px-2.5 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeMode === 'RETURN'
              ? 'bg-white dark:bg-navy-800 text-amber-600 dark:text-amber-400 shadow-sm font-bold border border-amber-500/20'
              : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
          }`}
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Recall / Return (-)</span>
        </button>
      </div>

      {/* Product Selector Dropdown if multiple products exist */}
      {products.length > 1 && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Select Product:
          </label>
          <select
            value={activeProduct.id}
            onChange={(e) => {
              const found = products.find((p) => p.id === e.target.value);
              if (found) onProductChange(found);
            }}
            className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-xl text-xs font-semibold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500 cursor-pointer"
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({p.sku}) — Total Stock: {p.stock} pcs
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Product summary card */}
      <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10">
        <div className="relative h-12 w-12 rounded-lg bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
          {activeProduct.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={activeProduct.imageUrl}
              alt={activeProduct.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <Package className="h-6 w-6 text-slate-500" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="font-semibold text-navy-900 dark:text-slate-200 text-xs sm:text-sm truncate">
            {activeProduct.title}
          </h4>
          <div className="flex items-center gap-2 mt-0.5 text-xs flex-wrap">
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {activeProduct.sku}
            </span>
            <span className="text-slate-400">•</span>
            <span className="text-slate-600 dark:text-slate-300">
              Total Stock:{' '}
              <strong className="text-emerald-600 dark:text-emerald-400 font-mono">
                {activeProduct.stock}
              </strong>{' '}
              units
            </span>
            {activeProduct.bin && (
              <>
                <span className="text-slate-400">•</span>
                <span className="text-slate-500 font-mono text-[11px]">
                  Bin: {activeProduct.bin}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
