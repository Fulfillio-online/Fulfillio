'use client';

import React from 'react';
import { PackageCheck } from 'lucide-react';
import { CourierPartner, OrderStage, WarehousePipelineOrder } from '../../types';
import { OrdersTableCard } from './OrdersTableCard';
import type { StaffProfileDto } from '@fulfillio/contracts';

export interface OrdersPackTabProps {
  portalMode?: 'admin' | 'worker';
  orders: WarehousePipelineOrder[];
  selectedIds: string[];
  staffOptions?: StaffProfileDto[];
  currentWorkerId?: string | null;
  onToggleSelectRow: (id: string) => void;
  onToggleSelectAll: () => void;
  allVisibleSelected: boolean;
  onClearSelection?: () => void;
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

export function OrdersPackTab({
  portalMode = 'admin',
  orders,
  selectedIds,
  staffOptions = [],
  currentWorkerId = null,
  onToggleSelectRow,
  onToggleSelectAll,
  allVisibleSelected,
  onClearSelection,
  totalItems,
  startIndex,
  pageSize,
  safePage,
  totalPages,
  onPageSizeChange,
  onPageChange,
  onPreviewMemo,
  onPreviewNote,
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
}: OrdersPackTabProps) {
  return (
    <div className={portalMode === 'worker' ? 'space-y-3' : 'space-y-4'}>
      {/* Banner (Admin only — hidden in compact worker view) */}
      {portalMode !== 'worker' && (
        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-sm flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2">
            <PackageCheck className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
            <span>
              Orders ready at Packing Station. Print 4x6&quot; thermal memo invoices (with optional Courier Note) — and print Personal Note cards separately to place inside parcels when provided — before moving to Courier Dispatch.
            </span>
          </div>
        </div>
      )}

      {/* Orders Table Card with Integrated Header & Footer */}
      <OrdersTableCard
        portalMode={portalMode}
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
        emptyMessage="No orders are currently waiting to be packed."
        onPreviewMemo={onPreviewMemo}
        onPreviewNote={onPreviewNote}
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
