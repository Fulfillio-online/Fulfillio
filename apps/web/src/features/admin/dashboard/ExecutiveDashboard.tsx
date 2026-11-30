'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  RotateCw,
  BarChart3,
  ArrowUpRight,
  AlertCircle,
  PackageCheck,
  Activity,
} from 'lucide-react';
import {
  useAdminFinanceAnalytics,
  useAdminOperationsDashboard,
} from '@/lib/hooks/useBilling';
import { ExecutiveKpiSummary } from './components/ExecutiveKpiSummary';
import { PendingActionCenterCard } from './components/PendingActionCenterCard';
import { CourierPerformanceCard } from './components/CourierPerformanceCard';
import { WarehouseCapacityCard } from './components/WarehouseCapacityCard';
import { ActivityLogAndShortcuts } from './components/ActivityLogAndShortcuts';
import type { OperationsChartMode } from './components/MuiDashboardCharts';

const MuiOperationsChart = dynamic(
  () =>
    import('./components/MuiDashboardCharts').then((m) => m.MuiOperationsChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-[250px] w-full rounded-2xl bg-slate-100/70 dark:bg-navy-800/50 animate-pulse" />
    ),
  },
);

export function ExecutiveDashboard() {
  const [chartMode, setChartMode] = useState<OperationsChartMode>('velocity');

  const {
    data,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useAdminOperationsDashboard();

  const {
    data: trendData,
    isFetching: isTrendFetching,
    refetch: refetchTrend,
  } = useAdminFinanceAnalytics({ preset: 'LAST_7_DAYS' });

  const buckets = useMemo(
    () => trendData?.orderVolume?.buckets || [],
    [trendData],
  );

  const sparklines = useMemo(
    () => ({
      orders: buckets.map((b) => b.totalOrders),
      delivered: buckets.map((b) => b.deliveredOrders),
    }),
    [buckets],
  );

  const totalCodInTransit = useMemo(
    () =>
      (data?.couriers || []).reduce(
        (sum, c) => sum + (Number(c.codInTransitAmount) || 0),
        0,
      ),
    [data],
  );

  const handleRefreshAll = () => {
    refetch();
    refetchTrend();
  };

  return (
    <div className="space-y-6">
      {/* Clean Top Bar (Quantro style, matching Finance Dashboard) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-extrabold tracking-tight text-navy-900 dark:text-white">
              Operations Dashboard
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>Live WMS</span>
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Monitor order fulfillment, approval queues, courier COD, and warehouse floor capacity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/wms/packing"
            target="_blank"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-navy-900 dark:bg-orange-600 hover:bg-navy-800 dark:hover:bg-orange-500 text-xs font-bold text-white shadow-sm transition-all active:scale-95"
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span>Packing Station</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>

          <Link
            href="/admin/finance"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/15 text-xs font-bold text-navy-900 dark:text-slate-100 transition-colors"
          >
            <BarChart3 className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
            <span>Finance &amp; P&amp;L</span>
          </Link>

          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={isFetching || isTrendFetching}
            title="Refresh live operations"
            className="p-2 rounded-full bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/15 text-slate-500 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
          >
            <RotateCw
              className={`w-4 h-4 ${
                isFetching || isTrendFetching ? 'animate-spin text-orange-500' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* Main Content */}
      {isError ? (
        <div className="p-5 rounded-3xl bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-rose-700 dark:text-rose-300">
                Could not load live warehouse operations
              </h3>
              <p className="text-xs text-rose-600/80 dark:text-rose-400/80">
                {(error as any)?.message || 'Check that the API server is running.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRefreshAll}
            className="px-4 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer self-start sm:self-auto"
          >
            Retry
          </button>
        </div>
      ) : isLoading || !data ? (
        <div className="space-y-5 animate-pulse">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-32 rounded-3xl bg-slate-200/70 dark:bg-navy-900/60"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-8 h-96 rounded-3xl bg-slate-200/70 dark:bg-navy-900/60" />
            <div className="xl:col-span-4 h-96 rounded-3xl bg-slate-200/70 dark:bg-navy-900/60" />
          </div>
        </div>
      ) : (
        <>
          {/* Row 1: 4 Signature Quantro + Finexy Hero KPI Cards */}
          <ExecutiveKpiSummary
            pipeline={data.pipeline}
            totalCodInTransit={totalCodInTransit}
            orderSparkline={sparklines.orders}
            deliveredSparkline={sparklines.delivered}
          />

          {/* Row 2: Main Bento Grid (8 cols Operations Velocity Chart + 4 cols Action Center) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <div className="xl:col-span-8">
              <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between h-full space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center">
                      <Activity className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-extrabold text-navy-900 dark:text-white">
                        Fulfillment Overview
                      </h2>
                      <p className="text-[11px] text-slate-400">
                        {chartMode === 'velocity'
                          ? 'Last 7 days order & delivery velocity'
                          : chartMode === 'pipeline'
                            ? 'Live order distribution across stages'
                            : 'Parcel breakdown by courier partner'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center p-1 rounded-full bg-slate-100 dark:bg-navy-950 border border-slate-200/80 dark:border-white/10 text-[11px] font-bold">
                    {(
                      [
                        { id: 'velocity', label: '7D Velocity' },
                        { id: 'pipeline', label: 'Pipeline' },
                        { id: 'couriers', label: 'Couriers' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setChartMode(tab.id)}
                        className={`px-3.5 py-1 rounded-full transition-all cursor-pointer ${
                          chartMode === tab.id
                            ? 'bg-navy-900 dark:bg-orange-600 text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* MUI X Interactive Chart */}
                <MuiOperationsChart
                  mode={chartMode}
                  buckets={buckets}
                  pipeline={data.pipeline}
                  couriers={data.couriers}
                />

                {/* Clean 5-Stage Order Funnel Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-3 border-t border-slate-100 dark:border-white/10 text-center">
                  <div className="px-2 py-2 rounded-2xl bg-slate-50/80 dark:bg-navy-950/60">
                    <span className="text-[10px] font-semibold text-slate-400 block">
                      New Pending
                    </span>
                    <strong className="text-xs font-mono font-extrabold text-navy-900 dark:text-white">
                      {data.pipeline.pendingCount}
                    </strong>
                  </div>
                  <div className="px-2 py-2 rounded-2xl bg-amber-500/5">
                    <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 block">
                      Picking
                    </span>
                    <strong className="text-xs font-mono font-extrabold text-amber-600 dark:text-amber-400">
                      {data.pipeline.pickingAndAllocatedCount}
                    </strong>
                  </div>
                  <div className="px-2 py-2 rounded-2xl bg-orange-500/5">
                    <span className="text-[10px] font-semibold text-orange-600 dark:text-orange-400 block">
                      Packed Ready
                    </span>
                    <strong className="text-xs font-mono font-extrabold text-orange-600 dark:text-orange-400">
                      {data.pipeline.packedAndReadyCount}
                    </strong>
                  </div>
                  <div className="px-2 py-2 rounded-2xl bg-sky-500/5">
                    <span className="text-[10px] font-semibold text-sky-600 dark:text-sky-400 block">
                      In Transit
                    </span>
                    <strong className="text-xs font-mono font-extrabold text-sky-600 dark:text-sky-400">
                      {data.pipeline.dispatchedInTransitCount}
                    </strong>
                  </div>
                  <div className="px-2 py-2 rounded-2xl bg-emerald-500/5 col-span-2 sm:col-span-1">
                    <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 block">
                      Delivered
                    </span>
                    <strong className="text-xs font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                      {data.pipeline.totalDeliveredAllTime}{' '}
                      <span className="text-[10px] font-normal">
                        ({data.pipeline.deliverySuccessRate}%)
                      </span>
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            <div className="xl:col-span-4">
              <PendingActionCenterCard actionCenter={data.actionCenter} />
            </div>
          </div>

          {/* Row 3: 7 + 5 Bento Grid (Courier Network + Warehouse Floor Stock) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <div className="xl:col-span-7">
              <CourierPerformanceCard couriers={data.couriers} />
            </div>
            <div className="xl:col-span-5">
              <WarehouseCapacityCard warehouseCapacity={data.warehouseCapacity} />
            </div>
          </div>

          {/* Row 4: 8 + 4 Bento Grid (Live Operational Feed + Quick Launchpad) */}
          <ActivityLogAndShortcuts recentActivity={data.recentActivity} />
        </>
      )}
    </div>
  );
}
