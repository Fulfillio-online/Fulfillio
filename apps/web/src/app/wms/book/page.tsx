'use client';

import React from 'react';
import Link from 'next/link';
import {
  BookmarkCheck,
  CheckCircle2,
  ArrowRight,
  Zap,
} from 'lucide-react';
import { useWms, BarcodeScannerBar } from '@/features/wms';

export default function WmsBookPage() {
  const { orders, bookCourier, bookAllByCourier, playAudio, showToast } = useWms();

  const packedOrders = orders.filter((o) => o.stage === 'PACKED');
  const steadfastOrders = packedOrders.filter((o) => o.courier === 'Steadfast');
  const pathaoOrders = packedOrders.filter((o) => o.courier === 'Pathao');
  const redxOrders = packedOrders.filter((o) => o.courier === 'RedX');

  const handleScan = (code: string) => {
    const target = packedOrders.find(
      (o) =>
        o.id.toUpperCase() === code.toUpperCase() ||
        o.sku.toUpperCase() === code.toUpperCase(),
    );

    if (target) {
      bookCourier(target.id);
    } else {
      playAudio('error');
      showToast(`Scanned code "${code}" not found in packed queue awaiting booking!`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Step Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full bg-orange-500/15 text-orange-700 dark:text-orange-300 font-mono text-[10px] font-bold border border-orange-500/30">
              STEP 3 OF 4 · COURIER BOOK
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono font-semibold">
              {packedOrders.length} awaiting booking
            </span>
          </div>
          <h1 className="text-lg sm:text-xl font-black text-navy-900 dark:text-white tracking-tight mt-1 flex items-center gap-2">
            <BookmarkCheck className="h-5 w-5 text-orange-600 dark:text-orange-400 shrink-0" />
            <span>Courier API Consignment Booking</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Book packed parcels with Steadfast, Pathao, or RedX to generate live tracking IDs.
          </p>
        </div>

        {packedOrders.length === 0 && (
          <Link
            href="/wms/handover"
            className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95"
          >
            <span>Go to Courier Handover</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {/* Barcode Scanner Bar */}
      <BarcodeScannerBar
        placeholder="Scan Order ID to book courier consignment..."
        onScan={handleScan}
      />

      {/* Courier Fast Batch Booking Panels */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {[
          {
            code: 'SF',
            name: 'Steadfast Courier',
            sub: 'Direct API Integration',
            courier: 'Steadfast' as const,
            count: steadfastOrders.length,
            badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
            btn: 'bg-emerald-600 hover:bg-emerald-500',
          },
          {
            code: 'PT',
            name: 'Pathao Logistics',
            sub: 'Express Delivery Dhaka',
            courier: 'Pathao' as const,
            count: pathaoOrders.length,
            badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30',
            btn: 'bg-rose-600 hover:bg-rose-500',
          },
          {
            code: 'RX',
            name: 'RedX Logistics',
            sub: 'Nationwide 64 Districts',
            courier: 'RedX' as const,
            count: redxOrders.length,
            badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
            btn: 'bg-orange-600 hover:bg-orange-500',
          },
        ].map((c) => (
          <div
            key={c.code}
            className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 space-y-3 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`h-9 w-9 rounded-xl border flex items-center justify-center font-black text-xs shrink-0 ${c.badge}`}>
                  {c.code}
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-sm text-navy-900 dark:text-white truncate">{c.name}</h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">{c.sub}</span>
                </div>
              </div>
              <span className={`font-mono text-[11px] font-extrabold px-2 py-0.5 rounded-lg border shrink-0 ${c.badge}`}>
                {c.count} Ready
              </span>
            </div>

            <button
              type="button"
              onClick={() => bookAllByCourier(c.courier)}
              disabled={c.count === 0}
              className={`w-full h-10 rounded-xl text-white text-xs font-bold transition-all shadow-xs active:scale-95 flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed ${c.btn}`}
            >
              <Zap className="h-3.5 w-3.5" />
              <span>Book All {c.courier} ({c.count})</span>
            </button>
          </div>
        ))}
      </div>

      {/* Individual Order Booking List */}
      {packedOrders.length === 0 ? (
        <div className="p-8 sm:p-12 text-center rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 space-y-3 shadow-xs">
          <div className="h-14 w-14 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 flex items-center justify-center mx-auto">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h2 className="font-extrabold text-base text-navy-900 dark:text-white">
            All Packed Parcels Booked!
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            All packed shipments have received official courier tracking IDs and are ready for rider handover.
          </p>
          <div className="pt-2">
            <Link
              href="/wms/handover"
              className="inline-flex items-center gap-2 h-11 px-5 rounded-2xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs shadow-md transition-all active:scale-95"
            >
              <span>Go to Step 4: Courier Handover</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <h3 className="text-xs font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            Packed Parcels Waiting for Booking ({packedOrders.length})
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {packedOrders.map((order) => (
              <div
                key={order.id}
                className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 space-y-3 hover:border-orange-500/40 transition-all shadow-xs"
              >
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/5 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-black text-navy-900 dark:text-white bg-slate-100 dark:bg-navy-950 px-2.5 py-0.5 rounded-lg border border-slate-200 dark:border-white/10">
                      {order.id}
                    </span>
                    <span className="text-xs font-bold text-orange-600 dark:text-orange-400">
                      {order.courier}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                    Packed {order.packedAt || 'Station #01'}
                  </span>
                </div>

                <div>
                  <h4 className="font-bold text-sm text-navy-900 dark:text-white">{order.itemTitle}</h4>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    To: <span className="text-navy-900 dark:text-slate-200 font-semibold">{order.customer}</span> ({order.city})
                  </div>
                  <div className="mt-1 text-xs font-mono text-emerald-600 dark:text-emerald-400 font-black">
                    COD: ৳ {order.amount.toLocaleString()}
                  </div>
                </div>

                <div className="pt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-white/5">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Pkg: <span className="font-mono font-semibold text-navy-800 dark:text-slate-200">{order.packagingType}</span>
                  </span>

                  <button
                    type="button"
                    onClick={() => bookCourier(order.id)}
                    className="h-9 px-3.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs active:scale-95 transition-all cursor-pointer shrink-0"
                  >
                    <BookmarkCheck className="h-3.5 w-3.5" />
                    <span>Book {order.courier}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
