'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Printer,
  CheckCircle2,
  ArrowRight,
  Eye,
  Box,
  Filter,
  MapPin,
} from 'lucide-react';
import { useWms, BarcodeScannerBar, WmsOrder } from '@/features/wms';

const PACKAGING_OPTIONS = [
  { id: 'POLY_SMALL', name: 'Polybag Small', cost: '৳ 5' },
  { id: 'POLY_LARGE', name: 'Polybag Large', cost: '৳ 8' },
  { id: 'BOX_MEDIUM', name: 'Box Medium', cost: '৳ 22' },
  { id: 'BOX_LARGE', name: 'Box Large', cost: '৳ 35' },
];

export default function WmsPackPage() {
  const { orders, activeWorker, packAndPrintOrder, setActivePrintOrder, playAudio, showToast } = useWms();
  const [selectedPackTypes, setSelectedPackTypes] = useState<Record<string, string>>({});
  const [binFilter, setBinFilter] = useState<string>('ALL');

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

  const packList = orders.filter((o) => o.stage === 'PICKED');

  const availableBins = useMemo(() => {
    const set = new Set<string>(myAssignedBins);
    for (const item of packList) {
      const b = String(item.bin || '').trim().toUpperCase();
      if (b && b !== 'UNASSIGNED') set.add(b);
    }
    return Array.from(set).sort();
  }, [packList, myAssignedBins]);

  const filteredPackList = packList.filter((item) => {
    const itemBin = String(item.bin || '').trim().toUpperCase();
    if (binFilter === 'ALL') return true;
    if (binFilter === 'MY_BINS') {
      return myAssignedBins.length === 0 ? true : myAssignedBins.includes(itemBin);
    }
    return itemBin === binFilter;
  });

  const handleSelectPackaging = (orderId: string, pkgId: string) => {
    setSelectedPackTypes((prev) => ({ ...prev, [orderId]: pkgId }));
  };

  const handleScan = (code: string) => {
    const target = packList.find(
      (o) =>
        o.id.toUpperCase() === code.toUpperCase() ||
        o.sku.toUpperCase() === code.toUpperCase(),
    );

    if (target) {
      const pkg = selectedPackTypes[target.id] || 'POLY_LARGE';
      packAndPrintOrder(target.id, pkg);
    } else {
      playAudio('error');
      showToast(`Scanned code "${code}" not found in Picked orders awaiting pack!`);
    }
  };

  const handlePack = (order: WmsOrder) => {
    const pkg = selectedPackTypes[order.id] || 'POLY_LARGE';
    packAndPrintOrder(order.id, pkg);
  };

  const handlePreviewSlip = (order: WmsOrder) => {
    setActivePrintOrder(order);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Step Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-bold border border-indigo-200 dark:border-indigo-500/30">
              STEP 2 OF 4 · PACK
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono font-semibold">
              {packList.length} awaiting pack
            </span>
          </div>
          <h1 className="text-lg sm:text-xl font-black text-navy-900 dark:text-white tracking-tight mt-1 flex items-center gap-2">
            <Printer className="h-5 w-5 text-orange-600 dark:text-orange-400 shrink-0" />
            <span>Packing Desk &amp; 4x6&quot; Thermal Memo</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Verify picked items, select packaging, and print reseller branded 4x6&quot; thermal slips.
          </p>
        </div>

        {packList.length === 0 && (
          <Link
            href="/wms/book"
            className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95"
          >
            <span>Go to Courier Booking</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {/* Barcode Scanner Bar */}
      <BarcodeScannerBar
        placeholder="Scan picked SKU or Order ID to pack & print 4x6 Memo..."
        onScan={handleScan}
      />

      {/* Bin Filter Bar (Anyone can pack any bin, or filter by assigned/specific bin) */}
      {packList.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 text-xs">
          <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1 shrink-0 font-semibold">
            <Filter className="h-3.5 w-3.5" />
            <span>Filter by Bin:</span>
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
            All Bins ({packList.length})
          </button>
          {availableBins.map((bin) => {
            const count = packList.filter(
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
      )}

      {/* Packing Queue */}
      {filteredPackList.length === 0 ? (
        <div className="p-8 sm:p-12 text-center rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 space-y-3 shadow-xs">
          <div className="h-14 w-14 rounded-2xl bg-indigo-50 dark:bg-indigo-600/15 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center mx-auto">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h2 className="font-extrabold text-base text-navy-900 dark:text-white">
            {packList.length === 0 ? 'All Picked Items Packed!' : 'No Picked Items in This Bin'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {packList.length === 0
              ? 'All orders collected from shelves have been sealed and their thermal slips printed. Proceed to Courier Booking.'
              : 'No orders from the selected bin are currently awaiting pack. Switch to All Bins to pack orders from other bins.'}
          </p>
          <div className="pt-2">
            {packList.length === 0 ? (
              <Link
                href="/wms/book"
                className="inline-flex items-center gap-2 h-11 px-5 rounded-2xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs shadow-md transition-all active:scale-95"
              >
                <span>Go to Step 3: Courier Booking</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setBinFilter('ALL')}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
              >
                <span>Show All Bins ({packList.length})</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredPackList.map((order) => {
            const currentPkg = selectedPackTypes[order.id] || 'POLY_LARGE';

            return (
              <div
                key={order.id}
                className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 space-y-4 shadow-xs hover:border-orange-500/40 transition-all"
              >
                {/* Header: Order ID & Dynamic Memo Code */}
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-white/5 pb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-xs sm:text-sm font-black text-navy-900 dark:text-white bg-slate-100 dark:bg-navy-950 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 shrink-0">
                      {order.id}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      via <span className="text-navy-900 dark:text-white font-bold">{order.courier}</span>
                    </span>
                  </div>

                  <span className="font-mono text-[11px] font-bold px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-600/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 shrink-0">
                    {order.memoCode}
                  </span>
                </div>

                {/* Items & Customer Details */}
                <div className="space-y-2.5">
                  <div>
                    <h3 className="font-extrabold text-sm sm:text-base text-navy-900 dark:text-white leading-snug">
                      {order.itemTitle}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-navy-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10">
                        {order.variant}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        SKU: <span className="text-navy-900 dark:text-white font-bold">{order.sku}</span>
                      </span>
                      <span className="text-[11px] font-extrabold text-orange-600 dark:text-orange-400">
                        ×{order.qty} pcs
                      </span>
                    </div>
                  </div>

                  {/* Customer Delivery Information */}
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/70 border border-slate-200/80 dark:border-white/10 text-xs space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400 shrink-0">Recipient:</span>
                      <span className="font-bold text-navy-900 dark:text-white text-right truncate">{order.customer}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400 shrink-0">Address:</span>
                      <span className="font-medium text-slate-700 dark:text-slate-300 text-right">
                        {order.phone} · {order.address}, {order.city}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1.5 border-t border-slate-200/80 dark:border-white/10 font-semibold">
                      <span className="text-slate-500 dark:text-slate-400">COD Total:</span>
                      <span className="font-mono text-emerald-600 dark:text-emerald-400 font-black">
                        ৳ {order.amount.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Packaging Type Selector */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-navy-900 dark:text-slate-200 flex items-center gap-1.5">
                    <Box className="h-3.5 w-3.5 text-orange-500" />
                    <span>Packaging Material</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {PACKAGING_OPTIONS.map((pkg) => (
                      <button
                        key={pkg.id}
                        type="button"
                        onClick={() => handleSelectPackaging(order.id, pkg.id)}
                        className={`p-2.5 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                          currentPkg === pkg.id
                            ? 'bg-orange-500/10 border-orange-500 text-navy-900 dark:text-white shadow-2xs'
                            : 'bg-slate-50 dark:bg-navy-950 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:border-orange-500/40'
                        }`}
                      >
                        <span className="font-bold block leading-tight text-[11px]">
                          {pkg.name}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">{pkg.cost}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Action Buttons: Preview Slip & Pack + Print */}
                <div className="pt-2.5 flex items-center gap-2 border-t border-slate-100 dark:border-white/5">
                  <button
                    type="button"
                    onClick={() => handlePreviewSlip(order)}
                    className="h-10 px-3.5 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-navy-800 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Preview</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePack(order)}
                    className="flex-1 h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm active:scale-95 transition-all cursor-pointer"
                  >
                    <Printer className="h-4 w-4" />
                    <span>Pack &amp; Print 4x6&quot; Slip</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
