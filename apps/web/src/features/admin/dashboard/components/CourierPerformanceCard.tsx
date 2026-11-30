'use client';

import React from 'react';
import Link from 'next/link';
import { Truck, ArrowUpRight } from 'lucide-react';
import { AdminOperationsCourierDto } from '@fulfillio/contracts';

interface CourierPerformanceCardProps {
  couriers: AdminOperationsCourierDto[];
}

export function CourierPerformanceCard({ couriers }: CourierPerformanceCardProps) {
  const formatCurrency = (val: number) => {
    if (val >= 1_000_000) return `৳${(val / 1_000_000).toFixed(2)}M`;
    if (val >= 1_000) return `৳${(val / 1_000).toFixed(1)}k`;
    return `৳${Math.round(val || 0).toLocaleString('en-US')}`;
  };

  const getBadgeCode = (provider: string) => {
    if (provider === 'STEADFAST') return 'SF';
    if (provider === 'PATHAO') return 'PT';
    if (provider === 'REDX') return 'RX';
    return provider.slice(0, 2).toUpperCase();
  };

  return (
    <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between h-full space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Truck className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-navy-900 dark:text-white">
              Courier Network &amp; In-Transit COD
            </h2>
            <p className="text-[11px] text-slate-400">
              Delivery ratios and live rider COD by partner
            </p>
          </div>
        </div>

        <Link
          href="/admin/couriers"
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-navy-800 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 text-[11px] font-bold text-slate-600 dark:text-slate-300 transition-colors shrink-0"
        >
          <span>API Hub</span>
          <ArrowUpRight className="w-3 h-3" />
        </Link>
      </div>

      {couriers.length === 0 ? (
        <div className="p-8 rounded-2xl bg-slate-50/80 dark:bg-navy-950/60 border border-dashed border-slate-200 dark:border-white/10 text-center text-xs text-slate-400">
          No courier shipments dispatched yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
          {couriers.map((courier) => (
            <div
              key={courier.provider}
              className="p-4 rounded-2xl bg-slate-50/80 dark:bg-navy-950/60 border border-slate-200/60 dark:border-white/10 flex flex-col justify-between space-y-3.5 hover:border-orange-500/30 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="h-8 w-8 rounded-xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 flex items-center justify-center font-black text-[11px] text-navy-900 dark:text-white shrink-0">
                    {getBadgeCode(courier.provider)}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-xs text-navy-900 dark:text-white truncate">
                      {courier.label}
                    </h3>
                    <span className="text-[10px] text-slate-400 block">
                      {courier.sharePercentage}% share · {courier.totalParcels} total
                    </span>
                  </div>
                </div>

                <span
                  className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border select-none shrink-0 ${
                    courier.status === 'optimal'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                      : courier.status === 'healthy'
                        ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30'
                        : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                  }`}
                >
                  {courier.status}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">
                    Success Rate
                  </span>
                  <span className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                    {courier.deliverySuccessRate}%
                  </span>
                </div>
                <div className="w-full bg-slate-200/80 dark:bg-navy-900 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-orange-500 to-emerald-500 h-full rounded-full transition-all duration-500"
                    style={{ width: `${courier.deliverySuccessRate}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                  <span>{courier.deliveredCount} deliv</span>
                  <span className="text-rose-500 font-semibold">
                    {courier.returnRate}% RTO ({courier.returnedCount})
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-slate-200/60 dark:border-white/10">
                <div>
                  <span className="text-[10px] text-slate-400 block">In Transit</span>
                  <strong className="text-xs font-mono font-extrabold text-navy-900 dark:text-white">
                    {courier.inTransitCount.toLocaleString()}
                  </strong>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 block">COD Out</span>
                  <strong className="text-xs font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(courier.codInTransitAmount)}
                  </strong>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
