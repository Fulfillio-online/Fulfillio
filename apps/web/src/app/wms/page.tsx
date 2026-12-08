'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import {
  PackageCheck,
  Printer,
  Truck,
  ArrowRight,
  Activity,
  Layers,
  Zap,
  UserCheck,
  ClipboardCheck,
  Inbox,
  Clock,
  MapPin,
  ArrowRightLeft,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { useWms, StationSwitchModal } from '@/features/wms';
import type { WarehousePipelineOrder } from '@/features/admin/orders/types';
import { fetchOrdersFromDatabase } from '@/lib/warehouseSync';

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function StaffPortalDashboardPage() {
  const { station, activeWorker, error: wmsError, refreshOrders } = useWms();
  const [pipelineOrders, setPipelineOrders] = useState<WarehousePipelineOrder[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isSwitchModalOpen, setIsSwitchModalOpen] = useState(false);
  const [greeting, setGreeting] = useState('Welcome');

  useEffect(() => {
    setGreeting(getTimeGreeting());
  }, []);

  useEffect(() => {
    let isCancelled = false;
    const load = async () => {
      try {
        const db = await fetchOrdersFromDatabase({ limit: 500, throwOnError: true });
        if (!isCancelled) {
          setPipelineOrders(db);
          setLoadError(null);
        }
      } catch (err: any) {
        if (!isCancelled) {
          setLoadError(err?.message || 'Unable to load warehouse orders from server.');
        }
      }
    };
    const handleFocusOrVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void load();
    };
    void load();
    const pollInterval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void load();
    }, 15_000);
    window.addEventListener('fulfillio-warehouse-sync', load);
    window.addEventListener('storage', load);
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);
    return () => {
      isCancelled = true;
      window.clearInterval(pollInterval);
      window.removeEventListener('fulfillio-warehouse-sync', load);
      window.removeEventListener('storage', load);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [reloadNonce]);

  const staffName = activeWorker?.name || station.operatorName;
  const staffCode = activeWorker?.staffCode || station.operatorId;
  const initials = staffName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const metrics = useMemo(() => {
    const active = pipelineOrders.filter(
      (o) => o.stage === 'PICK' || o.stage === 'WAITING' || o.stage === 'PACK' || o.stage === 'DISPATCH'
    );
    const pick = active.filter((o) => o.stage === 'PICK').length;
    const hold = active.filter((o) => o.stage === 'WAITING').length;
    const pack = active.filter((o) => o.stage === 'PACK').length;
    const dispatch = active.filter((o) => o.stage === 'DISPATCH').length;

    const workerBinSet = new Set(
      (activeWorker?.assignedBins || [])
        .map((b) => String(b || '').trim().toUpperCase())
        .filter(Boolean)
    );
    const myBinsOrders =
      workerBinSet.size > 0
        ? active.filter((o) => {
            const primaryBin = String(o.bin || '').trim().toUpperCase();
            if (primaryBin && workerBinSet.has(primaryBin)) return true;
            return Boolean(
              o.items?.some((it) => {
                const itemBin = String(it.bin || '').trim().toUpperCase();
                return Boolean(itemBin && workerBinSet.has(itemBin));
              })
            );
          }).length
        : 0;
    const handledByMe = activeWorker
      ? pipelineOrders.filter(
          (o) =>
            o.lastHandledByStaffId === activeWorker.id ||
            o.pickedByStaffId === activeWorker.id ||
            o.packedByStaffId === activeWorker.id ||
            o.dispatchedByStaffId === activeWorker.id ||
            o.pickedByStaffName === activeWorker.name ||
            o.packedByStaffName === activeWorker.name ||
            o.dispatchedByStaffName === activeWorker.name
        ).length
      : 0;

    return {
      totalActive: active.length,
      pick,
      hold,
      pack,
      dispatch,
      myBinsOrders,
      handledByMe,
    };
  }, [pipelineOrders, activeWorker]);

  const assignedBins = activeWorker?.assignedBins || [];

  const stageTiles = [
    {
      step: '01',
      title: 'Pick',
      count: metrics.pick,
      sub: metrics.hold > 0 ? `${metrics.hold} on hold` : 'Ready in bins',
      desc: 'Filter by your assigned bins, verify SKU labels, and collect all orders together.',
      href: assignedBins.length > 0 ? '/wms/pick?scope=my_bins' : '/wms/pick',
      icon: PackageCheck,
      iconBg: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/25',
      countColor: 'text-amber-600 dark:text-amber-400',
    },
    {
      step: '02',
      title: 'Pack',
      count: metrics.pack,
      sub: '4x6" thermal memo',
      desc: 'Filter by bin, seal parcels & print branded reseller 4x6" thermal slips.',
      href: '/wms/pack',
      icon: Printer,
      iconBg: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/25',
      countColor: 'text-indigo-600 dark:text-indigo-400',
    },
    {
      step: '03',
      title: 'Handover',
      count: metrics.dispatch,
      sub: 'Book & handover',
      desc: 'Book Steadfast, Pathao, or RedX consignments, print manifest & hand over to rider.',
      href: '/wms/handover',
      icon: Truck,
      iconBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
      countColor: 'text-emerald-600 dark:text-emerald-400',
    },
  ];

  const activeError = loadError || wmsError;

  return (
    <div className="space-y-4 sm:space-y-6">
      {activeError && (
        <div className="p-3.5 sm:p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/80 border border-rose-300 dark:border-rose-500/40 text-rose-950 dark:text-rose-100 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0" />
            <span className="leading-snug truncate sm:whitespace-normal">
              Failed to load live warehouse orders: {activeError}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setReloadNonce((n) => n + 1);
              void refreshOrders();
            }}
            className="inline-flex items-center gap-1.5 text-rose-800 dark:text-rose-200 hover:text-rose-950 dark:hover:text-white text-xs font-bold px-3 py-1.5 rounded-lg bg-rose-100 dark:bg-rose-900/60 hover:bg-rose-200 dark:hover:bg-rose-800 transition-colors cursor-pointer shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}
      {/* 1. Flagship Staff Identity & Active Shift Hero Card */}
      <section className="relative overflow-hidden rounded-3xl bg-navy-900 dark:bg-navy-900 text-white p-5 sm:p-6 shadow-xl border border-white/10">
        {/* Subtle dot grid & warm orange edge accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20 [background-image:radial-gradient(#ffffff_1px,transparent_1px)] [background-size:20px_20px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-orange-500/25 blur-3xl"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0">
            <div className="relative shrink-0">
              <div className="h-12 w-12 sm:h-14 sm:w-14 rounded-2xl bg-gradient-to-br from-orange-500 to-orange-600 flex items-center justify-center font-black text-lg sm:text-xl text-white shadow-lg shadow-orange-600/30">
                {initials}
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-emerald-400 border-2 border-navy-900" />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-semibold text-slate-300">
                  {greeting},
                </span>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-300 border border-orange-400/30">
                  {staffCode}
                </span>
              </div>

              <h1 className="text-lg sm:text-2xl font-black tracking-tight text-white truncate">
                {staffName}
              </h1>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] sm:text-xs text-slate-300 pt-0.5">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                  <span className="truncate max-w-[200px] sm:max-w-none">{station.stationName}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{station.shift}</span>
                </span>
                {assignedBins.length > 0 && (
                  <span className="inline-flex items-center gap-1 flex-wrap">
                    <span className="text-slate-400">My Bins:</span>
                    {assignedBins.map((bin) => (
                      <span
                        key={bin}
                        className="px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-200 border border-orange-400/30 font-mono text-[10px] font-bold"
                      >
                        {bin}
                      </span>
                    ))}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Primary Actions (Full-width stacked on mobile, inline on desktop) */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsSwitchModalOpen(true)}
              className="h-11 px-4 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs flex items-center justify-center gap-2 border border-white/15 transition-all active:scale-[0.98] cursor-pointer"
            >
              <ArrowRightLeft className="h-4 w-4 text-orange-400" />
              <span>Switch Staff / Station</span>
            </button>

            <Link
              href={assignedBins.length > 0 ? '/wms/pick?scope=my_bins' : '/wms/pick'}
              className="h-11 px-5 rounded-2xl bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow-lg shadow-orange-600/30 transition-all active:scale-[0.98]"
            >
              <Zap className="h-4 w-4" />
              <span>Start Picking</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Compact 3-Column Mobile Workload Strip (Always 3 cols even on phones) */}
      <section className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <Link
          href={assignedBins.length > 0 ? '/wms/pick?scope=my_bins' : '/wms/pick'}
          className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/90 dark:border-white/10 hover:border-orange-500/50 transition-all shadow-xs active:scale-[0.98] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <div className="min-w-0">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block truncate">
              My Bins
            </span>
            <div className="text-xl sm:text-2xl font-black text-orange-600 dark:text-orange-400 mt-0.5 tabular-nums">
              {metrics.myBinsOrders}
            </div>
          </div>
          <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
            <MapPin className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
        </Link>

        <Link
          href="/wms/pick"
          className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/90 dark:border-white/10 hover:border-amber-500/50 transition-all shadow-xs active:scale-[0.98] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <div className="min-w-0">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block truncate">
              All Active
            </span>
            <div className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 mt-0.5 tabular-nums">
              {metrics.totalActive}
            </div>
          </div>
          <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Layers className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
        </Link>

        <Link
          href="/wms/pick?scope=handled"
          className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/90 dark:border-white/10 hover:border-emerald-500/50 transition-all shadow-xs active:scale-[0.98] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <div className="min-w-0">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block truncate">
              Handled
            </span>
            <div className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
              {metrics.handledByMe}
            </div>
          </div>
          <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ClipboardCheck className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
        </Link>
      </section>

      {/* 3. Clean 3-Stage Fulfillment Tiles (Pick · Pack · Handover) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Fulfillment Workflow Stages
          </h2>
          <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
            {metrics.totalActive} active orders
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          {stageTiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <Link
                key={tile.title}
                href={tile.href}
                className="group p-4 sm:p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/90 dark:border-white/10 hover:border-orange-500/50 hover:shadow-md transition-all active:scale-[0.98] flex flex-col justify-between shadow-xs"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`h-10 w-10 rounded-xl border flex items-center justify-center transition-transform group-hover:scale-105 ${tile.iconBg}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-[10px] font-extrabold text-slate-400 dark:text-slate-500">
                      STEP {tile.step}
                    </span>
                  </div>

                  <div>
                    <h3 className="font-extrabold text-sm sm:text-base text-navy-900 dark:text-white leading-tight">
                      {tile.title}
                    </h3>
                    <div className="flex items-baseline gap-1.5 mt-1.5">
                      <span className={`font-mono text-2xl sm:text-3xl font-black tabular-nums ${tile.countColor}`}>
                        {tile.count}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {tile.sub}
                      </span>
                    </div>
                    <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
                      {tile.desc}
                    </p>
                  </div>
                </div>

                <div className="pt-3 mt-3 border-t border-slate-100 dark:border-white/5 flex items-center justify-between text-xs font-bold text-navy-800 dark:text-slate-200 group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
                  <span>Open</span>
                  <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 4. Live Floor Progress & Station Hardware Status */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Live Pipeline Stage Distribution */}
        <div className="lg:col-span-2 p-4 sm:p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/90 dark:border-white/10 space-y-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-navy-900 dark:text-slate-100 flex items-center gap-2">
              <Layers className="h-4 w-4 text-orange-600 dark:text-orange-400" />
              <span>Live Floor Distribution</span>
            </h3>
            <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300">
              {metrics.totalActive} Active
            </span>
          </div>

          <div className="space-y-3.5">
            {[
              { label: '1. Ready to Pick', count: metrics.pick, color: 'bg-amber-500' },
              { label: '2. Pack & 4x6" Print', count: metrics.pack, color: 'bg-indigo-500' },
              { label: '3. Courier Dispatch', count: metrics.dispatch, color: 'bg-emerald-500' },
              { label: 'On Hold / Stock Check', count: metrics.hold, color: 'bg-rose-500' },
            ].map((row) => {
              const pct = Math.round((row.count / (metrics.totalActive || 1)) * 100);
              return (
                <div key={row.label}>
                  <div className="flex justify-between text-xs text-slate-700 dark:text-slate-300 mb-1.5 font-semibold">
                    <span>{row.label}</span>
                    <span className="font-mono text-navy-900 dark:text-white font-bold">
                      {row.count} <span className="text-slate-400 font-normal">({pct}%)</span>
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-navy-950 h-2 rounded-full overflow-hidden">
                    <div
                      className={`${row.color} h-full rounded-full transition-all duration-500`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Station Peripherals */}
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/90 dark:border-white/10 space-y-3.5 shadow-xs">
          <h3 className="text-sm font-extrabold text-navy-900 dark:text-slate-100 flex items-center gap-2">
            <Activity className="h-4 w-4 text-orange-600 dark:text-orange-400" />
            <span>Station Readiness</span>
          </h3>

          <div className="space-y-2.5 text-xs">
            {[
              {
                name: 'Thermal Slip Printer',
                detail: '4x6" Reseller Memo',
                status: 'READY',
                tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
              },
              {
                name: 'Barcode Scanner',
                detail: 'USB HID / Bluetooth',
                status: 'CONNECTED',
                tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
              },
              {
                name: 'Courier API Bridge',
                detail: 'Steadfast · Pathao · RedX',
                status: 'ACTIVE',
                tone: 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/25',
              },
            ].map((hw) => (
              <div
                key={hw.name}
                className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/70 border border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-bold text-navy-900 dark:text-slate-100 block truncate">
                      {hw.name}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                      {hw.detail}
                    </span>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold border shrink-0 select-none ${hw.tone}`}
                >
                  {hw.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {isSwitchModalOpen && (
        <StationSwitchModal onClose={() => setIsSwitchModalOpen(false)} />
      )}
    </div>
  );
}
