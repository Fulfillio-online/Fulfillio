'use client';

import React from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { MerchantCategoryItem } from '../../../types';

interface BasicInfoSectionProps {
  title: string;
  onTitleChange: (val: string) => void;
  masterSku: string;
  onMasterSkuChange: (val: string) => void;
  copiedSku: boolean;
  onCopySku: () => void;
  onGenerateNewSku: () => void;
  isPublishedEdit: boolean;
  declaredValue: string;
  onDeclaredValueChange: (val: string) => void;
  category: string;
  onCategoryChange: (val: string) => void;
  subcategory: string;
  onSubcategoryChange: (val: string) => void;
  categories: MerchantCategoryItem[];
  description: string;
  onDescriptionChange: (val: string) => void;
}

export function BasicInfoSection({
  title,
  onTitleChange,
  masterSku,
  onMasterSkuChange,
  copiedSku,
  onCopySku,
  onGenerateNewSku,
  isPublishedEdit,
  declaredValue,
  onDeclaredValueChange,
  category,
  onCategoryChange,
  subcategory,
  onSubcategoryChange,
  categories,
  description,
  onDescriptionChange,
}: BasicInfoSectionProps) {
  return (
    <section className="bg-white dark:bg-navy-900/90 rounded-2xl border border-slate-200/80 dark:border-white/10 p-6 sm:p-8 shadow-[0_1px_3px_rgba(0,0,0,0.04)] space-y-6">
      <div className="border-b border-slate-100 dark:border-white/5 pb-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Basic Information
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Specify your product title, master SKU code, and category classification.
        </p>
      </div>

      <div className="space-y-5">
        {/* Title */}
        <div>
          <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
            Product Name <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="e.g. Mens Heavyweight Half Zip Fleece Hoodie"
            className="w-full px-4 py-3 bg-white dark:bg-navy-950/60 border border-slate-200 dark:border-white/10 rounded-xl text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-orange-500/10 focus:border-orange-500 transition-all shadow-xs"
          />
        </div>

        {/* Master SKU and Declare Price Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                Master SKU <span className="text-rose-500">*</span>
              </label>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onCopySku}
                  className="text-xs text-slate-500 hover:text-orange-600 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  {copiedSku ? (
                    <Check className="h-3 w-3 text-emerald-500" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedSku ? 'Copied' : 'Copy'}</span>
                </button>
                {!isPublishedEdit && (
                  <button
                    type="button"
                    onClick={onGenerateNewSku}
                    className="text-xs text-slate-500 hover:text-orange-600 flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Generate</span>
                  </button>
                )}
              </div>
            </div>
            <input
              type="text"
              required
              disabled={isPublishedEdit}
              value={masterSku}
              onChange={(e) => onMasterSkuChange(e.target.value.toUpperCase())}
              placeholder="e.g. MC-101-PRD-820"
              className={`w-full px-4 py-3 border border-slate-200 dark:border-white/10 rounded-xl text-sm font-mono font-bold tracking-wider transition-all shadow-xs ${
                isPublishedEdit
                  ? 'bg-slate-100 dark:bg-navy-800/80 text-slate-500 cursor-not-allowed'
                  : 'bg-white dark:bg-navy-950/60 text-slate-900 dark:text-white focus:outline-none focus:ring-4 focus:ring-orange-500/10 focus:border-orange-500'
              }`}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
              Declare Price (৳ BDT) <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">
                ৳
              </span>
              <input
                type="number"
                min="0"
                step="1"
                required
                value={declaredValue}
                onChange={(e) => onDeclaredValueChange(e.target.value)}
                placeholder="850"
                className="w-full pl-8 pr-4 py-3 bg-white dark:bg-navy-950/60 border border-slate-200 dark:border-white/10 rounded-xl text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-orange-500/10 focus:border-orange-500 transition-all shadow-xs"
              />
            </div>
            <span className="text-[11px] text-slate-400 mt-1 block">
              Official declared unit price for store &amp; memo
            </span>
          </div>
        </div>

        {/* Category and Subcategory Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => {
                const newCat = e.target.value;
                onCategoryChange(newCat);
                const found = categories.find(
                  (c: MerchantCategoryItem) => c.name.toLowerCase() === newCat.toLowerCase()
                );
                if (found && found.subcategories && found.subcategories.length > 0) {
                  onSubcategoryChange(found.subcategories[0].name);
                }
              }}
              className="w-full px-4 py-3 bg-white dark:bg-navy-950/60 border border-slate-200 dark:border-white/10 rounded-xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-4 focus:ring-orange-500/10 focus:border-orange-500 transition-all shadow-xs"
            >
              {categories.map((c: MerchantCategoryItem) => (
                <option key={c.id || c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
              {!categories.some(
                (c: MerchantCategoryItem) => c.name.toLowerCase() === category.toLowerCase()
              ) && <option value={category}>{category}</option>}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
              Subcategory
            </label>
            <input
              type="text"
              value={subcategory}
              onChange={(e) => onSubcategoryChange(e.target.value)}
              placeholder="e.g. Hoodie, T-Shirt, Gadgets"
              className="w-full px-4 py-3 bg-white dark:bg-navy-950/60 border border-slate-200 dark:border-white/10 rounded-xl text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-orange-500/10 focus:border-orange-500 transition-all shadow-xs"
            />
          </div>
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
            Product Description
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => onDescriptionChange(e.target.value)}
            placeholder="Describe fabric materials, fit specifications, care instructions, or warranty details..."
            className="w-full px-4 py-3 bg-white dark:bg-navy-950/60 border border-slate-200 dark:border-white/10 rounded-xl text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-orange-500/10 focus:border-orange-500 transition-all shadow-xs leading-relaxed"
          />
        </div>
      </div>
    </section>
  );
}
