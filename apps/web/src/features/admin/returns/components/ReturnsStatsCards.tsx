'use client';

import React from 'react';
import { AlertTriangle, ShieldAlert, XCircle, PackageCheck } from 'lucide-react';
import { CancelledOrderItemRecord, WarehouseReturnRecord } from '../types';

interface ReturnsStatsCardsProps {
  returnsList: WarehouseReturnRecord[];
  cancelledList?: CancelledOrderItemRecord[];
  totalLedgerMovements?: number;
}

export function ReturnsStatsCards({
  returnsList,
  cancelledList = [],
}: ReturnsStatsCardsProps) {
  const pendingActionCount = returnsList.filter((r) =>
    [
      'RETURN_REQUESTED',
      'COURIER_ASSIGNED',
      'PICKUP_SCHEDULED',
      'IN_RETURN_TRANSIT',
      'ARRIVED_AT_WAREHOUSE',
    ].includes(r.status)
  ).length;

  const unsellableCount = returnsList.filter(
    (r) => r.status === 'UNSELLABLE' || r.status === 'PARTIAL_RESTOCKED'
  ).length;

  const restockedCancelledUnits = cancelledList
    .filter((c) => Boolean(c.isRestocked))
    .reduce((sum, c) => sum + (c.qty || 1), 0);
  const pendingCancelledUnits = cancelledList
    .filter((c) => !c.isRestocked)
    .reduce((sum, c) => sum + (c.qty || 1), 0);
  const totalCancelledUnits = restockedCancelledUnits + pendingCancelledUnits;

  const restockedReturnUnits = returnsList
    .filter((r) => r.status === 'RESTOCKED' || r.status === 'PARTIAL_RESTOCKED')
    .reduce(
      (sum, r) => sum + (r.restockedQty && r.restockedQty > 0 ? r.restockedQty : r.status === 'RESTOCKED' ? r.qty || 1 : 0),
      0
    );

  const totalUnsellableUnits = returnsList
    .filter((r) => r.status === 'UNSELLABLE' || r.status === 'PARTIAL_RESTOCKED')
    .reduce(
      (sum, r) => sum + (r.unsellableQty && r.unsellableQty > 0 ? r.unsellableQty : r.status === 'UNSELLABLE' ? r.qty || 1 : 0),
      0
    );

  const totalRestockedUnits = restockedCancelledUnits + restockedReturnUnits;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* 1. Cancelled Orders */}
      <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 flex items-center justify-between shadow-sm">
        <div>
          <span className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400 block tracking-wider">
            Cancelled Orders
          </span>
          <span className="text-2xl font-extrabold text-navy-900 dark:text-white tabular-nums mt-1 block">
            {cancelledList.length}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              ({totalCancelledUnits} pcs)
            </span>
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            {restockedCancelledUnits} restocked &middot; {pendingCancelledUnits} pending
          </span>
        </div>
        <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
          <XCircle className="w-5 h-5 text-rose-500" />
        </div>
      </div>

      {/* 2. Inbound Returns (RTO) */}
      <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 flex items-center justify-between shadow-sm">
        <div>
          <span className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400 block tracking-wider">
            Inbound Returns (RTO)
          </span>
          <span className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums mt-1 block">
            {returnsList.length}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              ({pendingActionCount} active)
            </span>
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Steadfast, Pathao, RedX &amp; requests
          </span>
        </div>
        <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
          <AlertTriangle className="w-5 h-5" />
        </div>
      </div>

      {/* 3. Sellable Stock Recovered */}
      <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 flex items-center justify-between shadow-sm">
        <div>
          <span className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400 block tracking-wider">
            Sellable Stock Recovered
          </span>
          <span className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1 block">
            +{totalRestockedUnits} pcs
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Cancelled: +{restockedCancelledUnits} pcs &middot; Return QC: +{restockedReturnUnits} pcs
          </span>
        </div>
        <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
          <PackageCheck className="w-5 h-5" />
        </div>
      </div>

      {/* 4. Unsellable / Damaged */}
      <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 flex items-center justify-between shadow-sm">
        <div>
          <span className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400 block tracking-wider">
            Unsellable / Damaged
          </span>
          <span className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums mt-1 block">
            {totalUnsellableUnits} pcs{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              ({unsellableCount} parcels)
            </span>
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Excluded from sellable inventory
          </span>
        </div>
        <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
          <ShieldAlert className="w-5 h-5" />
        </div>
      </div>
    </div>
  );
}
