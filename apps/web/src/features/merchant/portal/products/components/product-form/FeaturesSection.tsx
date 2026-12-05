'use client';

import React from 'react';
import { Trash2 } from 'lucide-react';

interface FeaturesSectionProps {
  features: string[];
  newFeatureText: string;
  onNewFeatureTextChange: (val: string) => void;
  onAddFeature: () => void;
  onRemoveFeature: (idx: number) => void;
}

export function FeaturesSection({
  features,
  newFeatureText,
  onNewFeatureTextChange,
  onAddFeature,
  onRemoveFeature,
}: FeaturesSectionProps) {
  return (
    <section className="bg-white dark:bg-navy-900/90 rounded-2xl border border-slate-200/80 dark:border-white/10 p-6 sm:p-8 shadow-[0_1px_3px_rgba(0,0,0,0.04)] space-y-6">
      <div className="border-b border-slate-100 dark:border-white/5 pb-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Key Highlights &amp; Features
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Concise bullet points printed on invoices and product memos.
        </p>
      </div>

      <div className="flex gap-2.5">
        <input
          type="text"
          value={newFeatureText}
          onChange={(e) => onNewFeatureTextChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onAddFeature();
            }
          }}
          placeholder="e.g. 100% Pre-shrunk combed cotton"
          className="flex-1 px-4 py-3 bg-white dark:bg-navy-950/60 border border-slate-200 dark:border-white/10 rounded-xl text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-orange-500/10 focus:border-orange-500 transition-all shadow-xs"
        />
        <button
          type="button"
          onClick={onAddFeature}
          className="px-5 py-3 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 text-xs font-bold text-slate-800 dark:text-slate-200 transition-colors cursor-pointer shadow-xs"
        >
          Add Bullet
        </button>
      </div>

      <div className="space-y-2 pt-1">
        {features.map((feat, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between p-3 rounded-xl bg-slate-50/60 dark:bg-navy-950/40 border border-slate-200/60 dark:border-white/5 text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            <span>• {feat}</span>
            <button
              type="button"
              onClick={() => onRemoveFeature(idx)}
              className="text-slate-400 hover:text-rose-500 p-1 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
