'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, AlertCircle, X, FileText } from 'lucide-react';
import { MerchantProductItem } from '../../../types';
import { SubmitActionType } from './types';

interface ProductFormHeaderProps {
  isEdit: boolean;
  title: string;
  masterSku: string;
  merchantCode: string;
  status: 'PUBLISHED' | 'DRAFT';
  isPublishedEdit: boolean;
  isApprovedByAdmin: boolean;
  isAcceptedByAdmin: boolean;
  isBlockedFromEdit: boolean;
  isInitialDraft: boolean;
  isSubmitting: boolean;
  submitError: string | null;
  initialProduct?: MerchantProductItem | null;
  onDismissError: () => void;
  onSubmit: (actionType: SubmitActionType) => void;
}

export function ProductFormHeader({
  isEdit,
  title,
  masterSku,
  merchantCode,
  status,
  isPublishedEdit,
  isApprovedByAdmin,
  isAcceptedByAdmin,
  isBlockedFromEdit,
  isInitialDraft,
  isSubmitting,
  submitError,
  initialProduct,
  onDismissError,
  onSubmit,
}: ProductFormHeaderProps) {
  return (
    <>
      {/* 1. Sticky Frosted Header */}
      <header className="sticky top-0 z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 py-4 bg-white/95 dark:bg-navy-950/95 backdrop-blur-md border-b border-slate-200/80 dark:border-white/10 mb-8 transition-all">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/merchant/products"
              className="h-9 w-9 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-navy-800 flex items-center justify-center transition-all shrink-0 shadow-xs"
              title="Return to products"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>

            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                  {isEdit ? title || 'Edit Product' : 'Add New Product'}
                </h1>
                <span
                  className={`inline-flex items-center text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full border ${
                    isPublishedEdit
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                      : !isApprovedByAdmin
                      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20'
                      : status === 'PUBLISHED'
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                      : 'bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
                  }`}
                >
                  {isPublishedEdit ? 'Published' : !isApprovedByAdmin ? 'Pending Approval' : status}
                </span>
                {isPublishedEdit && initialProduct?.editState === 'EDIT_APPROVAL_PENDING' && (
                  <span className="inline-flex items-center text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full border bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30">
                    Pending Edit Review
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                {masterSku} · {merchantCode}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/merchant/products"
              className="hidden sm:inline-flex px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-navy-900 hover:bg-slate-200/80 dark:hover:bg-navy-800 transition-all cursor-pointer"
            >
              Discard
            </Link>

            {/* Option 1: Save as Draft (Only available before admin approval) */}
            {!isAcceptedByAdmin && (
              <button
                type="button"
                onClick={() => onSubmit('DRAFT')}
                disabled={isSubmitting}
                className="px-3.5 sm:px-4 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-navy-800 hover:bg-slate-50 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-[0.98] disabled:opacity-50"
                title="Save as private draft (only visible in your merchant dashboard)"
              >
                <FileText className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                <span>Save as Draft</span>
              </button>
            )}

            {/* Option 2: Save to Publish / Submit for Approval / Submit Edit for Approval */}
            <button
              type="button"
              onClick={() => onSubmit('PENDING_APPROVAL')}
              disabled={isSubmitting || isBlockedFromEdit}
              className="px-4 sm:px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-bold shadow-[0_1px_2px_rgba(242,107,29,0.25)] transition-all flex items-center gap-1.5 cursor-pointer active:scale-[0.98]"
              title={
                isBlockedFromEdit
                  ? 'Product editing is currently locked.'
                  : isPublishedEdit
                  ? 'Submit edits for admin approval without affecting your live published product'
                  : 'Save and submit for warehouse admin approval'
              }
            >
              {isSubmitting ? (
                <>
                  <div className="h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="h-4 w-4 stroke-[2.5] shrink-0" />
                  <span>
                    {isBlockedFromEdit
                      ? 'Editing Locked'
                      : isPublishedEdit
                      ? initialProduct?.editState === 'EDIT_APPROVAL_PENDING'
                        ? 'Update Pending Edit'
                        : 'Submit Edit for Approval'
                      : isInitialDraft
                      ? 'Save to Publish'
                      : 'Save Changes'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Validation Error Banner */}
      {submitError && (
        <div className="mb-8 p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-400 text-xs flex items-center gap-3 shadow-xs">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <div className="flex-1 font-semibold">{submitError}</div>
          <button
            type="button"
            onClick={onDismissError}
            className="text-rose-400 hover:text-rose-600 p-1 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Pending Admin Approval Mode Banner for Published Product Edits */}
      {isPublishedEdit && (
        <div className="mb-8 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-3 shadow-xs">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
          <div className="flex-1 space-y-1 leading-relaxed">
            <div className="font-bold">
              Pending Admin Approval Mode — Live Published Product Remains Active
            </div>
            <p className="text-amber-800/90 dark:text-amber-300/90">
              Any edits you submit here (e.g., color changes, price, title, or photos) will NOT overwrite your live published product immediately. Your product stays published as before while your changes wait in Pending Approval until an Admin approves them.
            </p>
            {initialProduct?.editState === 'EDIT_APPROVAL_PENDING' && (
              <p className="font-semibold text-orange-700 dark:text-orange-300">
                Note: You currently have a pending edit in review — the form below shows your pending changes, and saving will update your pending edit request.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
