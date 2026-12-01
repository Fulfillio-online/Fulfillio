'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import {
  PackageCheck,
  CheckCircle2,
  Check,
  Filter,
  ArrowRight,
  MapPin,
} from 'lucide-react';
import { useWms, BarcodeScannerBar } from '@/features/wms';

export default function WmsPickPage() {
  const { orders, activeWorker, markPicked, markBatchPicked, playAudio, showToast } = useWms();
  const myAssignedBins = useMemo(
    () =>
      Array.from(
        new Set(
          (activeWorker?.assignedBins || [])
            .map((b) => String(b || '').trim().toUpperCase())
            .filter(Boolean)
        )
      ).sort(),
    [activeWorker]
  );

  const [binFilter, setBinFilter] = useState<string>('ALL');
  const [hasInitializedBinFilter, setHasInitializedBinFilter] = useState(false);

  useEffect(() => {
    if (!hasInitializedBinFilter && myAssignedBins.length > 0) {
      setBinFilter('MY_BINS');
      setHasInitializedBinFilter(true);
    }
  }, [myAssignedBins, hasInitializedBinFilter]);

  const pickList = orders.filter((o) => o.stage === 'READY_TO_PICK');

  const availableBins = useMemo(() => {
    const set = new Set<string>(myAssignedBins);
    for (const item of pickList) {
      const b = String(item.bin || '').trim().toUpperCase();
      if (b && b !== 'UNASSIGNED') set.add(b);
    }
    return Array.from(set).sort();
  }, [pickList, myAssignedBins]);

  const filteredList = pickList.filter((item) => {
    const itemBin = String(item.bin || '').trim().toUpperCase();
    if (binFilter === 'ALL') return true;
    if (binFilter === 'MY_BINS') {
      return myAssignedBins.length === 0 ? true : myAssignedBins.includes(itemBin);
    }
    return itemBin === binFilter;
  });

  const handleScan = (code: string) => {
    const target = pickList.find(
      (o) =>
        o.id.toUpperCase() === code.toUpperCase() ||
        o.sku.toUpperCase() === code.toUpperCase(),
    );

    if (target) {
      markPicked(target.id);
    } else {
      playAudio('error');
      showToast(`Scanned code "${code}" not found in current pick queue!`);
    }
  };

  const handlePickAllVisible = () => {
    if (filteredList.length === 0) return;
    markBatchPicked(filteredList.map((o) => o.id));
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Step Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-bold border border-amber-500/30">
              STEP 1 OF 4 · PICK
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono font-semibold">
              {pickList.length} waiting
            </span>
          </div>
          <h1 className="text-lg sm:text-xl font-black text-navy-900 dark:text-white tracking-tight mt-1 flex items-center gap-2">
            <PackageCheck className="h-5 w-5 text-orange-600 dark:text-orange-400 shrink-0" />
            <span>Bin-Guided Order Picking</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Walk to shelf bins, verify SKU labels, and collect items for packing.
          </p>
        </div>

        {pickList.length > 0 && (
          <button
            type="button"
            onClick={handlePickAllVisible}
            className="h-10 px-4 rounded-xl bg-navy-900 dark:bg-orange-600 hover:bg-orange-600 dark:hover:bg-orange-500 text-white text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm active:scale-95 cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>Mark All Picked ({filteredList.length})</span>
          </button>
        )}
      </div>

      {/* Barcode Scanner Bar */}
      <BarcodeScannerBar
        placeholder="Scan SKU barcode or Order ID..."
        onScan={handleScan}
      />

      {/* Bin Filters (My Assigned Bins + Individual Shelf Bins) */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 text-xs">
        <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1 shrink-0 font-semibold">
          <Filter className="h-3.5 w-3.5" />
          <span>Bin:</span>
        </span>
        {myAssignedBins.length > 0 && (
          <button
            type="button"
            onClick={() => setBinFilter('MY_BINS')}
            className={`px-3.5 py-1.5 rounded-xl font-bold transition-all shrink-0 cursor-pointer border flex items-center gap-1.5 ${
              binFilter === 'MY_BINS'
                ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                : 'bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/30 hover:border-orange-500'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>My Assigned Bins ({myAssignedBins.join(', ')})</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setBinFilter('ALL')}
          className={`px-3.5 py-1.5 rounded-xl font-mono font-bold transition-all shrink-0 cursor-pointer border ${
            binFilter === 'ALL'
              ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
              : 'bg-white dark:bg-navy-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-orange-500/40'
          }`}
        >
          All Bins ({pickList.length})
        </button>
        {availableBins.map((bin) => {
          const count = pickList.filter(
            (i) => String(i.bin || '').trim().toUpperCase() === bin
          ).length;
          return (
            <button
              key={bin}
              type="button"
              onClick={() => setBinFilter(bin)}
              className={`px-3.5 py-1.5 rounded-xl font-mono font-bold transition-all shrink-0 cursor-pointer border ${
                binFilter === bin
                  ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                  : 'bg-white dark:bg-navy-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-orange-500/40'
              }`}
            >
              {bin} ({count})
            </button>
          );
        })}
      </div>

      {/* Pick List Display */}
      {filteredList.length === 0 ? (
        <div className="p-8 sm:p-12 text-center rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 space-y-3 shadow-xs">
          <div className="h-14 w-14 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 flex items-center justify-center mx-auto">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h2 className="font-extrabold text-base text-navy-900 dark:text-white">
            All Scheduled Items Picked!
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            No items are waiting in this shelf zone. Proceed to the Packing Desk for 4x6&quot; thermal slip printing.
          </p>
          <div className="pt-2">
            <Link
              href="/wms/pack"
              className="inline-flex items-center gap-2 h-11 px-5 rounded-2xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs shadow-md transition-all active:scale-95"
            >
              <span>Go to Step 2: Pack &amp; Print</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredList.map((item) => (
            <div
              key={item.id}
              className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 space-y-3 hover:border-orange-500/40 transition-all shadow-xs"
            >
              {/* Header: Shelf Bin Location & Order ID */}
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-white/5 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold">
                    BIN
                  </span>
                  <span className="font-mono text-xs sm:text-sm font-black text-amber-700 dark:text-amber-300 bg-amber-500/15 px-2.5 py-0.5 rounded-lg border border-amber-500/30">
                    {item.bin}
                  </span>
                </div>
                <span className="font-mono text-xs text-navy-900 dark:text-white font-bold bg-slate-100 dark:bg-navy-950 px-2.5 py-0.5 rounded-lg border border-slate-200 dark:border-white/10">
                  {item.id}
                </span>
              </div>

              {/* Product Info */}
              <div>
                <h3 className="font-extrabold text-sm sm:text-base text-navy-900 dark:text-white leading-snug">
                  {item.itemTitle}
                </h3>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-navy-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10">
                    {item.variant}
                  </span>
                  <span className="text-[11px] font-extrabold text-orange-600 dark:text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded-lg border border-orange-500/20">
                    Qty: {item.qty} pcs
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.reseller}
                  </span>
                </div>

                <div className="mt-2.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-navy-950 px-2.5 py-1.5 rounded-xl border border-slate-200/80 dark:border-white/10 truncate">
                  SKU: <span className="text-navy-900 dark:text-white font-bold">{item.sku}</span>
                </div>
              </div>

              {/* Action Footer */}
              <div className="pt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-white/5">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Memo: <span className="font-mono text-indigo-600 dark:text-indigo-400 font-bold">{item.memoCode}</span>
                </div>

                <button
                  type="button"
                  onClick={() => markPicked(item.id)}
                  className="h-10 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer shrink-0"
                >
                  <Check className="h-4 w-4" />
                  <span>Mark Picked</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
