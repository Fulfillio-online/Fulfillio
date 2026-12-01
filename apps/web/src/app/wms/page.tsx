'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import {
  PackageCheck,
  Printer,
  BookmarkCheck,
  Truck,
  ArrowRight,
  Activity,
  Layers,
  Zap,
  UserCheck,
  ClipboardCheck,
  Inbox,
} from 'lucide-react';
import { useWms } from '@/features/wms';
import { STORAGE_KEY_ORDERS, INITIAL_PIPELINE_ORDERS } from '@/features/admin/orders/mockData';
import type { WarehousePipelineOrder } from '@/features/admin/orders/types';
import { fetchOrdersFromDatabase } from '@/lib/warehouseSync';

export default function WmsDashboardPage() {
  const { station, activeWorker } = useWms();
  const [pipelineOrders, setPipelineOrders] = useState<WarehousePipelineOrder[]>(
    INITIAL_PIPELINE_ORDERS
  );

  useEffect(() => {
    const load = async () => {
      try {
        const stored = localStorage.getItem(STORAGE_KEY_ORDERS);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) setPipelineOrders(parsed);
        }
      } catch {}
      try {
        const db = await fetchOrdersFromDatabase();
        if (db && db.length > 0) setPipelineOrders(db);
      } catch {}
    };
    load();
    window.addEventListener('fulfillio-warehouse-sync', load);
    return () => window.removeEventListener('fulfillio-warehouse-sync', load);
  }, []);

  const metrics = useMemo(() => {
    const active = pipelineOrders.filter(
      (o) => o.stage === 'PICK' || o.stage === 'WAITING' || o.stage === 'PACK' || o.stage === 'DISPATCH'
    );
    const pick = active.filter((o) => o.stage === 'PICK').length;
    const hold = active.filter((o) => o.stage === 'WAITING').length;
    const pack = active.filter((o) => o.stage === 'PACK').length;
    const dispatch = active.filter((o) => o.stage === 'DISPATCH').length;

    const myAssigned = activeWorker
      ? active.filter(
          (o) =>
            o.assignedStaffId === activeWorker.id ||
            o.assignedStaffCode === activeWorker.staffCode ||
            o.assignedStaffName === activeWorker.name
        ).length
      : 0;
    const unassigned = active.filter((o) => !o.assignedStaffId && !o.assignedStaffName).length;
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
      myAssigned,
      unassigned,
      handledByMe,
    };
  }, [pipelineOrders, activeWorker]);

  const pipelineCards = [
    {
      step: 'Stage 1',
      title: '1. Pick List',
      count: metrics.pick,
      unit: `ready · ${metrics.hold} on hold`,
      desc: 'Verify shelf bins, pick items, or flag stock discrepancies.',
      href: '/wms/orders?tab=pick',
      cta: 'Open Pick Stage',
      icon: PackageCheck,
    },
    {
      step: 'Stage 2',
      title: '2. Pack & 4x6" Print',
      count: metrics.pack,
      unit: 'orders ready to pack',
      desc: 'Print reseller 4x6" thermal memo invoices and pack parcels.',
      href: '/wms/orders?tab=pack',
      cta: 'Open Pack Stage',
      icon: Printer,
    },
    {
      step: 'Stage 3',
      title: '3. Courier Dispatch',
      count: metrics.dispatch,
      unit: 'parcels in dispatch',
      desc: 'Book Steadfast / Pathao / RedX consignments & hand over to driver.',
      href: '/wms/orders?tab=dispatch',
      cta: 'Open Dispatch Stage',
      icon: Truck,
    },
    {
      step: 'Queue',
      title: 'My Assigned Orders',
      count: metrics.myAssigned,
      unit: `${metrics.unassigned} unassigned`,
      desc: 'Focus on orders assigned specifically to you or claim new ones.',
      href: '/wms/orders?scope=my',
      cta: 'View My Queue',
      icon: UserCheck,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <h1 className="text-xl font-black text-navy-900 dark:text-white tracking-tight">
              Welcome, {activeWorker?.name || station.operatorName}
            </h1>
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/25">
              {activeWorker?.staffCode || station.operatorId}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Station: <span className="font-semibold text-navy-800 dark:text-slate-200">{station.stationName}</span> •{' '}
            Shift: <span className="text-orange-600 dark:text-orange-400 font-semibold">{station.shift}</span>
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            href="/wms/orders?scope=my"
            className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-navy-900 dark:text-white font-bold text-xs flex items-center gap-2 border border-slate-200 dark:border-white/10 transition-all"
          >
            <UserCheck className="h-4 w-4 text-orange-600 dark:text-orange-400" />
            <span>My Assigned ({metrics.myAssigned})</span>
          </Link>
          <Link
            href="/wms/orders"
            className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs flex items-center gap-2 shadow-md shadow-orange-600/25 transition-all active:scale-95"
          >
            <Zap className="h-4 w-4" />
            <span>Open Full Order Pipeline</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Staff Personal Workload Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Link
          href="/wms/orders?scope=my"
          className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 hover:border-orange-500/40 transition-all shadow-sm flex items-center justify-between"
        >
          <div>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Assigned to Me
            </span>
            <div className="text-2xl font-black text-orange-600 dark:text-orange-400 mt-1 tabular-nums">
              {metrics.myAssigned}
            </div>
          </div>
          <div className="h-10 w-10 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center">
            <UserCheck className="h-5 w-5" />
          </div>
        </Link>

        <Link
          href="/wms/orders?scope=unassigned"
          className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 hover:border-amber-500/40 transition-all shadow-sm flex items-center justify-between"
        >
          <div>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Unassigned Queue (Ready to Claim)
            </span>
            <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
              {metrics.unassigned}
            </div>
          </div>
          <div className="h-10 w-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Inbox className="h-5 w-5" />
          </div>
        </Link>

        <Link
          href="/wms/orders?scope=handled"
          className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 hover:border-emerald-500/40 transition-all shadow-sm flex items-center justify-between"
        >
          <div>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Orders Handled by Me
            </span>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
              {metrics.handledByMe}
            </div>
          </div>
          <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <ClipboardCheck className="h-5 w-5" />
          </div>
        </Link>
      </div>

      {/* Pipeline Stage Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {pipelineCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 hover:border-orange-500/40 flex flex-col justify-between transition-all shadow-sm group"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 dark:text-slate-400 font-mono">
                    {card.step}
                  </span>
                  <div className="h-8 w-8 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center group-hover:bg-orange-600 group-hover:text-white transition-colors">
                    <Icon className="h-4 w-4" />
                  </div>
                </div>

                <div>
                  <h3 className="font-extrabold text-base text-navy-900 dark:text-white">
                    {card.title}
                  </h3>
                  <div className="flex items-baseline gap-1.5 mt-1">
                    <span className="font-mono text-2xl font-black text-orange-600 dark:text-orange-400">
                      {card.count}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{card.unit}</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
                    {card.desc}
                  </p>
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-100 dark:border-white/10">
                <Link
                  href={card.href}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-orange-600 text-navy-800 dark:text-slate-200 hover:text-white text-xs font-bold flex items-center justify-between transition-all"
                >
                  <span>{card.cta}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          );
        })}
      </div>

      {/* Floor Shift Progression & Station Peripherals */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-navy-900 dark:text-slate-100 flex items-center gap-2">
              <Layers className="h-4 w-4 text-orange-600 dark:text-orange-400" />
              <span>Live Pipeline Stage Distribution</span>
            </h3>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {metrics.totalActive} Active Pipeline Orders
            </span>
          </div>

          <div className="space-y-3">
            {[
              { label: '1. Ready to Pick', count: metrics.pick, color: 'bg-amber-500' },
              { label: '2. Pack & 4x6" Print', count: metrics.pack, color: 'bg-indigo-500' },
              { label: '3. Courier Dispatch', count: metrics.dispatch, color: 'bg-orange-600' },
              { label: 'On Hold / Not in Bin', count: metrics.hold, color: 'bg-rose-500' },
            ].map((row) => (
              <div key={row.label}>
                <div className="flex justify-between text-xs text-slate-700 dark:text-slate-300 mb-1 font-semibold">
                  <span>{row.label}</span>
                  <span className="font-mono">{row.count} orders</span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-navy-950 h-2.5 rounded-full overflow-hidden border border-slate-200/80 dark:border-white/10">
                  <div
                    className={`${row.color} h-full rounded-full transition-all duration-500`}
                    style={{
                      width: `${Math.round((row.count / (metrics.totalActive || 1)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 space-y-4 shadow-sm">
          <h3 className="text-sm font-bold text-navy-900 dark:text-slate-100 flex items-center gap-2">
            <Activity className="h-4 w-4 text-orange-600 dark:text-orange-400" />
            <span>Station Peripherals</span>
          </h3>

          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 flex items-center justify-between">
              <div>
                <span className="font-bold text-navy-900 dark:text-slate-200 block">
                  Thermal Slip Printer
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  4x6 Reseller Memo Paper
                </span>
              </div>
              <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono text-[10px] font-bold border border-emerald-500/30">
                READY
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 flex items-center justify-between">
              <div>
                <span className="font-bold text-navy-900 dark:text-slate-200 block">
                  Barcode Wedge Scanner
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  USB HID / Bluetooth
                </span>
              </div>
              <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono text-[10px] font-bold border border-emerald-500/30">
                CONNECTED
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 flex items-center justify-between">
              <div>
                <span className="font-bold text-navy-900 dark:text-slate-200 block">
                  Courier API Bridge
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Steadfast · Pathao · RedX
                </span>
              </div>
              <span className="px-2 py-0.5 rounded bg-orange-500/10 text-orange-600 dark:text-orange-400 font-mono text-[10px] font-bold border border-orange-500/30">
                ACTIVE
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
