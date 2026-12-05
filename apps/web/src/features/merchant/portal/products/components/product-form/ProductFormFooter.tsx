'use client';

import React from 'react';
import Link from 'next/link';
import { Check, FileText } from 'lucide-react';
import { MerchantProductItem } from '../../../types';
import { SubmitActionType } from './types';

interface ProductFormFooterProps {
  isAcceptedByAdmin: boolean;
  isSubmitting: boolean;
  isBlockedFromEdit: boolean;
  isPublishedEdit: boolean;
  isInitialDraft: boolean;
  initialProduct?: MerchantProductItem | null;
  onSubmit: (actionType: SubmitActionType) => void;
}

export function ProductFormFooter({
  isAcceptedByAdmin,
  isSubmitting,
  isBlockedFromEdit,
  isPublishedEdit,
  isInitialDraft,
  initialProduct,
  onSubmit,
}: ProductFormFooterProps) {
  return (
    <div className="flex items-center justify-end gap-3 pt-4">
      <Link
        href="/merchant/products"
        className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 transition-colors"
      >
        Discard
      </Link>

      {/* Option 1: Save as Draft (Only available before admin approval) */}
      {!isAcceptedByAdmin && (
        <button
          type="button"
          onClick={() => onSubmit('DRAFT')}
          disabled={isSubmitting}
          className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-navy-800 hover:bg-slate-50 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shadow-xs active:scale-[0.98] disabled:opacity-50"
          title="Save as private draft (only visible in your merchant dashboard)"
        >
          <FileText className="h-4 w-4 text-amber-500" />
          <span>Save as Draft</span>
        </button>
      )}

      {/* Option 2: Save to Publish / Submit for Approval / Submit Edit for Approval */}
      <button
        type="button"
        onClick={() => onSubmit('PENDING_APPROVAL')}
        disabled={isSubmitting || isBlockedFromEdit}
        className="px-6 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-bold shadow-[0_1px_2px_rgba(242,107,29,0.25)] transition-all flex items-center gap-2 cursor-pointer active:scale-[0.98]"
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
            <div className="h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            <span>Saving...</span>
          </>
        ) : (
          <>
            <Check className="h-4 w-4 stroke-[2.5]" />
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
  );
}
