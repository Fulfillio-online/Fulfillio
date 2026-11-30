'use client';

import React from 'react';
import {
  PackageCheck,
  Truck,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { AdminOperationsDashboardDto } from '@fulfillio/contracts';
import { MiniSparkline } from '@/features/admin/finance/components/MuiFinanceCharts';

interface ExecutiveKpiSummaryProps {
  pipeline: AdminOperationsDashboardDto['pipeline'];
  totalCodInTransit: number;
  orderSparkline?: number[];
  deliveredSparkline?: number[];
}

function formatTaka(val: number): string {
  return `৳${Math.round(val || 0).toLocaleString('en-US')}`;
}

export function ExecutiveKpiSummary({
  pipeline,
  totalCodInTransit,
  orderSparkline = [],
  deliveredSparkline = [],
}: ExecutiveKpiSummaryProps) {
  const activeFloorQueue =
    pipeline.pendingAndProcessingCount + pipeline.packedAndReadyCount;
  const exceptionsCount = pipeline.returnedCount + pipeline.onHoldCount;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {/* Card 1: Signature Vibrant Orange Hero Card (Active Warehouse Queue) */}
      <div className="p-5 rounded-3xl bg-gradient-to-br from-orange-500 via-orange-600 to-amber-600 text-white shadow-lg shadow-orange-500/20 flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <div className="w-9 h-9 rounded-2xl bg-white/15 flex items-center justify-center">
            <PackageCheck className="w-4 h-4 text-white" />
          </div>
          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/15">
            Active Floor Queue
          </span>
        </div>

        <div className="flex items-end justify-between gap-2 mt-4">
          <div>
            <div className="text-2xl sm:text-[28px] font-black tracking-tight font-mono leading-none">
              {activeFloorQueue.toLocaleString()}
            </div>
            <div className="text-[11px] text-white/85 mt-1.5 font-medium">
              {pipeline.pendingCount} new · {pipeline.pickingAndAllocatedCount} picking ·{' '}
              {pipeline.packedAndReadyCount} packed
            </div>
          </div>
          <MiniSparkline values={orderSparkline} color="#ffffff" id="ops-hero-queue" />
        </div>
      </div>

      {/* Card 2: Dispatched (In Transit) */}
      <div className="p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <div className="w-9 h-9 rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <Truck className="w-4 h-4" />
          </div>
          <span className="text-[11px] font-semibold text-slate-400">In Transit</span>
        </div>

        <div className="mt-4">
          <div className="text-2xl sm:text-[28px] font-black tracking-tight text-navy-900 dark:text-white font-mono leading-none">
            {pipeline.dispatchedInTransitCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-sky-600 dark:text-sky-400 font-semibold mt-1.5 flex items-center gap-1.5 flex-wrap">
            <span>{formatTaka(totalCodInTransit)} COD out with riders</span>
          </div>
        </div>
      </div>

      {/* Card 3: Delivered Today */}
      <div className="p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <div className="w-9 h-9 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <span className="text-[11px] font-semibold text-slate-400">Delivered Today</span>
        </div>

        <div className="flex items-end justify-between gap-2 mt-4">
          <div>
            <div className="text-2xl sm:text-[28px] font-black tracking-tight text-navy-900 dark:text-white font-mono leading-none">
              {pipeline.deliveredTodayCount.toLocaleString()}
            </div>
            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-1.5">
              {pipeline.deliverySuccessRate}% success · {pipeline.totalDeliveredAllTime.toLocaleString()} total
            </div>
          </div>
          <MiniSparkline values={deliveredSparkline} color="#10b981" id="ops-hero-delivered" />
        </div>
      </div>

      {/* Card 4: Returns & Exceptions */}
      <div className="p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <div className="w-9 h-9 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <span className="text-[11px] font-semibold text-slate-400">RTO &amp; On Hold</span>
        </div>

        <div className="mt-4">
          <div
            className={`text-2xl sm:text-[28px] font-black tracking-tight font-mono leading-none ${
              exceptionsCount > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-navy-900 dark:text-white'
            }`}
          >
            {exceptionsCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-1.5 font-mono flex items-center gap-1.5 flex-wrap">
            <span className="text-rose-600 dark:text-rose-400 font-semibold">
              {pipeline.returnedCount} RTO
            </span>
            <span>·</span>
            <span>{pipeline.onHoldCount} hold</span>
            <span>·</span>
            <span>{pipeline.cancelledCount} cancel</span>
          </div>
        </div>
      </div>
    </div>
  );
}
