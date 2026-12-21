'use client';

import React, { useState, useEffect } from 'react';
import { CheckCircle2, Feather, Loader2, ShieldAlert, Truck, UserCog } from 'lucide-react';
import { Modal } from '@/components/admin/AdminModal';
import {
  MemoPrintFormat,
  getSavedMemoPrintFormat,
  saveMemoPrintFormat,
} from '@/lib/printUtils';
import { MemoFormatSelector } from '@/features/shared/thermal-print/MemoFormatSelector';
import {
  CourierPartner,
  PendingConfirmationAction,
  WarehousePipelineOrder,
  getOrderPickProgress,
} from '../../types';
import { HOLD_REASON_PRESETS } from '../../mockData';
import type { StaffProfileDto } from '@fulfillio/contracts';

interface ActionConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  pendingAction: PendingConfirmationAction | null;
  staffOptions?: StaffProfileDto[];
  onPreviewNote?: (order: WarehousePipelineOrder) => void;
  onConfirm: (
    action: PendingConfirmationAction,
    holdReason?: string,
    courierOverride?: 'KEEP_ORDER_COURIER' | CourierPartner,
    selectedStaffId?: string | null,
    memoFormat?: MemoPrintFormat
  ) => void | Promise<void>;
}

const CANCEL_REASON_PRESETS = [
  'Customer requested cancellation',
  'Duplicate order',
  'Customer unreachable / unverified address',
  'Merchant requested cancellation',
  'Out of stock / damaged unit',
];

export function ActionConfirmModal({
  isOpen,
  onClose,
  pendingAction,
  staffOptions = [],
  onPreviewNote,
  onConfirm,
}: ActionConfirmModalProps) {
  const [holdReasonInput, setHoldReasonInput] = useState<string>(HOLD_REASON_PRESETS[0]);
  const [cancelReasonInput, setCancelReasonInput] = useState<string>(CANCEL_REASON_PRESETS[0]);
  const [assignNoteInput, setAssignNoteInput] = useState<string>('');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [courierOverride, setCourierOverride] = useState<'KEEP_ORDER_COURIER' | CourierPartner>(
    'KEEP_ORDER_COURIER'
  );
  const [memoFormat, setMemoFormat] = useState<MemoPrintFormat>(() => getSavedMemoPrintFormat());
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setIsSubmitting(false);
    if (pendingAction?.type === 'PRINT_AND_PACK') {
      setMemoFormat(getSavedMemoPrintFormat());
    }
    if (pendingAction?.type === 'MARK_WAITING') {
      setHoldReasonInput(HOLD_REASON_PRESETS[0]);
    }
    if (pendingAction?.type === 'CANCEL_ORDER') {
      setCancelReasonInput(CANCEL_REASON_PRESETS[0]);
    }
    if (pendingAction?.type === 'BOOK_COURIER') {
      setCourierOverride(
        pendingAction.orders.length === 1
          ? pendingAction.orders[0].courier || 'Steadfast'
          : 'KEEP_ORDER_COURIER'
      );
    }
    if (pendingAction?.type === 'ASSIGN_STAFF') {
      const initial =
        pendingAction.initialStaffId !== undefined
          ? pendingAction.initialStaffId || ''
          : pendingAction.orders.length === 1
          ? pendingAction.orders[0].assignedStaffId || ''
          : '';
      setSelectedStaffId(initial);
      setAssignNoteInput('');
    }
  }, [pendingAction]);

  if (!pendingAction) return null;

  const getTitle = () => {
    switch (pendingAction.type) {
      case 'MARK_PICKED':
        return 'Confirm Pick & Move to Pack';
      case 'MARK_WAITING':
        return 'Confirm Put On Hold (Not Found in Bin)';
      case 'RESUME_PICK':
        return 'Confirm Resume to Pick List';
      case 'PRINT_AND_PACK':
        return memoFormat === 'POS_80MM'
          ? 'Confirm 80mm POS Receipt Print & Move to Dispatch'
          : 'Confirm 4x6" Memo Print & Move to Dispatch';
      case 'BOOK_COURIER':
        return 'Confirm Courier Order Booking';
      case 'CONFIRM_HANDOVER':
        return 'Confirm Courier Rider Handover';
      case 'CANCEL_ORDER':
        return 'Confirm Order Cancellation & Stock Return';
      case 'ASSIGN_STAFF':
        return 'Assign Warehouse Staff to Order(s)';
    }
  };

  const getConfirmLabel = () => {
    switch (pendingAction.type) {
      case 'MARK_PICKED':
        return 'Confirm & Move to Pack';
      case 'MARK_WAITING':
        return 'Confirm Put On Hold';
      case 'RESUME_PICK':
        return 'Confirm Resume Pick';
      case 'PRINT_AND_PACK':
        return memoFormat === 'POS_80MM'
          ? 'Print 80mm Receipt & Move to Dispatch'
          : 'Print 4x6" Memo & Move to Dispatch';
      case 'BOOK_COURIER':
        return 'Confirm & Book Courier';
      case 'CONFIRM_HANDOVER':
        return 'Confirm Handover';
      case 'CANCEL_ORDER':
        return 'Confirm Cancellation';
      case 'ASSIGN_STAFF':
        return 'Confirm Assignment';
    }
  };

  const handleProceed = async () => {
    if (isSubmitting) return;
    const reasonToPass =
      pendingAction.type === 'CANCEL_ORDER'
        ? cancelReasonInput
        : pendingAction.type === 'ASSIGN_STAFF'
        ? assignNoteInput
        : holdReasonInput;
    try {
      setIsSubmitting(true);
      await onConfirm(
        pendingAction,
        reasonToPass,
        courierOverride,
        pendingAction.type === 'ASSIGN_STAFF' ? selectedStaffId || null : undefined,
        pendingAction.type === 'PRINT_AND_PACK' ? memoFormat : undefined
      );
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeStaffOptions = staffOptions.filter((s) => s.isActive !== false);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={getTitle()}
      subtitle={`Please verify the ${pendingAction.orders.length} selected order(s) before proceeding.`}
      size="md"
    >
      <div className="space-y-4 text-xs">
        {/* Action Summary Banner */}
        <div
          className={`rounded-xl border p-3.5 flex items-start gap-3 ${
            pendingAction.type === 'CANCEL_ORDER'
              ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-500/40 text-rose-800 dark:text-rose-200'
              : pendingAction.type === 'MARK_WAITING'
              ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-500/40 text-amber-800 dark:text-amber-200'
              : 'bg-emerald-50 dark:bg-emerald-950/25 border-emerald-500/35 text-navy-800 dark:text-slate-100'
          }`}
        >
          {pendingAction.type === 'ASSIGN_STAFF' ? (
            <UserCog className="w-5 h-5 shrink-0 mt-0.5 text-orange-600 dark:text-orange-400" />
          ) : (
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-orange-600 dark:text-orange-400" />
          )}
          <div className="space-y-1">
            <div className="font-bold text-navy-800 dark:text-white">
              {pendingAction.type === 'MARK_PICKED' &&
                `Move ${pendingAction.orders.length} order(s) from 1. Pick List to 2. Packing.`}
              {pendingAction.type === 'MARK_WAITING' &&
                `Place ${pendingAction.orders.length} order(s) into Waiting / Not Found in Bin status.`}
              {pendingAction.type === 'RESUME_PICK' &&
                `Return ${pendingAction.orders.length} waiting order(s) back to Ready to Pick.`}
              {pendingAction.type === 'PRINT_AND_PACK' &&
                (memoFormat === 'POS_80MM'
                  ? `Print ${pendingAction.orders.length} 80mm POS Receipt(s) and move to 3. Courier Dispatch.`
                  : `Print ${pendingAction.orders.length} 4x6" Thermal Memo(s) and move to 3. Courier Dispatch.`)}
              {pendingAction.type === 'BOOK_COURIER' &&
                (pendingAction.orders.some((o) => o.stage === 'PACK')
                  ? `Transmit ${pendingAction.orders.length} order(s) to Courier API, generate Tracking IDs, and unlock 4x6" Memo Printing in Packing.`
                  : `Transmit ${pendingAction.orders.length} order(s) to Courier API and generate Tracking IDs.`)}
              {pendingAction.type === 'CONFIRM_HANDOVER' &&
                `Confirm courier pickup rider handover for ${pendingAction.orders.length} parcel(s). They will leave the active warehouse pipeline and move to Dispatched & Delivery Tracker.`}
              {pendingAction.type === 'CANCEL_ORDER' &&
                `Cancel order(s) and move to Returns & Cancellations (Pending Restock) for manual warehouse bin restocking.`}
              {pendingAction.type === 'ASSIGN_STAFF' &&
                `Choose which staff member will manage ${pendingAction.orders.length} selected order(s) in the Worker Portal pipeline.`}
            </div>
          </div>
        </div>

        {/* Affected Orders List */}
        <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
          {pendingAction.orders.map((ord) => {
            const pickProgress =
              pendingAction.type === 'MARK_PICKED' ? getOrderPickProgress(ord) : null;
            return (
            <div
              key={ord.id}
              className="rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 p-2.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={
                    ord.productImage ||
                    'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&w=150&q=80'
                  }
                  alt={ord.productTitle}
                  className="h-9 w-9 rounded-lg object-cover border border-slate-200 dark:border-white/10 shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="tabular-nums font-extrabold text-navy-800 dark:text-white">{ord.id}</span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 tabular-nums text-[11px] font-bold">
                      Bin: {ord.bin}
                    </span>
                    {pickProgress && (
                      <span className="px-1.5 py-0.5 rounded bg-orange-500/10 text-orange-700 dark:text-orange-300 border border-orange-500/25 tabular-nums text-[10px] font-bold">
                        {pickProgress.allPicked
                          ? `All ${pickProgress.totalItems} Picked`
                          : pickProgress.isSingleItem
                          ? '1 Item · Auto-Picked'
                          : `${pickProgress.pickedItems}/${pickProgress.totalItems} Picked`}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-200 truncate">{ord.productTitle}</div>
                  <div className="text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                    {pendingAction.type === 'MARK_PICKED'
                      ? `${ord.sku} · Qty: ${ord.qty} · ${ord.merchantName}`
                      : `${ord.sku} · Qty: ${ord.qty} · Customer: ${ord.customerName}`}
                  </div>
                  {pendingAction.type === 'PRINT_AND_PACK' &&
                    (ord.trackingCode || ord.consignmentId) && (
                      <div className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-300 max-w-full">
                        <Truck className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          Booked{ord.trackingCode ? ` · TRK: ${ord.trackingCode}` : ''}
                          {ord.consignmentId ? ` · CN: ${ord.consignmentId}` : ''}
                        </span>
                      </div>
                    )}
                  {pendingAction.type === 'PRINT_AND_PACK' &&
                    ord.personalNote &&
                    ord.personalNote.trim() && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-orange-500/10 border border-orange-500/25 text-[10px] font-semibold text-orange-700 dark:text-orange-300 max-w-full">
                          <Feather className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            Personal Note (Print Separately): {ord.personalNote}
                          </span>
                        </div>
                        {onPreviewNote && (
                          <button
                            type="button"
                            onClick={() => onPreviewNote(ord)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-600 hover:bg-orange-500 text-white text-[10px] font-bold transition-colors cursor-pointer shrink-0"
                          >
                            <Feather className="w-2.5 h-2.5" />
                            <span>Print Note</span>
                          </button>
                        )}
                      </div>
                    )}
                  {pendingAction.type === 'PRINT_AND_PACK' &&
                    ord.courierNote &&
                    ord.courierNote.trim() && (
                      <div className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-sky-500/10 border border-sky-500/25 text-[10px] font-semibold text-sky-700 dark:text-sky-300 max-w-full">
                        <Truck className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          Courier Note (On Invoice): {ord.courierNote}
                        </span>
                      </div>
                    )}
                </div>
              </div>
              <div className="text-right shrink-0">
                {pendingAction.type !== 'MARK_PICKED' && (
                  <span className="tabular-nums font-bold text-orange-600 dark:text-orange-400 block">
                    ৳ {ord.codAmount.toLocaleString()}
                  </span>
                )}
                <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">{ord.courier || 'Unassigned'}</span>
              </div>
            </div>
            );
          })}
        </div>

        {/* Extra Input: Assign Staff Selector */}
        {pendingAction.type === 'ASSIGN_STAFF' && (
          <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-white/10">
            <div>
              <label className="block font-bold text-navy-900 dark:text-white mb-1">
                Assign Staff Member:
              </label>
              <select
                value={selectedStaffId}
                onChange={(e) => setSelectedStaffId(e.target.value)}
                className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-3 py-2.5 text-navy-800 dark:text-white font-bold focus:outline-none focus:border-orange-500 cursor-pointer"
              >
                <option value="">Unassigned (Remove Staff Assignment)</option>
                {activeStaffOptions.map((stf) => (
                  <option key={stf.id} value={stf.id}>
                    {stf.staffCode} — {stf.name} ({stf.designation || 'Operator'} · {stf.assignedStation || 'Floor'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Assignment Note (Optional):
              </label>
              <input
                type="text"
                value={assignNoteInput}
                onChange={(e) => setAssignNoteInput(e.target.value)}
                placeholder="e.g. Priority dispatch before 4 PM rider pickup"
                className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-3 py-2 text-navy-800 dark:text-white focus:outline-none focus:border-orange-500"
              />
            </div>
          </div>
        )}

        {/* Extra Input: Cancel Reason */}
        {pendingAction.type === 'CANCEL_ORDER' && (
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
            <label className="block font-bold text-rose-700 dark:text-rose-300">
              Cancellation Reason (Saved to Database &amp; Shown on Returns/Cancel Page):
            </label>
            <select
              value={
                CANCEL_REASON_PRESETS.includes(cancelReasonInput)
                  ? cancelReasonInput
                  : '__CUSTOM__'
              }
              onChange={(e) => {
                if (e.target.value !== '__CUSTOM__') {
                  setCancelReasonInput(e.target.value);
                }
              }}
              className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-3 py-2 text-navy-800 dark:text-white focus:outline-none focus:border-rose-500"
            >
              {CANCEL_REASON_PRESETS.map((preset) => (
                <option key={preset} value={preset}>
                  {preset}
                </option>
              ))}
              <option value="__CUSTOM__">Custom reason...</option>
            </select>
            <input
              type="text"
              value={cancelReasonInput}
              onChange={(e) => setCancelReasonInput(e.target.value)}
              placeholder="Enter cancellation reason..."
              className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-3 py-2 text-navy-800 dark:text-white focus:outline-none focus:border-rose-500"
            />
          </div>
        )}

        {/* Extra Input: Hold Reason */}
        {pendingAction.type === 'MARK_WAITING' && (
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
            <label className="block font-bold text-amber-700 dark:text-amber-300">
              Select or Enter Reason Item Could Not Be Picked from Bin:
            </label>
            <select
              value={
                HOLD_REASON_PRESETS.includes(holdReasonInput) ? holdReasonInput : '__CUSTOM__'
              }
              onChange={(e) => {
                if (e.target.value !== '__CUSTOM__') {
                  setHoldReasonInput(e.target.value);
                }
              }}
              className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-3 py-2 text-navy-800 dark:text-white focus:outline-none focus:border-amber-500"
            >
              {HOLD_REASON_PRESETS.map((preset) => (
                <option key={preset} value={preset}>
                  {preset}
                </option>
              ))}
              <option value="__CUSTOM__">Custom reason...</option>
            </select>
            <input
              type="text"
              value={holdReasonInput}
              onChange={(e) => setHoldReasonInput(e.target.value)}
              placeholder="Describe why the item was not found in the bin..."
              className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-3 py-2 text-navy-800 dark:text-white focus:outline-none focus:border-amber-500"
            />
          </div>
        )}

        {/* Extra Input: Courier Override */}
        {pendingAction.type === 'BOOK_COURIER' && (
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
            <label className="block font-bold text-sky-700 dark:text-sky-300">
              Courier Partner (Change here if merchant&apos;s default courier has an issue):
            </label>
            <select
              value={courierOverride}
              onChange={(e) =>
                setCourierOverride(e.target.value as 'KEEP_ORDER_COURIER' | CourierPartner)
              }
              className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-3 py-2.5 text-navy-800 dark:text-white font-bold focus:outline-none focus:border-orange-500"
            >
              {pendingAction.orders.length > 1 && (
                <option value="KEEP_ORDER_COURIER">
                  Keep Each Order&apos;s Assigned Courier
                </option>
              )}
              <option value="Steadfast">Steadfast Courier</option>
              <option value="Pathao">Pathao Courier</option>
              <option value="RedX">RedX Logistics</option>
            </select>
          </div>
        )}

        {/* Extra Input: Print Paper Format */}
        {pendingAction.type === 'PRINT_AND_PACK' && (
          <div className="rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-navy-900 dark:text-white">
                  Print Paper Format
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {memoFormat === 'POS_80MM'
                    ? '80mm POS Receipt Roll selected for thermal printing'
                    : '4x6" Thermal Label selected for thermal printing'}
                </div>
              </div>
              <MemoFormatSelector
                value={memoFormat}
                onChange={(fmt) => {
                  setMemoFormat(fmt);
                  saveMemoPrintFormat(fmt);
                }}
                size="md"
              />
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleProceed}
            disabled={isSubmitting}
            className={`px-4 py-2 rounded-xl font-bold text-white flex items-center gap-1.5 shadow-lg cursor-pointer disabled:opacity-60 ${
              pendingAction.type === 'CANCEL_ORDER'
                ? 'bg-rose-600 hover:bg-rose-500'
                : pendingAction.type === 'MARK_WAITING'
                ? 'bg-amber-600 hover:bg-amber-500'
                : 'bg-orange-600 hover:bg-orange-700'
            }`}
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            <span>{isSubmitting ? 'Processing...' : getConfirmLabel()}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
