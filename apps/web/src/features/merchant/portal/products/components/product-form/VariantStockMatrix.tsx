'use client';

import React from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { ProductVariantConfig } from '../../types';

interface VariantStockMatrixProps {
  generatedVariants: ProductVariantConfig[];
  computedTotalStock: number;
  isAcceptedByAdmin: boolean;
  bulkStockValue: string;
  onBulkStockValueChange: (val: string) => void;
  onBulkApplyStock: () => void;
  onStockChange: (variantId: string, val: number) => void;
  onRemoveVariant: (variantId: string) => void;
}

export function VariantStockMatrix({
  generatedVariants,
  computedTotalStock,
  isAcceptedByAdmin,
  bulkStockValue,
  onBulkStockValueChange,
  onBulkApplyStock,
  onStockChange,
  onRemoveVariant,
}: VariantStockMatrixProps) {
  return (
    <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-white/5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Variant Stock Matrix
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {generatedVariants.length} Active Variant{generatedVariants.length === 1 ? '' : 's'} · Total:{' '}
            <strong className="text-slate-900 dark:text-white font-mono">
              {computedTotalStock} units
            </strong>
          </p>
        </div>

        {/* Bulk Stock Setter */}
        {!isAcceptedByAdmin ? (
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Bulk fill:
            </span>
            <input
              type="number"
              min="0"
              value={bulkStockValue}
              onChange={(e) => onBulkStockValueChange(e.target.value)}
              className="w-20 px-3 py-1.5 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-xl text-xs font-mono font-bold text-center focus:outline-none focus:border-orange-500 shadow-xs"
            />
            <button
              type="button"
              onClick={onBulkApplyStock}
              className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 text-xs font-bold text-slate-800 dark:text-slate-200 transition-colors cursor-pointer shadow-xs"
            >
              Apply All
            </button>
          </div>
        ) : (
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs font-semibold border border-amber-500/20">
            Stock Locked by Warehouse
          </span>
        )}
      </div>

      {isAcceptedByAdmin && (
        <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            Warehouse Stock Protected: Inventory counts can only be adjusted by warehouse physical receiving, inbound restock, or customer returns.
          </span>
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 overflow-hidden bg-white dark:bg-navy-900 shadow-xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/80 dark:bg-navy-950 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200/80 dark:border-white/10 text-[11px]">
            <tr>
              <th className="py-3 px-4">Variant SKU</th>
              <th className="py-3 px-4">Color / Attribute</th>
              <th className="py-3 px-4">Size / Spec</th>
              <th className="py-3 px-4 text-right">Warehouse Stock</th>
              <th className="py-3 px-4 w-10"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {generatedVariants.map((v) => (
              <tr
                key={v.id}
                className="hover:bg-slate-50/50 dark:hover:bg-navy-950/40 transition-colors"
              >
                <td className="py-3 px-4 font-mono font-bold text-slate-800 dark:text-slate-200 text-xs">
                  {v.variantSku}
                </td>
                <td className="py-3 px-4 text-slate-700 dark:text-slate-300 font-medium">
                  {v.color || v.attributeName || 'Standard'}
                </td>
                <td className="py-3 px-4">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-navy-800 text-slate-800 dark:text-slate-200 text-xs font-mono font-bold">
                    {v.size || v.attributeValue || 'Default'}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <input
                    type="number"
                    min="0"
                    value={v.stock}
                    disabled={isAcceptedByAdmin}
                    onChange={(e) => onStockChange(v.id, Number(e.target.value) || 0)}
                    className={`w-24 px-3 py-1.5 text-right border rounded-xl text-xs font-mono font-bold shadow-xs ${
                      isAcceptedByAdmin
                        ? 'bg-slate-100 dark:bg-navy-800/80 border-slate-200 dark:border-white/10 text-slate-500 cursor-not-allowed'
                        : 'bg-slate-50/60 dark:bg-navy-950/60 border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:border-orange-500'
                    }`}
                  />
                </td>
                <td className="py-3 px-4 text-center">
                  {!isAcceptedByAdmin && (
                    <button
                      type="button"
                      onClick={() => onRemoveVariant(v.id)}
                      className="text-slate-400 hover:text-rose-500 p-1 cursor-pointer"
                      title="Exclude variant from stock"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
