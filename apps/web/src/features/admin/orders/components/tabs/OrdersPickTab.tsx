'use client';

import React from 'react';
import { ClipboardList, AlertTriangle, MapPin } from 'lucide-react';
import { CourierPartner, OrderStage, WarehousePipelineOrder } from '../../types';
import { OrdersTableCard } from './OrdersTableCard';
import type { StaffProfileDto } from '@fulfillio/contracts';

export interface OrdersPickTabProps {
  portalMode?: 'admin' | 'worker';
  orders: WarehousePipelineOrder[];
  selectedIds: string[];
  staffOptions?: StaffProfileDto[];
  currentWorkerId?: string | null;
  onToggleSelectRow: (id: string) => void;
  onToggleSelectAll: () => void;
  allVisibleSelected: boolean;
  onClearSelection?: () => void;
  pickSubFilter: 'READY' | 'WAITING';
  onPickSubFilterChange: (sub: 'READY' | 'WAITING') => void;
  counts: {
    pickReady: number;
    pickWaiting: number;
  };
  // Pagination & rows limit
  totalItems: number;
  startIndex: number;
  pageSize: number;
  safePage: number;
  totalPages: number;
  onPageSizeChange: (size: number) => void;
  onPageChange: (page: number) => void;
  // Action callbacks
  onPreviewMemo: (order: WarehousePipelineOrder) => void;
  onPreviewNote?: (order: WarehousePipelineOrder) => void;
  onPrintOrderSkuLabel?: (order: WarehousePipelineOrder) => void;
  onInlineCourierChange: (orderId: string, newCourier: CourierPartner) => void;
  onInlineStaffAssign?: (orderId: string, staffId: string | null) => void;
  onAssignStaffModal?: (order: WarehousePipelineOrder) => void;
  onClaimOrder?: (order: WarehousePipelineOrder) => void;
  onInlineStageChange?: (
    orderId: string,
    newStage: OrderStage | 'COURIER_BOOKED',
    customHoldReason?: string
  ) => void;
  onMarkWaiting: (order: WarehousePipelineOrder) => void;
  onMarkPicked: (order: WarehousePipelineOrder) => void;
  onResumePick: (order: WarehousePipelineOrder) => void;
  onPrintAndPack: (order: WarehousePipelineOrder) => void;
  onBookCourier: (order: WarehousePipelineOrder) => void;
  onConfirmHandover: (order: WarehousePipelineOrder) => void;
  onCancelOrder: (order: WarehousePipelineOrder) => void;
  onViewOrder?: (order: WarehousePipelineOrder) => void;
}

export function OrdersPickTab({
  portalMode = 'admin',
  orders,
  selectedIds,
  staffOptions = [],
  currentWorkerId = null,
  onToggleSelectRow,
  onToggleSelectAll,
  allVisibleSelected,
  onClearSelection,
  pickSubFilter,
  onPickSubFilterChange,
  counts,
  totalItems,
  startIndex,
  pageSize,
  safePage,
  totalPages,
  onPageSizeChange,
  onPageChange,
  onPreviewMemo,
  onPreviewNote,
  onPrintOrderSkuLabel,
  onInlineCourierChange,
  onInlineStaffAssign,
  onAssignStaffModal,
  onClaimOrder,
  onInlineStageChange,
  onMarkWaiting,
  onMarkPicked,
  onResumePick,
  onPrintAndPack,
  onBookCourier,
  onConfirmHandover,
  onCancelOrder,
  onViewOrder,
}: OrdersPickTabProps) {
  return (
    <div className={portalMode === 'worker' ? 'space-y-3' : 'space-y-4'}>
      {/* Pick Sub-tabs (Ready to Pick vs Not in Bin Waiting) */}
      {portalMode === 'worker' ? (
        <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-2xs">
          <button
            type="button"
            onClick={() => onPickSubFilterChange('READY')}
            className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              pickSubFilter === 'READY'
                ? 'bg-orange-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5 shrink-0" />
            <span>Ready to Pick</span>
            <span
              className={`font-mono text-[10px] px-1.5 py-0.2 rounded-md ${
                pickSubFilter === 'READY'
                  ? 'bg-black/20 text-white'
                  : 'bg-slate-100 dark:bg-navy-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              {counts.pickReady}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onPickSubFilterChange('WAITING')}
            className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              pickSubFilter === 'WAITING'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-amber-600 dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-navy-800'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>On Hold</span>
            <span
              className={`font-mono text-[10px] px-1.5 py-0.2 rounded-md ${
                pickSubFilter === 'WAITING'
                  ? 'bg-black/20 text-white'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {counts.pickWaiting}
            </span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-sm">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onPickSubFilterChange('READY')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                pickSubFilter === 'READY'
                  ? 'bg-orange-600 text-white shadow-md'
                  : 'bg-slate-100 dark:bg-navy-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-navy-700'
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              <span>Ready to Pick ({counts.pickReady})</span>
            </button>

            <button
              type="button"
              onClick={() => onPickSubFilterChange('WAITING')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                pickSubFilter === 'WAITING'
                  ? 'bg-amber-600 text-white shadow-md'
                  : 'bg-slate-100 dark:bg-navy-800 text-amber-600 dark:text-amber-400 hover:bg-slate-200 dark:hover:bg-navy-700'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
              <span>Not in Bin / Hold ({counts.pickWaiting})</span>
            </button>
          </div>

          <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
            <span>
              {pickSubFilter === 'READY'
                ? 'Verify bin locations before picking. Mark "Not Found / Hold" if any stock discrepancy occurs.'
                : 'Orders on hold awaiting bin stock replenishment.'}
            </span>
          </div>
        </div>
      )}

      {pickSubFilter === 'READY' && counts.pickWaiting > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>{counts.pickWaiting}</strong> order{counts.pickWaiting > 1 ? 's are' : ' is'} currently in{' '}
              <strong>On Hold / Waiting</strong> (Fraud Shield or Stock Hold) and hidden from Ready to Pick.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onPickSubFilterChange('WAITING')}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition-colors cursor-pointer"
          >
            View On Hold ({counts.pickWaiting})
          </button>
        </div>
      )}

      {/* Orders Table Card with Integrated Header & Footer */}
      <OrdersTableCard
        portalMode={portalMode}
        tableMode="pick"
        orders={orders}
        selectedIds={selectedIds}
        staffOptions={staffOptions}
        currentWorkerId={currentWorkerId}
        onToggleSelectRow={onToggleSelectRow}
        onToggleSelectAll={onToggleSelectAll}
        allVisibleSelected={allVisibleSelected}
        onClearSelection={onClearSelection}
        totalItems={totalItems}
        startIndex={startIndex}
        pageSize={pageSize}
        safePage={safePage}
        totalPages={totalPages}
        onPageSizeChange={onPageSizeChange}
        onPageChange={onPageChange}
        emptyMessage={
          pickSubFilter === 'READY'
            ? 'No orders are currently waiting to be picked.'
            : 'No orders are currently on hold/waiting in bin.'
        }
        onPreviewMemo={onPreviewMemo}
        onPreviewNote={onPreviewNote}
        onPrintOrderSkuLabel={onPrintOrderSkuLabel}
        onInlineCourierChange={onInlineCourierChange}
        onInlineStaffAssign={onInlineStaffAssign}
        onAssignStaffModal={onAssignStaffModal}
        onClaimOrder={onClaimOrder}
        onInlineStageChange={onInlineStageChange}
        onMarkWaiting={onMarkWaiting}
        onMarkPicked={onMarkPicked}
        onResumePick={onResumePick}
        onPrintAndPack={onPrintAndPack}
        onBookCourier={onBookCourier}
        onConfirmHandover={onConfirmHandover}
        onCancelOrder={onCancelOrder}
        onViewOrder={onViewOrder}
      />
    </div>
  );
}
