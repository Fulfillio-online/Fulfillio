'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Eye,
  AlertTriangle,
  Printer,
  Feather,
  Truck,
  ChevronDown,
  PackageCheck,
  CheckCircle2,
  XCircle,
  Barcode,
  ClipboardList,
} from 'lucide-react';
import {
  CourierPartner,
  OrderStage,
  WarehousePipelineOrder,
  formatOrderDate,
  getOrderPickProgress,
} from '../../types';
import type { StaffProfileDto } from '@fulfillio/contracts';

export interface OrdersMobileCardProps {
  portalMode?: 'admin' | 'worker';
  isPickTab?: boolean;
  order: WarehousePipelineOrder;
  isSelected: boolean;
  staffOptions?: StaffProfileDto[];
  currentWorkerId?: string | null;
  onToggleSelect: (id: string) => void;
  onPreviewMemo: (order: WarehousePipelineOrder) => void;
  onPreviewNote?: (order: WarehousePipelineOrder) => void;
  onPrintOrderSkuLabel?: (order: WarehousePipelineOrder) => void;
  onInlineCourierChange: (orderId: string, newCourier: CourierPartner) => void;
  onInlineStaffAssign?: (orderId: string, staffId: string | null) => void;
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

export function OrdersMobileCard({
  portalMode = 'admin',
  isPickTab = false,
  order,
  isSelected,
  onToggleSelect,
  onPreviewMemo,
  onPreviewNote,
  onPrintOrderSkuLabel,
  onInlineCourierChange,
  onMarkWaiting,
  onMarkPicked,
  onResumePick,
  onPrintAndPack,
  onBookCourier,
  onConfirmHandover,
  onCancelOrder,
  onViewOrder,
}: OrdersMobileCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const router = useRouter();

  const handleView = () => {
    if (onViewOrder) {
      onViewOrder(order);
    } else {
      const prefix = portalMode === 'worker' ? '/wms/orders' : '/admin/orders';
      router.push(`${prefix}/${encodeURIComponent(order.id)}`);
    }
  };

  const handlePrintMemo = () => {
    onPreviewMemo(order);
  };

  const pickProgress = getOrderPickProgress(order);
  const hasPersonalNote = Boolean(order.personalNote && order.personalNote.trim().length > 0);
  const hasCourierNote = Boolean(order.courierNote && order.courierNote.trim().length > 0);

  const dateDisplay = formatOrderDate(order.createdAt);

  return (
    <div
      className={`rounded-2xl border transition-all shadow-sm overflow-hidden ${
        isSelected
          ? 'border-emerald-500/50 bg-emerald-50 dark:bg-emerald-950/20'
          : order.stage === 'WAITING'
          ? 'border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/10'
          : 'border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900'
      }`}
    >
      {/* Card Header */}
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        className="p-4 flex items-start justify-between gap-3 cursor-pointer select-none transition-colors"
      >
        <div className="min-w-0 flex-1 space-y-1">
          {/* Row 1: Checkbox + Order ID + Date */}
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={isSelected}
              onClick={(e) => e.stopPropagation()}
              onChange={() => onToggleSelect(order.id)}
              aria-label={`Select order ${order.id}`}
              className="h-4 w-4 rounded border-slate-300 dark:border-white/15 bg-white dark:bg-navy-900 text-orange-600 dark:text-orange-500 cursor-pointer"
            />
            <span className="tabular-nums font-extrabold text-sm text-navy-900 dark:text-white">
              {order.id}
            </span>
            <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">
              · {dateDisplay}
            </span>
          </div>

          {/* Row 2: Product Title, SKU, Bin & Qty (Instant scan without expanding) */}
          <div className="pt-0.5 space-y-1">
            <div className="text-xs font-bold text-navy-900 dark:text-white truncate">
              {order.productTitle}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-navy-950 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10">
                {order.sku}
              </span>
              {order.bin && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25">
                  Bin {order.bin}
                </span>
              )}
              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20 tabular-nums">
                ×{order.qty}
              </span>
              {!isPickTab && order.trackingCode && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 truncate max-w-[130px]">
                  {order.trackingCode}
                </span>
              )}
              {!isPickTab && hasPersonalNote && (
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-500/10 text-orange-700 dark:text-orange-300 border border-orange-500/25"
                  title={`Personal Note (Inside Parcel): ${order.personalNote}`}
                >
                  <Feather className="w-2.5 h-2.5 shrink-0" />
                  <span>Personal Note</span>
                </span>
              )}
              {!isPickTab && hasCourierNote && (
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25"
                  title={`Courier Note (Invoice & Rider): ${order.courierNote}`}
                >
                  <Truck className="w-2.5 h-2.5 shrink-0" />
                  <span>Courier Note</span>
                </span>
              )}
            </div>
          </div>

          {/* Row 3: Pick Progress (Pick Tab) OR Merchant & Memo Code (Pack/Dispatch) */}
          {isPickTab ? (
            <div className="flex items-center justify-between gap-2 text-xs pt-1 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-extrabold text-navy-900 dark:text-white tabular-nums">
                  {pickProgress.totalItems} {pickProgress.totalItems === 1 ? 'Item' : 'Items'}
                  {pickProgress.totalUnits !== pickProgress.totalItems
                    ? ` · ${pickProgress.totalUnits} pcs`
                    : ''}
                </span>
                {pickProgress.allPicked ? (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                    <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                    <span>All Picked</span>
                  </span>
                ) : (
                  <>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border tabular-nums ${
                        pickProgress.pickedItems > 0
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          : 'bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
                      }`}
                    >
                      {pickProgress.pickedItems} Picked
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 tabular-nums">
                      {pickProgress.remainingItems} Left
                    </span>
                  </>
                )}
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate max-w-[130px]">
                {order.merchantName}
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 text-xs pt-1">
              <span className="text-slate-600 dark:text-slate-300 font-medium truncate max-w-[180px]">
                {order.merchantName}
              </span>
              <span className="tabular-nums font-bold px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 font-mono text-[10px] shrink-0">
                {order.memoCode.replace(/^MEMO-?/i, '')}
              </span>
            </div>
          )}
        </div>

        {/* Right: Stage Badge & Dropdown Arrow */}
        <div className="flex flex-col items-end gap-2 shrink-0">
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border select-none ${
              order.stage === 'PICK'
                ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                : order.stage === 'WAITING'
                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40'
                : order.stage === 'PACK'
                ? order.isCourierBooked
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                  : 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30'
                : order.stage === 'DISPATCH'
                ? order.isCourierBooked
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                  : 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30'
                : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
            }`}
          >
            {order.stage === 'PICK'
              ? 'TO PICK'
              : order.stage === 'WAITING'
              ? 'ON HOLD'
              : order.stage === 'PACK'
              ? order.isCourierBooked
                ? 'BOOKED · PRINT MEMO'
                : 'BOOK COURIER'
              : order.stage === 'DISPATCH'
              ? order.isCourierBooked
                ? 'COURIER BOOKED'
                : 'READY DISPATCH'
              : order.stage}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform ${
              isExpanded ? 'rotate-180' : ''
            }`}
          />
        </div>
      </div>

      {/* 1-Tap Quick Action Strip (Always accessible without expanding in Staff Portal) */}
      {portalMode === 'worker' && !isExpanded && order.stage !== 'CANCELLED' && order.stage !== 'HANDED_OVER' && (
        <div className="px-3.5 pb-3 pt-0 flex items-center gap-2">
          {order.stage === 'PICK' &&
            (isPickTab && !pickProgress.canMoveToPack ? (
              <button
                type="button"
                onClick={handleView}
                className="flex-1 h-9 px-3 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98] transition-all cursor-pointer"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>
                  Pick Items ({pickProgress.pickedItems}/{pickProgress.totalItems})
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onMarkPicked(order)}
                className="flex-1 h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98] transition-all cursor-pointer"
              >
                <PackageCheck className="w-3.5 h-3.5" />
                <span>Mark Picked</span>
              </button>
            ))}
          {order.stage === 'WAITING' && (
            <button
              type="button"
              onClick={() => onResumePick(order)}
              className="flex-1 h-9 px-3 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98] transition-all cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Resume Pick</span>
            </button>
          )}
          {order.stage === 'PACK' && (
            <>
              {!order.isCourierBooked ? (
                <button
                  type="button"
                  onClick={() => onBookCourier(order)}
                  className="flex-1 h-9 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98] transition-all cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Book Courier</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onPrintAndPack(order)}
                  className="flex-1 h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98] transition-all cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print 4x6&quot; &amp; Dispatch</span>
                </button>
              )}
              {onPreviewNote && hasPersonalNote && (
                <button
                  type="button"
                  onClick={() => onPreviewNote(order)}
                  title="Print Separate Personal Note Card (Inside Parcel)"
                  className="h-9 px-2.5 rounded-xl bg-orange-500/10 hover:bg-orange-500/20 text-orange-700 dark:text-orange-300 border border-orange-500/30 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-[0.98]"
                >
                  <Feather className="w-3.5 h-3.5" />
                  <span>Personal Note</span>
                </button>
              )}
            </>
          )}
          {order.stage === 'DISPATCH' && !order.isCourierBooked && (
            <button
              type="button"
              onClick={() => onBookCourier(order)}
              className="flex-1 h-9 px-3 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98] transition-all cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Book Courier</span>
            </button>
          )}
          {order.stage === 'DISPATCH' && order.isCourierBooked && (
            <button
              type="button"
              onClick={() => onConfirmHandover(order)}
              className="flex-1 h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98] transition-all cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Confirm Handover</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleView}
            className="h-9 px-3 rounded-xl bg-slate-100 dark:bg-navy-800 text-navy-900 dark:text-slate-200 border border-slate-200 dark:border-white/10 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-[0.98]"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Details</span>
          </button>
        </div>
      )}

      {/* Expanded Details */}
      {isExpanded && (
        <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-white/5 space-y-3 text-xs bg-slate-50/50 dark:bg-navy-950/50">
          {/* Notes (Pack/Dispatch) OR Pick Items Summary (Pick Tab) */}
          {isPickTab ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                  Pick Progress
                </span>
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                  {order.merchantCode} · {order.merchantName}
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-extrabold text-navy-900 dark:text-white tabular-nums">
                  {pickProgress.totalItems} {pickProgress.totalItems === 1 ? 'Item' : 'Items'} ({pickProgress.totalUnits} pcs)
                </span>
                {pickProgress.allPicked ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                    <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                    <span>All Picked</span>
                  </span>
                ) : (
                  <>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 tabular-nums">
                      {pickProgress.pickedItems} Picked
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 tabular-nums">
                      {pickProgress.remainingItems} Left
                    </span>
                  </>
                )}
              </div>
              {!pickProgress.canMoveToPack && (
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  Multi-item order: pick all items inside Order Details before moving to Pack.
                </p>
              )}
              {pickProgress.isSingleItem && !pickProgress.allPicked && (
                <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  Single-item order: Direct Pack OK without opening details.
                </p>
              )}
            </div>
          ) : (
            (hasPersonalNote || hasCourierNote) && (
              <div className="space-y-1.5">
                {hasPersonalNote && (
                  <div className="rounded-lg bg-orange-500/10 border border-orange-500/25 px-2.5 py-1.5 text-[11px] text-orange-800 dark:text-orange-200">
                    <span className="font-bold uppercase text-[10px] tracking-wider block text-orange-700 dark:text-orange-300">
                      Personal Note (Inside Parcel)
                    </span>
                    <span className="whitespace-pre-line">{order.personalNote}</span>
                  </div>
                )}
                {hasCourierNote && (
                  <div className="rounded-lg bg-sky-500/10 border border-sky-500/25 px-2.5 py-1.5 text-[11px] text-sky-800 dark:text-sky-200">
                    <span className="font-bold uppercase text-[10px] tracking-wider block text-sky-700 dark:text-sky-300">
                      Courier Note (Invoice &amp; Rider)
                    </span>
                    <span className="whitespace-pre-line">{order.courierNote}</span>
                  </div>
                )}
              </div>
            )
          )}

          {/* Staff Handling Audit */}
          {(order.pickedByStaffName || order.packedByStaffName || order.dispatchedByStaffName) && (
            <div className="pt-1 border-t border-slate-200/50 dark:border-white/5 space-y-1">
              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                Handled By
              </span>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {order.pickedByStaffName && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold">
                    Pick: {order.pickedByStaffName}
                  </span>
                )}
                {order.packedByStaffName && (
                  <span className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-semibold">
                    Pack: {order.packedByStaffName}
                  </span>
                )}
                {order.dispatchedByStaffName && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold">
                    Handover: {order.dispatchedByStaffName}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Courier & Memo info */}
          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200/50 dark:border-white/5">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                Courier
              </span>
              <select
                value={order.courier}
                onChange={(e) => onInlineCourierChange(order.id, e.target.value as CourierPartner)}
                disabled={order.stage === 'CANCELLED' || Boolean(order.isCourierBooked)}
                aria-label="Change Courier"
                className="mt-1 text-xs font-bold px-2 py-1 rounded-lg bg-white dark:bg-navy-900 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-white/10 disabled:opacity-75 disabled:cursor-not-allowed"
              >
                <option value="">Unassigned</option>
                <option value="Steadfast">Steadfast</option>
                <option value="Pathao">Pathao</option>
                <option value="RedX">RedX</option>
              </select>
              {order.trackingCode && (
                <span className="text-[10px] font-mono block text-amber-600 dark:text-amber-400 mt-0.5">
                  {order.trackingCode}
                </span>
              )}
            </div>

            {!isPickTab ? (
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                  Memo
                </span>
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 block mt-1">
                  {order.memoCode}
                </span>
                {order.stage === 'WAITING' && (
                  <span className="text-[10px] text-amber-700 dark:text-amber-300 block truncate mt-0.5">
                    {order.holdReason || 'Awaiting merchant stock delivery'}
                  </span>
                )}
              </div>
            ) : (
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                  Bin Location
                </span>
                <span className="font-mono font-bold text-amber-700 dark:text-amber-300 block mt-1">
                  {order.bin || 'No Bin'}
                </span>
                {order.stage === 'WAITING' && (
                  <span className="text-[10px] text-amber-700 dark:text-amber-300 block truncate mt-0.5">
                    {order.holdReason || 'Awaiting merchant stock delivery'}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Stage-Scoped Pipeline Action Pills */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/50 dark:border-white/5">
            {order.stage === 'PICK' && (
              <>
                {isPickTab && !pickProgress.canMoveToPack ? (
                  <>
                    <button
                      type="button"
                      onClick={handleView}
                      className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <ClipboardList className="w-3 h-3" />
                      <span>Pick Items (Details)</span>
                    </button>
                    <button
                      type="button"
                      disabled
                      title={`Pick all items first (${pickProgress.pickedItems}/${pickProgress.totalItems})`}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-navy-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-white/10 text-[11px] font-bold flex items-center gap-1 cursor-not-allowed opacity-70"
                    >
                      <PackageCheck className="w-3 h-3" />
                      <span>
                        Mark Picked ({pickProgress.pickedItems}/{pickProgress.totalItems})
                      </span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onMarkPicked(order)}
                    className="px-2.5 py-1 rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <PackageCheck className="w-3 h-3" />
                    <span>Mark Picked → Pack</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onMarkWaiting(order)}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <AlertTriangle className="w-3 h-3" />
                  <span>Put on Hold</span>
                </button>
              </>
            )}

            {order.stage === 'WAITING' && (
              <button
                type="button"
                onClick={() => onResumePick(order)}
                className="px-2.5 py-1 rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <CheckCircle2 className="w-3 h-3" />
                <span>Resume Pick</span>
              </button>
            )}

            {order.stage === 'PACK' && (
              <>
                {!order.isCourierBooked ? (
                  <button
                    type="button"
                    onClick={() => onBookCourier(order)}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Truck className="w-3 h-3" />
                    <span>Book Courier</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onPrintAndPack(order)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3 h-3" />
                    <span>Print 4x6&quot; Memo &amp; Move to Dispatch</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onMarkWaiting(order)}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <AlertTriangle className="w-3 h-3" />
                  <span>Put on Hold</span>
                </button>
              </>
            )}

            {order.stage === 'DISPATCH' && !order.isCourierBooked && (
              <button
                type="button"
                onClick={() => onBookCourier(order)}
                className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Truck className="w-3 h-3" />
                <span>Book Courier</span>
              </button>
            )}

            {order.stage === 'DISPATCH' && order.isCourierBooked && (
              <button
                type="button"
                onClick={() => onConfirmHandover(order)}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <CheckCircle2 className="w-3 h-3" />
                <span>Confirm Handover</span>
              </button>
            )}

            {order.stage !== 'CANCELLED' && order.stage !== 'HANDED_OVER' && (
              <button
                type="button"
                onClick={() => onCancelOrder(order)}
                className="px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <XCircle className="w-3 h-3" />
                <span>Cancel</span>
              </button>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 pt-2 border-t border-slate-200/50 dark:border-white/5">
            <button
              type="button"
              onClick={handleView}
              className="flex-1 py-2 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
            >
              {isPickTab && !pickProgress.canMoveToPack ? (
                <>
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>Pick Items (Details)</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>View Details</span>
                </>
              )}
            </button>

            {isPickTab ? (
              onPrintOrderSkuLabel && (
                <button
                  type="button"
                  onClick={() => onPrintOrderSkuLabel(order)}
                  className="py-2 px-3 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-navy-800 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Barcode className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                  <span>Print Order &amp; SKU</span>
                </button>
              )
            ) : (
              <>
                <button
                  type="button"
                  onClick={handlePrintMemo}
                  className="py-2 px-3 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Print Memo</span>
                </button>

                {onPreviewNote && hasPersonalNote && (
                  <button
                    type="button"
                    onClick={() => onPreviewNote(order)}
                    className="py-2 px-3 rounded-xl bg-orange-500/10 dark:bg-orange-500/15 border border-orange-500/30 text-orange-700 dark:text-orange-300 hover:bg-orange-500/20 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Feather className="w-3.5 h-3.5" />
                    <span>Print Personal Note</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
