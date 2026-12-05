'use client';

import React from 'react';
import { Package, Plus, Trash2 } from 'lucide-react';
import { ColorSwatch } from '../../types';
import { ColorPickerInput } from '../ColorPickerInput';

interface FashionVariantsEditorProps {
  colors: ColorSwatch[];
  allSizes: string[];
  imageUrl: string;
  customSizeInputs: Record<string, string>;
  onAddColor: () => void;
  onUpdateColorHex: (colorId: string, hex: string, suggestedName?: string) => void;
  onUpdateColorName: (colorId: string, name: string) => void;
  onTriggerColorUpload: (colorId: string) => void;
  onRemoveColor: (colorId: string) => void;
  onToggleColorSize: (colorId: string, size: string) => void;
  onCustomSizeInputChange: (colorId: string, value: string) => void;
  onAddCustomSizeToColor: (colorId: string) => void;
}

export function FashionVariantsEditor({
  colors,
  allSizes,
  imageUrl,
  customSizeInputs,
  onAddColor,
  onUpdateColorHex,
  onUpdateColorName,
  onTriggerColorUpload,
  onRemoveColor,
  onToggleColorSize,
  onCustomSizeInputChange,
  onAddCustomSizeToColor,
}: FashionVariantsEditorProps) {
  return (
    <div className="space-y-5 pt-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-900 dark:text-white">
          Color Swatches &amp; Associated Sizes ({colors.length})
        </span>
        <button
          type="button"
          onClick={onAddColor}
          className="text-xs font-bold text-orange-600 dark:text-orange-400 hover:underline flex items-center gap-1 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Add Another Color</span>
        </button>
      </div>

      <div className="space-y-4">
        {colors.map((c) => {
          const activeSizes = c.sizes && c.sizes.length > 0 ? c.sizes : allSizes;
          return (
            <div
              key={c.id}
              className="p-4 sm:p-5 rounded-2xl bg-slate-50/70 dark:bg-navy-950/50 border border-slate-200/80 dark:border-white/10 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <ColorPickerInput
                    colorHex={c.hex}
                    colorName={c.name}
                    onChange={(hex: string, suggestedName?: string) =>
                      onUpdateColorHex(c.id, hex, suggestedName)
                    }
                  />
                  <input
                    type="text"
                    value={c.name}
                    onChange={(e) => onUpdateColorName(c.id, e.target.value)}
                    placeholder="Color name (e.g. Jet Black)"
                    className="flex-1 max-w-sm px-4 py-2.5 bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 shadow-xs"
                  />
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div
                    onClick={() => onTriggerColorUpload(c.id)}
                    className="relative h-9 w-9 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 overflow-hidden flex items-center justify-center cursor-pointer hover:border-orange-500 transition-colors shadow-xs"
                    title="Upload swatch photo"
                  >
                    {c.imageUrl || imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={c.imageUrl || imageUrl}
                        alt={c.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Package className="h-4 w-4 text-slate-400" />
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onTriggerColorUpload(c.id)}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 transition-colors cursor-pointer shadow-xs"
                  >
                    Upload Photo
                  </button>

                  {colors.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveColor(c.id)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-navy-900 transition-colors cursor-pointer"
                      title="Delete color"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Active sizes chips */}
              <div className="pt-3 border-t border-slate-200/60 dark:border-white/5 flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
                  Available Sizes:
                </span>
                {allSizes.map((sz) => {
                  const isSzActive = activeSizes.includes(sz);
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => onToggleColorSize(c.id, sz)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        isSzActive
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent shadow-xs'
                          : 'bg-white dark:bg-navy-900 text-slate-500 border-slate-200 dark:border-white/10 hover:border-slate-300'
                      }`}
                    >
                      {sz}
                    </button>
                  );
                })}

                {/* Custom size adder */}
                <div className="inline-flex items-center gap-1.5 ml-2">
                  <input
                    type="text"
                    placeholder="+ Size"
                    value={customSizeInputs[c.id] || ''}
                    onChange={(e) => onCustomSizeInputChange(c.id, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        onAddCustomSizeToColor(c.id);
                      }
                    }}
                    className="w-20 px-3 py-1.5 bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 shadow-xs"
                  />
                  <button
                    type="button"
                    onClick={() => onAddCustomSizeToColor(c.id)}
                    className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-navy-800 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
