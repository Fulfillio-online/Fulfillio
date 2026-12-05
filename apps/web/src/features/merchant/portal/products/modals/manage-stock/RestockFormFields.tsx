'use client';

import React from 'react';
import { AlertCircle } from 'lucide-react';
import { COURIER_OPTIONS } from './types';

interface RestockFormFieldsProps {
  restockQty: number;
  setRestockQty: (val: number) => void;
  carrier: string;
  setCarrier: (val: string) => void;
  trackingRef: string;
  setTrackingRef: (val: string) => void;
  restockNote: string;
  setRestockNote: (val: string) => void;
  targetSku: string;
}

export function RestockFormFields({
  restockQty,
  setRestockQty,
  carrier,
  setCarrier,
  trackingRef,
  setTrackingRef,
  restockNote,
  setRestockNote,
  targetSku,
}: RestockFormFieldsProps) {
  return (
    <>
      <div>
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
          Inbound Restock Quantity to Add <span className="text-rose-500">*</span>
        </label>
        <div className="relative">
          <input
            type="number"
            min="1"
            required
            value={restockQty}
            onChange={(e) => setRestockQty(Math.max(1, Number(e.target.value) || 1))}
            className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-sm font-bold text-navy-900 dark:text-white focus:outline-none focus:border-emerald-500"
            placeholder="50"
          />
          <span className="absolute right-3 top-2 text-xs text-slate-500">units</span>
        </div>
        <div className="flex gap-2 mt-2">
          {[25, 50, 100, 250].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setRestockQty(preset)}
              className="px-2.5 py-1 text-xs rounded bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-navy-700 hover:text-navy-900 dark:hover:text-white transition-colors cursor-pointer font-mono"
            >
              +{preset}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Carrier / Logistics Partner
          </label>
          <select
            value={carrier}
            onChange={(e) => setCarrier(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-navy-900 dark:text-white focus:outline-none focus:border-emerald-500"
          >
            {COURIER_OPTIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Consignment / Tracking Ref (Optional)
          </label>
          <input
            type="text"
            value={trackingRef}
            onChange={(e) => setTrackingRef(e.target.value)}
            placeholder="e.g. STDF-8839201"
            className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-navy-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
          Supplier / Batch Reference Notes (Optional)
        </label>
        <input
          type="text"
          value={restockNote}
          onChange={(e) => setRestockNote(e.target.value)}
          placeholder="e.g. Winter batch #402 from Gazipur factory"
          className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-navy-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
        />
      </div>

      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2.5">
        <AlertCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong className="block font-semibold mb-0.5">
            Warehouse Inbound Protocol:
          </strong>
          Physical cargo arriving at warehouse dock will be verified and slotted by the admin for SKU{' '}
          <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
            {targetSku}
          </span>
          . Once approved, live stock will update automatically.
        </div>
      </div>
    </>
  );
}
