'use client';

import React from 'react';
import Link from 'next/link';
import { Boxes, ArrowUpRight, AlertTriangle } from 'lucide-react';
import { AdminOperationsDashboardDto } from '@fulfillio/contracts';

interface WarehouseCapacityCardProps {
  warehouseCapacity: AdminOperationsDashboardDto['warehouseCapacity'];
}

export function WarehouseCapacityCard({
  warehouseCapacity,
}: WarehouseCapacityCardProps) {
  return (
    <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between h-full space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center">
            <Boxes className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-navy-900 dark:text-white">
              Warehouse Floor Stock
            </h2>
            <p className="text-[11px] text-slate-400">Live bin zones &amp; reorder alerts</p>
          </div>
        </div>

        <Link
          href="/admin/bins"
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-navy-800 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 text-[11px] font-bold text-slate-600 dark:text-slate-300 transition-colors shrink-0"
        >
          <span>Bins</span>
          <ArrowUpRight className="w-3 h-3" />
        </Link>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="px-2.5 py-2 rounded-2xl bg-slate-50/80 dark:bg-navy-950/60">
          <span className="text-[10px] font-semibold text-slate-400 block">Total Bins</span>
          <strong className="text-xs font-mono font-extrabold text-navy-900 dark:text-white">
            {warehouseCapacity.totalBins}
          </strong>
        </div>
        <div className="px-2.5 py-2 rounded-2xl bg-emerald-500/5">
          <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 block">
            Available
          </span>
          <strong className="text-xs font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
            {warehouseCapacity.totalAvailableUnits.toLocaleString()}
          </strong>
        </div>
        <div className="px-2.5 py-2 rounded-2xl bg-orange-500/5">
          <span className="text-[10px] font-semibold text-orange-600 dark:text-orange-400 block">
            Reserved
          </span>
          <strong className="text-xs font-mono font-extrabold text-orange-600 dark:text-orange-400">
            {warehouseCapacity.totalReservedUnits.toLocaleString()}
          </strong>
        </div>
      </div>

      {/* Zone Bars */}
      {warehouseCapacity.zones.length === 0 ? (
        <div className="p-6 rounded-2xl bg-slate-50/80 dark:bg-navy-950/60 border border-dashed border-slate-200 dark:border-white/10 text-center text-xs text-slate-400 flex-1 flex items-center justify-center">
          <span>
            No bin zones configured yet.{' '}
            <Link
              href="/admin/bins"
              className="text-orange-600 dark:text-orange-400 font-bold hover:underline"
            >
              Setup Bins
            </Link>
          </span>
        </div>
      ) : (
        <div className="space-y-2.5 flex-1">
          {warehouseCapacity.zones.slice(0, 4).map((zone) => {
            const availShare =
              zone.totalUnits > 0
                ? Math.round((zone.availableUnits / zone.totalUnits) * 100)
                : 0;
            return (
              <div
                key={zone.zoneId}
                className="p-3 rounded-2xl bg-slate-50/80 dark:bg-navy-950/60 border border-slate-200/60 dark:border-white/10 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-navy-900 dark:text-white truncate">
                      Zone {zone.zone}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {zone.binCount} bin · {zone.skuCount} SKUs
                    </span>
                  </div>
                  {zone.reorderAlerts > 0 ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-400 shrink-0">
                      <AlertTriangle className="w-3 h-3" />
                      {zone.reorderAlerts} low
                    </span>
                  ) : (
                    <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                      {zone.availableUnits.toLocaleString()} ({availShare}%)
                    </span>
                  )}
                </div>

                <div className="w-full bg-slate-200/80 dark:bg-navy-900 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                    style={{ width: `${availShare}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
