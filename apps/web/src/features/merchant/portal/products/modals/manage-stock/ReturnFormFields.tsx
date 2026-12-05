'use client';

import React from 'react';
import { AlertCircle } from 'lucide-react';
import { RETURN_REASONS } from './types';

interface ReturnFormFieldsProps {
  recallScope: 'VARIANT' | 'ALL_VARIANTS';
  selectedColor: string;
  selectedSize: string;
  effectiveReturnAvailableStock: number;
  returnQty: number;
  setReturnQty: (val: number) => void;
  returnReason: string;
  setReturnReason: (val: string) => void;
  customReason: string;
  setCustomReason: (val: string) => void;
  destination: string;
  setDestination: (val: string) => void;
  recipientContact: string;
  setRecipientContact: (val: string) => void;
  returnNote: string;
  setReturnNote: (val: string) => void;
  targetSku: string;
}

export function ReturnFormFields({
  recallScope,
  selectedColor,
  selectedSize,
  effectiveReturnAvailableStock,
  returnQty,
  setReturnQty,
  returnReason,
  setReturnReason,
  customReason,
  setCustomReason,
  destination,
  setDestination,
  recipientContact,
  setRecipientContact,
  returnNote,
  setReturnNote,
  targetSku,
}: ReturnFormFieldsProps) {
  if (effectiveReturnAvailableStock <= 0) {
    return (
      <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs space-y-1">
        <div className="flex items-center gap-2 font-bold">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            {recallScope === 'ALL_VARIANTS'
              ? 'No Warehouse Stock Available for this Product'
              : 'No Warehouse Stock Available for this Variant'}
          </span>
        </div>
        <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
          {recallScope === 'ALL_VARIANTS' ? (
            <>এই প্রোডাক্টে বর্তমানে ওয়্যারহাউসে কোনো স্টক নেই (মোট স্টক ০)।</>
          ) : (
            <>
              নির্বাচিত ভ্যারিয়েন্টে (<strong className="text-navy-900 dark:text-white">{selectedColor} · {selectedSize}</strong>) বর্তমানে ওয়্যারহাউসে কোনো পণ্য নেই (স্টক ০)। পণ্য ফেরত নেওয়ার পূর্বে ওয়্যারহাউসে পণ্য মজুদ থাকতে হবে।
            </>
          )}
        </p>
      </div>
    );
  }

  return (
    <>
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Units to Withdraw / Return <span className="text-rose-500">*</span>
          </label>
          <span className="text-[11px] text-slate-500">
            {recallScope === 'ALL_VARIANTS'
              ? 'Total Product Stock: '
              : 'Available for Variant: '}
            <strong className="font-mono text-orange-600 dark:text-orange-400">
              {effectiveReturnAvailableStock}
            </strong>
          </span>
        </div>
        <div className="relative">
          <input
            type="number"
            min="1"
            max={Math.max(1, effectiveReturnAvailableStock)}
            required
            value={returnQty}
            onChange={(e) =>
              setReturnQty(
                Math.min(
                  effectiveReturnAvailableStock,
                  Math.max(1, Number(e.target.value) || 1)
                )
              )
            }
            className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-sm font-bold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
            placeholder="1"
          />
          <span className="absolute right-3 top-2 text-xs text-slate-500">units</span>
        </div>
        <div className="flex gap-2 mt-2">
          {[1, 5, 10]
            .filter((n) => n <= effectiveReturnAvailableStock)
            .map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReturnQty(preset)}
                className="px-2.5 py-1 text-xs rounded bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-navy-700 hover:text-navy-900 dark:hover:text-white transition-colors cursor-pointer font-mono"
              >
                {preset} unit{preset > 1 ? 's' : ''}
              </button>
            ))}
          {effectiveReturnAvailableStock > 0 && (
            <button
              type="button"
              onClick={() => setReturnQty(effectiveReturnAvailableStock)}
              className="px-2.5 py-1 text-xs rounded bg-orange-500/10 text-orange-600 dark:text-orange-400 hover:bg-orange-500/20 font-semibold transition-colors cursor-pointer font-mono"
            >
              All ({effectiveReturnAvailableStock})
            </button>
          )}
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
          Reason for Return / Recall <span className="text-rose-500">*</span>
        </label>
        <select
          value={returnReason}
          onChange={(e) => setReturnReason(e.target.value)}
          className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
        >
          {RETURN_REASONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        {returnReason.startsWith('Other') && (
          <input
            type="text"
            value={customReason}
            onChange={(e) => setCustomReason(e.target.value)}
            placeholder="Please specify the reason..."
            className="w-full mt-2 px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-navy-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-orange-500"
          />
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Return Destination Outlet / Address <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            required
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="e.g. Dhanmondi Branch, Road 27, Dhaka"
            className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-navy-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-orange-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Outlet Contact Person &amp; Phone
          </label>
          <input
            type="text"
            value={recipientContact}
            onChange={(e) => setRecipientContact(e.target.value)}
            placeholder="e.g. 01711-000000 (Store Manager)"
            className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-navy-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-orange-500"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
          Additional Notes (Optional)
        </label>
        <input
          type="text"
          value={returnNote}
          onChange={(e) => setReturnNote(e.target.value)}
          placeholder="e.g. Please pick up and pack before weekend rush"
          className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-navy-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-orange-500"
        />
      </div>

      <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/20 text-xs text-orange-800 dark:text-orange-300 flex items-start gap-2.5">
        <AlertCircle className="h-4 w-4 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong className="block font-semibold mb-0.5">
            Warehouse Recall &amp; Gate Pass Approval Policy:
          </strong>
          This request to recall{' '}
          <span className="font-bold text-orange-600 dark:text-orange-300">
            {returnQty} units
          </span>{' '}
          of SKU <strong className="font-mono">{targetSku}</strong> will be sent to the Warehouse Admin queue for approval. Live stock is deducted and an official <strong>Delivery Gate Pass</strong> is issued automatically once Admin approves.
        </div>
      </div>
    </>
  );
}
