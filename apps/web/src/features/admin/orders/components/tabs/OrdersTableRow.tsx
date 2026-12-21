'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Eye,
  AlertTriangle,
  Printer,
  Feather,
  Truck,
  CheckCircle2,
  XCircle,
  ChevronDown,
  PackageCheck,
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

export interface OrdersTableRowProps {
  portalMode?: 'admin' | 'worker';
  isPickTab?: boolean;
  order: WarehousePipelineOrder;
  isSelected: boolean;
  isNearBottom?: boolean;
  staffOptions?: StaffProfileDto[];
  currentWorkerId?: string | null;
  onToggleSelect: (id: string) => void;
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

export function OrdersTableRow({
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
}: OrdersTableRowProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const menuRef = useRef<HTMLDivElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const orderDetailHref =
    portalMode === 'worker'
      ? `/wms/orders/${encodeURIComponent(order.id)}`
      : `/admin/orders/${encodeURIComponent(order.id)}`;

  const updateMenuPosition = useCallback(() => {
    if (!menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const estimatedMenuHeight = 270;
    const openUpward = spaceBelow < estimatedMenuHeight && spaceAbove >= spaceBelow;
    const rawTop = openUpward
      ? rect.top - estimatedMenuHeight - 6
      : rect.bottom + 6;
    const clampedTop = Math.max(
      10,
      Math.min(rawTop, window.innerHeight - estimatedMenuHeight - 10)
    );

    setMenuStyle({
      position: 'fixed',
      top: clampedTop,
      right: Math.max(10, window.innerWidth - rect.right),
      maxHeight: 'calc(100vh - 20px)',
      overflowY: 'auto',
      zIndex: 9999,
    });
  }, []);

  const handleToggleMenu = () => {
    if (!isMenuOpen) {
      updateMenuPosition();
      setIsMenuOpen(true);
    } else {
      setIsMenuOpen(false);
    }
  };

  useEffect(() => {
    if (!isMenuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        (!portalRef.current || !portalRef.current.contains(target))
      ) {
        setIsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMenuOpen(false);
    };
    const handleScrollOrResize = () => {
      setIsMenuOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isMenuOpen]);

  const handleView = () => {
    setIsMenuOpen(false);
    if (onViewOrder) {
      onViewOrder(order);
    } else {
      router.push(orderDetailHref);
    }
  };

  const handlePrintMemo = () => {
    setIsMenuOpen(false);
    onPreviewMemo(order);
  };

  const handlePrintNote = () => {
    setIsMenuOpen(false);
    onPreviewNote?.(order);
  };

  const handlePrintOrderSkuLabel = () => {
    setIsMenuOpen(false);
    onPrintOrderSkuLabel?.(order);
  };

  const pickProgress = getOrderPickProgress(order);
  const hasPersonalNote = Boolean(order.personalNote && order.personalNote.trim().length > 0);
  const hasCourierNote = Boolean(order.courierNote && order.courierNote.trim().length > 0);

  const dateDisplay = formatOrderDate(order.createdAt);

  const lastHandlerSummary = order.dispatchedByStaffName
    ? `Dispatched: ${order.dispatchedByStaffName}`
    : order.packedByStaffName
    ? `Packed: ${order.packedByStaffName}`
    : order.pickedByStaffName
    ? `Picked: ${order.pickedByStaffName}`
    : order.lastHandledByStaffName
    ? `Handled: ${order.lastHandledByStaffName}`
    : null;

  return (
    <tr
      className={`transition-colors border-b border-slate-100 dark:border-white/5 text-xs ${
        isSelected
          ? 'bg-emerald-50 dark:bg-emerald-950/20'
          : order.stage === 'WAITING'
          ? 'bg-amber-50/70 dark:bg-amber-950/10 hover:bg-amber-50 dark:hover:bg-amber-950/20'
          : 'hover:bg-slate-50 dark:hover:bg-navy-800/40'
      }`}
    >
      {/* 1. Checkbox */}
      <td className="py-3 px-2 sm:px-3 align-top w-8">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelect(order.id)}
          aria-label={`Select order ${order.id}`}
          className="h-3.5 w-3.5 rounded border-slate-300 dark:border-white/15 bg-white dark:bg-navy-950 text-orange-600 dark:text-orange-500 cursor-pointer mt-0.5"
        />
      </td>

      {/* 2. Order ID & Merchant */}
      <td className="py-3 px-2 sm:px-3 align-top">
        <div className="space-y-0.5">
          <Link
            href={orderDetailHref}
            className="tabular-nums font-black text-navy-900 dark:text-white hover:text-orange-600 dark:hover:text-orange-400 block transition-colors leading-tight"
          >
            {order.id}
          </Link>
          <div className="font-semibold text-slate-700 dark:text-slate-300 truncate max-w-[130px] leading-tight">
            {order.merchantName}
          </div>
          <div className="text-[11px] font-medium text-slate-400 dark:text-slate-400 leading-tight">
            {dateDisplay}
          </div>
        </div>
      </td>

      {isPickTab ? (
        /* 3 (Pick Tab). Items & Pick Progress */
        <td className="py-3 px-2 sm:px-3 align-top">
          <div className="space-y-1.5 min-w-[140px]">
            <div className="flex items-center gap-1.5 flex-wrap leading-tight">
              <span className="font-extrabold text-navy-900 dark:text-white tabular-nums">
                {pickProgress.totalItems} {pickProgress.totalItems === 1 ? 'Item' : 'Items'}
              </span>
              {pickProgress.totalUnits !== pickProgress.totalItems && (
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                  · {pickProgress.totalUnits} pcs
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 flex-wrap">
              {pickProgress.allPicked ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 whitespace-nowrap select-none">
                  <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                  <span>All Picked</span>
                </span>
              ) : (
                <>
                  <span
                    className={`inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded-full border whitespace-nowrap tabular-nums select-none ${
                      pickProgress.pickedItems > 0
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                        : 'bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
                    }`}
                  >
                    {pickProgress.pickedItems} Picked
                  </span>
                  <span className="inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 whitespace-nowrap tabular-nums select-none">
                    {pickProgress.remainingItems} Left
                  </span>
                </>
              )}
            </div>

            {!pickProgress.allPicked && pickProgress.isSingleItem && (
              <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 leading-tight">
                Direct Pack OK
              </div>
            )}

            {!pickProgress.canMoveToPack && (
              <Link
                href={orderDetailHref}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-orange-600 dark:text-orange-400 hover:underline leading-tight"
              >
                <span>Pick in details →</span>
              </Link>
            )}
          </div>
        </td>
      ) : (
        /* 3. Memo / Invoice */
        <td className="py-3 px-2 sm:px-3 align-top">
          <div className="space-y-1">
            <span className="tabular-nums font-bold px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 inline-block font-mono text-[11px]">
              {order.memoCode.replace(/^MEMO-?/i, '')}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate max-w-[120px] font-medium leading-tight">
              {order.resellerName}
            </span>
            {hasPersonalNote &&
              (onPreviewNote ? (
                <button
                  type="button"
                  onClick={() => onPreviewNote(order)}
                  className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-orange-500/15 hover:bg-orange-500/25 text-orange-700 dark:text-orange-300 border border-orange-500/35 transition-colors cursor-pointer shadow-2xs max-w-[130px]"
                  title={`Personal Note (Print Separately · Inside Parcel): ${order.personalNote}`}
                >
                  <Feather className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">Personal Note</span>
                </button>
              ) : (
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-orange-500/10 text-orange-700 dark:text-orange-300 border border-orange-500/25 select-none max-w-[130px]"
                  title={`Personal Note (Print Separately · Inside Parcel): ${order.personalNote}`}
                >
                  <Feather className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">Personal Note</span>
                </span>
              ))}
            {hasCourierNote && (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25 select-none max-w-[130px]"
                  title={`Courier Note (Invoice & Rider): ${order.courierNote}`}
                >
                  <Truck className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">Courier Note</span>
                </span>
              </div>
            )}
          </div>
        </td>
      )}

      {/* 5. Bin Location & Staff Handled */}
      <td className="py-3 px-2 sm:px-3 align-top">
        <div className="space-y-1 max-w-[165px]">
          <div className="flex items-center gap-1.5 flex-wrap">
            {order.bin ? (
              <span className="inline-flex items-center font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25 select-none">
                {order.bin}
              </span>
            ) : (
              <span className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-navy-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-white/10 select-none">
                No Bin
              </span>
            )}
          </div>

          {(order.pickedByStaffName || order.packedByStaffName || order.dispatchedByStaffName) ? (
            <div className="space-y-0.5 text-[10px] leading-tight">
              {order.pickedByStaffName && (
                <div className="truncate text-amber-700 dark:text-amber-300 font-semibold" title={`Picked by ${order.pickedByStaffName}`}>
                  <span className="text-slate-400 font-medium">Pick:</span> {order.pickedByStaffName}
                </div>
              )}
              {order.packedByStaffName && (
                <div className="truncate text-indigo-700 dark:text-indigo-300 font-semibold" title={`Packed by ${order.packedByStaffName}`}>
                  <span className="text-slate-400 font-medium">Pack:</span> {order.packedByStaffName}
                </div>
              )}
              {order.dispatchedByStaffName && (
                <div className="truncate text-emerald-700 dark:text-emerald-300 font-semibold" title={`Handed over by ${order.dispatchedByStaffName}`}>
                  <span className="text-slate-400 font-medium">Handover:</span> {order.dispatchedByStaffName}
                </div>
              )}
            </div>
          ) : lastHandlerSummary ? (
            <div
              className="text-[10px] text-slate-500 dark:text-slate-400 truncate leading-tight"
              title={lastHandlerSummary}
            >
              {lastHandlerSummary}
            </div>
          ) : null}
        </div>
      </td>

      {/* 6. Courier */}
      <td className="py-3 px-2 sm:px-3 align-top">
        <div className="space-y-1">
          <select
            value={order.courier}
            onChange={(e) => onInlineCourierChange(order.id, e.target.value as CourierPartner)}
            disabled={order.stage === 'CANCELLED' || Boolean(order.isCourierBooked)}
            title={order.isCourierBooked ? 'Courier already booked' : 'Change Courier Partner'}
            aria-label="Change Courier Partner"
            className="text-xs font-bold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-navy-950 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-white/15 hover:border-orange-500/60 focus:outline-none focus:border-orange-500 cursor-pointer shadow-2xs disabled:opacity-75 disabled:cursor-not-allowed"
          >
            <option value="">Unassigned</option>
            <option value="Steadfast">Steadfast</option>
            <option value="Pathao">Pathao</option>
            <option value="RedX">RedX</option>
          </select>

          {order.trackingCode && (
            <div className="text-[10px] font-mono font-bold text-amber-600 dark:text-amber-400 block truncate max-w-[110px]">
              {order.trackingCode}
            </div>
          )}
        </div>
      </td>

      {/* 6. Stage / Status (Pure informative badge) */}
      <td className="py-3 px-2 sm:px-3 align-top whitespace-nowrap">
        <div className="space-y-0.5">
          <span
            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border whitespace-nowrap inline-flex items-center gap-1 leading-none select-none ${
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

          {order.stage === 'WAITING' && (
            <p
              className="text-[10px] text-amber-700 dark:text-amber-300 font-medium truncate max-w-[130px] leading-tight block pt-0.5"
              title={order.holdReason || 'Awaiting merchant stock delivery'}
            >
              {order.holdReason || 'Awaiting merchant stock delivery'}
            </p>
          )}
        </div>
      </td>

      {/* 9. Actions */}
      <td className="py-3 px-2 sm:px-3 align-top text-right whitespace-nowrap">
        <div className="inline-flex items-center justify-end gap-1.5">
          <div className="relative inline-block text-left" ref={menuRef}>
          <button
            type="button"
            onClick={handleToggleMenu}
            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-xs font-bold text-navy-900 dark:text-slate-100 border border-slate-300 dark:border-white/15 inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
          >
            <span>Actions</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                isMenuOpen
                  ? 'rotate-180 text-orange-600 dark:text-orange-400'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            />
          </button>

          {isMenuOpen &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={portalRef}
                style={menuStyle}
                className="w-56 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-2xl py-1 text-left font-sans text-xs"
              >
                {/* Option 1: View Order Details */}
                <button
                  type="button"
                  onClick={handleView}
                  className="w-full px-3 py-2 text-left text-navy-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-navy-800 flex items-center gap-2 transition-colors cursor-pointer font-semibold"
                >
                  <Eye className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
                  <span>View Order Details</span>
                </button>

                {isPickTab ? (
                  /* Pick Tab Print Option: Print Order ID & SKU Label ONLY (no Memo/Personal Note) */
                  onPrintOrderSkuLabel && (
                    <button
                      type="button"
                      onClick={handlePrintOrderSkuLabel}
                      className="w-full px-3 py-2 text-left text-navy-900 dark:text-slate-100 hover:bg-orange-50 dark:hover:bg-orange-950/30 flex items-center gap-2 transition-colors cursor-pointer font-semibold"
                    >
                      <Barcode className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
                      <span>Print Order ID &amp; SKU</span>
                    </button>
                  )
                ) : (
                  <>
                    {/* Option 2: Print Memo */}
                    <button
                      type="button"
                      onClick={handlePrintMemo}
                      className="w-full px-3 py-2 text-left text-navy-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-navy-800 flex items-center gap-2 transition-colors cursor-pointer font-semibold"
                    >
                      <Printer className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span>Print Memo Invoice</span>
                    </button>

                    {/* Option 3: Print Separate Personal Note Card (ONLY if customer provided one) */}
                    {onPreviewNote && hasPersonalNote && (
                      <button
                        type="button"
                        onClick={handlePrintNote}
                        className="w-full px-3 py-2 text-left text-navy-900 dark:text-slate-100 hover:bg-orange-50 dark:hover:bg-orange-950/30 flex items-center justify-between gap-2 transition-colors cursor-pointer font-semibold"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Feather className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
                          <span className="truncate">Print Personal Note</span>
                        </span>
                        <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded-full bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-500/30 shrink-0">
                          Separate
                        </span>
                      </button>
                    )}
                  </>
                )}

                <div className="border-t border-slate-100 dark:border-white/10 my-1" />

                {/* Stage-Scoped Pipeline Transitions */}
                {order.stage === 'PICK' && (
                  <>
                    {isPickTab && !pickProgress.canMoveToPack ? (
                      <>
                        <button
                          type="button"
                          onClick={handleView}
                          className="w-full px-3 py-2 text-left text-orange-700 dark:text-orange-300 bg-orange-50/70 dark:bg-orange-950/30 hover:bg-orange-100 dark:hover:bg-orange-950/50 font-bold flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <ClipboardList className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
                          <span>Pick Items (Details)</span>
                        </button>
                        <button
                          type="button"
                          disabled
                          title={`Pick all items in Order Details first (${pickProgress.pickedItems}/${pickProgress.totalItems} picked)`}
                          className="w-full px-3 py-2 text-left text-slate-400 dark:text-slate-500 font-semibold flex items-start gap-2 cursor-not-allowed opacity-65"
                        >
                          <PackageCheck className="w-4 h-4 shrink-0 mt-0.5" />
                          <span className="leading-tight">
                            <span className="block">Mark Picked → Move to Pack</span>
                            <span className="block text-[10px] font-medium text-amber-600 dark:text-amber-400">
                              Pick all items first ({pickProgress.pickedItems}/{pickProgress.totalItems})
                            </span>
                          </span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          onMarkPicked(order);
                        }}
                        className="w-full px-3 py-2 text-left text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <PackageCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span>Mark Picked → Move to Pack</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        onMarkWaiting(order);
                      }}
                      className="w-full px-3 py-2 text-left text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>Put on Hold</span>
                    </button>
                  </>
                )}

                {order.stage === 'WAITING' && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onResumePick(order);
                    }}
                    className="w-full px-3 py-2 text-left text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>Resume to Pick List</span>
                  </button>
                )}

                {order.stage === 'PACK' && (
                  <>
                    {!order.isCourierBooked ? (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          onBookCourier(order);
                        }}
                        className="w-full px-3 py-2 text-left text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <Truck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>Book Courier</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          onPrintAndPack(order);
                        }}
                        className="w-full px-3 py-2 text-left text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <Printer className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>Print 4x6&quot; Memo &amp; Move to Dispatch</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        onMarkWaiting(order);
                      }}
                      className="w-full px-3 py-2 text-left text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>Put on Hold</span>
                    </button>
                  </>
                )}

                {order.stage === 'DISPATCH' && !order.isCourierBooked && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onBookCourier(order);
                    }}
                    className="w-full px-3 py-2 text-left text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <Truck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Book Courier</span>
                  </button>
                )}

                {order.stage === 'DISPATCH' && order.isCourierBooked && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onConfirmHandover(order);
                    }}
                    className="w-full px-3 py-2 text-left text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Confirm Handover</span>
                  </button>
                )}

                {/* Cancel Order */}
                {order.stage !== 'CANCELLED' && order.stage !== 'HANDED_OVER' && (
                  <div className="border-t border-slate-100 dark:border-white/10 my-1 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        onCancelOrder(order);
                      }}
                      className="w-full px-3 py-2 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 transition-colors cursor-pointer font-semibold"
                    >
                      <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      <span>Cancel Order</span>
                    </button>
                  </div>
                )}
              </div>,
              document.body
            )}
          </div>
        </div>
      </td>
    </tr>
  );
}
