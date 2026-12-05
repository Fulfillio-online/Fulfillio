'use client';

import React from 'react';

interface PublishingStatusSectionProps {
  isApprovedByAdmin: boolean;
  status: 'PUBLISHED' | 'DRAFT';
  onStatusChange: (status: 'PUBLISHED' | 'DRAFT') => void;
}

export function PublishingStatusSection({
  isApprovedByAdmin,
  status,
  onStatusChange,
}: PublishingStatusSectionProps) {
  return (
    <section className="bg-white dark:bg-navy-900/90 rounded-2xl border border-slate-200/80 dark:border-white/10 p-6 sm:p-8 shadow-[0_1px_3px_rgba(0,0,0,0.04)] space-y-4">
      <h2 className="text-base font-bold text-slate-900 dark:text-white">
        Publishing Status
      </h2>

      {!isApprovedByAdmin ? (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 space-y-1">
          <p className="font-bold">Pending Warehouse Intake QA Approval</p>
          <p className="text-[11px] text-amber-700 dark:text-amber-400/90 leading-relaxed">
            When physical stock is delivered to the warehouse dock, an intake manager will assign your rack/shelf bin and automatically move this product to Published status.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 max-w-xs">
          <button
            type="button"
            onClick={() => onStatusChange('PUBLISHED')}
            className={`py-2.5 px-4 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
              status === 'PUBLISHED'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 ring-2 ring-emerald-500/20'
                : 'bg-slate-50 dark:bg-navy-950 text-slate-500 border-slate-200 dark:border-white/10 hover:border-slate-300'
            }`}
          >
            Published
          </button>
          <button
            type="button"
            onClick={() => onStatusChange('DRAFT')}
            className={`py-2.5 px-4 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
              status === 'DRAFT'
                ? 'bg-slate-100 dark:bg-navy-800 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-white/20'
                : 'bg-slate-50 dark:bg-navy-950 text-slate-500 border-slate-200 dark:border-white/10 hover:border-slate-300'
            }`}
          >
            Draft
          </button>
        </div>
      )}
    </section>
  );
}
