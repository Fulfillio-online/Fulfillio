'use client';

import React from 'react';
import { MerchantProductItem } from '../../../types';
import { AdjustSummary, StagedNewVariant } from './types';
import { BaseSkuStockRow, ExistingVariantRow } from './VariantStockRows';
import { StagedVariantRow } from './StagedVariantRow';

interface VariantStockMatrixProps {
  activeProduct: MerchantProductItem;
  isProductLocked: boolean;
  adjustedQtys: Record<string, number>;
  setAdjustedQtys: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  addedQtys: Record<string, string>;
  setAddedQtys: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  stagedNewVariants: StagedNewVariant[];
  setStagedNewVariants: React.Dispatch<React.SetStateAction<StagedNewVariant[]>>;
  adjustSummary: AdjustSummary;
}

export function VariantStockMatrix({
  activeProduct,
  isProductLocked,
  adjustedQtys,
  setAdjustedQtys,
  addedQtys,
  setAddedQtys,
  stagedNewVariants,
  setStagedNewVariants,
  adjustSummary,
}: VariantStockMatrixProps) {
  const existingVariants = activeProduct.variantsList || [];

  const handleUpdateAdjusted = (key: string, nextVal: number, origQty: number) => {
    setAdjustedQtys((prev) => ({ ...prev, [key]: nextVal }));
    setAddedQtys((prev) => ({
      ...prev,
      [key]: nextVal > origQty ? String(nextVal - origQty) : '',
    }));
  };

  const handleUpdateAdded = (key: string, raw: string, origQty: number) => {
    const addNum = raw === '' ? 0 : Math.max(0, Math.round(Number(raw) || 0));
    setAddedQtys((prev) => ({ ...prev, [key]: raw }));
    setAdjustedQtys((prev) => ({
      ...prev,
      [key]: origQty + addNum,
    }));
  };

  const handleStagedStockChange = (tempId: string, nextStock: number) => {
    setStagedNewVariants((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, stock: nextStock } : item))
    );
  };

  const handleRemoveStaged = (tempId: string) => {
    setStagedNewVariants((prev) => prev.filter((item) => item.tempId !== tempId));
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
      <div className="max-h-[260px] overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
        {existingVariants.length > 0 ? (
          existingVariants.map((v) => (
            <ExistingVariantRow
              key={v.id}
              variant={v}
              activeProduct={activeProduct}
              isProductLocked={isProductLocked}
              adjustedVal={adjustedQtys[v.id]}
              addedVal={addedQtys[v.id]}
              onUpdateAdjusted={handleUpdateAdjusted}
              onUpdateAdded={handleUpdateAdded}
            />
          ))
        ) : (
          <BaseSkuStockRow
            activeProduct={activeProduct}
            isProductLocked={isProductLocked}
            adjustedVal={adjustedQtys['__default__']}
            addedVal={addedQtys['__default__']}
            onUpdateAdjusted={handleUpdateAdjusted}
            onUpdateAdded={handleUpdateAdded}
          />
        )}

        {/* Staged New Variants */}
        {stagedNewVariants.map((nv) => (
          <StagedVariantRow
            key={nv.tempId}
            variant={nv}
            onChangeStock={handleStagedStockChange}
            onRemove={handleRemoveStaged}
          />
        ))}
      </div>

      {/* Total Stock Summary Footer */}
      <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-navy-950 border-t border-slate-200 dark:border-white/10 flex items-center justify-between text-xs">
        <span className="text-slate-500 dark:text-slate-400 font-medium">
          Total Stock Summary:
        </span>
        <div className="flex items-center gap-2 font-mono">
          <span className="text-slate-500">{adjustSummary.currentTotal} pcs</span>
          <span className="text-slate-400">→</span>
          <strong className="text-navy-900 dark:text-white text-sm">
            {adjustSummary.newTotal} pcs
          </strong>
          {adjustSummary.newTotal !== adjustSummary.currentTotal && (
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                adjustSummary.newTotal > adjustSummary.currentTotal
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-orange-500/10 text-orange-600 dark:text-orange-400'
              }`}
            >
              {adjustSummary.newTotal > adjustSummary.currentTotal ? '+' : ''}
              {adjustSummary.newTotal - adjustSummary.currentTotal}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
