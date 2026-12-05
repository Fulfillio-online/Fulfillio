'use client';

import React from 'react';
import { Plus, Minus, Trash2 } from 'lucide-react';
import { StagedNewVariant } from './types';

interface StagedVariantRowProps {
  variant: StagedNewVariant;
  onChangeStock: (tempId: string, nextStock: number) => void;
  onRemove: (tempId: string) => void;
}

export function StagedVariantRow({
  variant: nv,
  onChangeStock,
  onRemove,
}: StagedVariantRowProps) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-emerald-50/60 dark:bg-emerald-950/20">
      <div className="min-w-0 flex-1 flex items-center gap-2.5">
        {nv.imageUrl && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={nv.imageUrl}
            alt={nv.color || 'Variant'}
            className="h-8 w-8 rounded-lg object-cover border border-emerald-300 dark:border-emerald-500/40 shrink-0"
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold uppercase tracking-wider">
              New
            </span>
            {nv.color && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-900 dark:text-white">
                <span
                  className="h-2.5 w-2.5 rounded-full border border-black/15 shrink-0"
                  style={{ backgroundColor: nv.hex || '#111827' }}
                />
                {nv.color}
              </span>
            )}
            {nv.size && (
              <span className="px-2 py-0.5 rounded-md bg-white dark:bg-navy-800 border border-emerald-300 dark:border-emerald-500/30 text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300">
                {nv.size}
              </span>
            )}
          </div>
          <div className="text-[10px] font-mono text-emerald-700/80 dark:text-emerald-400/80 mt-0.5 truncate">
            {nv.previewSku}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={nv.stock <= 0}
          onClick={() => onChangeStock(nv.tempId, Math.max(0, nv.stock - 1))}
          className="h-7 w-7 rounded-lg border border-emerald-300 dark:border-emerald-500/30 bg-white dark:bg-navy-950 flex items-center justify-center text-emerald-700 dark:text-emerald-300 disabled:opacity-40 cursor-pointer"
          aria-label="Decrease new variant quantity"
        >
          <Minus className="h-3 w-3" />
        </button>
        <input
          type="number"
          min="0"
          value={nv.stock}
          onChange={(e) =>
            onChangeStock(nv.tempId, Math.max(0, Math.round(Number(e.target.value) || 0)))
          }
          className="w-16 h-7 px-2 text-center bg-white dark:bg-navy-950 border border-emerald-300 dark:border-emerald-500/30 rounded-lg text-xs font-mono font-bold text-navy-900 dark:text-white focus:outline-none focus:border-emerald-500"
        />
        <button
          type="button"
          onClick={() => onChangeStock(nv.tempId, nv.stock + 1)}
          className="h-7 w-7 rounded-lg border border-emerald-300 dark:border-emerald-500/30 bg-white dark:bg-navy-950 flex items-center justify-center text-emerald-700 dark:text-emerald-300 cursor-pointer"
          aria-label="Increase new variant quantity"
        >
          <Plus className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={() => onRemove(nv.tempId)}
          className="h-7 w-7 rounded-lg text-rose-500 hover:bg-rose-500/10 flex items-center justify-center transition-colors cursor-pointer"
          title="Remove staged variant"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
