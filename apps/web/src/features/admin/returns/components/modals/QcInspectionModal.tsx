'use client';

import React from 'react';
import { X, CheckCircle2, ShieldAlert } from 'lucide-react';
import { WarehouseReturnRecord } from '../../types';

export interface QcItemDecisionPayload {
  variantId: string;
  restockQty: number;
  damagedQty: number;
  notes?: string;
}

interface QcInspectionModalProps {
  modalState: {
    mode: 'RESTOCK' | 'UNSELLABLE';
    item: WarehouseReturnRecord;
    selectedBin: string;
    note: string;
  } | null;
  availableBins: string[];
  currentLiveStock: number;
  onClose: () => void;
  onConfirm: (
    decisions: QcItemDecisionPayload[],
    bin: string,
    note: string
  ) => void;
}

export function QcInspectionModal({
  modalState,
  availableBins,
  currentLiveStock,
  onClose,
  onConfirm,
}: QcInspectionModalProps) {
  const [bin, setBin] = React.useState(modalState?.selectedBin || 'A-01-01');
  const [note, setNote] = React.useState(modalState?.note || '');
  const [perItemQty, setPerItemQty] = React.useState<
    Array<{ variantId: string; title: string; sku: string; maxQty: number; restockQty: number; damagedQty: number }>
  >([]);

  React.useEffect(() => {
    if (modalState) {
      setBin(modalState.selectedBin || 'A-01-01');
      setNote(modalState.note);
      const validItems = (modalState.item.items || []).filter((it) => Boolean(it.variantId));
      setPerItemQty(
        validItems.map((it) => ({
          variantId: String(it.variantId),
          title: it.title || 'Returned Item',
          sku: it.sku || 'SKU-N/A',
          maxQty: Math.max(1, Number(it.qty) || 1),
          restockQty: modalState.mode === 'RESTOCK' ? Math.max(1, Number(it.qty) || 1) : 0,
          damagedQty: modalState.mode === 'UNSELLABLE' ? Math.max(1, Number(it.qty) || 1) : 0,
        }))
      );
    }
  }, [modalState]);

  if (!modalState) return null;

  const { mode, item } = modalState;
  const totalRestock = perItemQty.reduce((s, r) => s + r.restockQty, 0);
  const totalUnsellable = perItemQty.reduce((s, r) => s + r.damagedQty, 0);
  const nextStock = currentLiveStock + totalRestock;
  const cleanOrderId = (item.externalOrderId || item.orderId || '').replace(/^#/, '').trim();

  const updateRowRestock = (idx: number, val: number) => {
    setPerItemQty((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const clampedRestock = Math.max(0, Math.min(row.maxQty, Math.round(val || 0)));
        return {
          ...row,
          restockQty: clampedRestock,
          damagedQty: row.maxQty - clampedRestock,
        };
      })
    );
  };

  const handleConfirm = () => {
    const decisions: QcItemDecisionPayload[] = perItemQty.map((row) => ({
      variantId: row.variantId,
      restockQty: row.restockQty,
      damagedQty: row.damagedQty,
      notes: note.trim() || undefined,
    }));
    onConfirm(decisions, bin, note);
  };

  return (
    <div className="fixed inset-0 z-50 bg-navy-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-200">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center border ${
                mode === 'RESTOCK'
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                  : 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-400'
              }`}
            >
              {mode === 'RESTOCK' ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <ShieldAlert className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-navy-800 dark:text-white">
                {mode === 'RESTOCK'
                  ? 'Restock to Sellable Stock'
                  : 'Mark as Unsellable (Damaged — Do Not Restock)'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Order #{cleanOrderId} · {item.returnCourier || item.courier}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-600 dark:text-slate-300 hover:text-navy-800 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs space-y-2">
          <div className="flex justify-between">
            <span className="text-slate-600 dark:text-slate-300">Order ID:</span>
            <span className="font-mono font-bold text-orange-600 dark:text-orange-400">#{cleanOrderId}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600 dark:text-slate-300">Merchant:</span>
            <span className="text-navy-800 dark:text-slate-100">{item.merchantName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600 dark:text-slate-300">Return Reason:</span>
            <span className="text-slate-700 dark:text-slate-200 max-w-[240px] text-right truncate">
              {item.returnReason}
            </span>
          </div>
        </div>

        {/* Per-item disposition split (supports partial restock vs unsellable) */}
        {perItemQty.length > 0 && (
          <div className="space-y-2 text-xs">
            <div className="font-bold text-slate-700 dark:text-slate-200">
              Item Condition Split (Total {item.qty} pcs)
            </div>
            <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
              {perItemQty.map((row, idx) => (
                <div
                  key={`${row.variantId}-${idx}`}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-navy-800 dark:text-white truncate">{row.title}</div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {row.sku} · Qty: {row.maxQty}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                      Restock:
                      <input
                        type="number"
                        min={0}
                        max={row.maxQty}
                        value={row.restockQty}
                        onChange={(e) => updateRowRestock(idx, Number(e.target.value))}
                        className="ml-1 w-14 px-2 py-1 rounded-lg bg-white dark:bg-navy-900 border border-slate-300 dark:border-white/15 text-navy-900 dark:text-white text-center font-bold"
                      />
                    </label>
                    <span className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                      Unsellable: {row.damagedQty}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {totalRestock > 0 ? (
          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Target Restock Warehouse Bin *
              </label>
              <select
                value={bin}
                onChange={(e) => setBin(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-orange-700 dark:text-orange-300 tabular-nums font-bold"
              >
                {availableBins.map((b) => (
                  <option key={b} value={b}>
                    Bin {b}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between tabular-nums">
              <span className="text-xs text-emerald-700 dark:text-emerald-300 font-sans">
                Sellable Stock Added:
              </span>
              <span className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                {currentLiveStock} → {nextStock} (+{totalRestock} pcs Restocked)
              </span>
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
            This parcel ({totalUnsellable || item.qty} pcs) will be marked as{' '}
            <strong>UNSELLABLE</strong> due to damage. It cannot be sold again and sellable inventory will{' '}
            <strong>NOT</strong> be increased.
          </div>
        )}

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
            Inspector Notes / Justification
          </label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs text-navy-800 dark:text-white placeholder-slate-500 dark:placeholder-slate-400 focus:outline-none focus:border-orange-500"
            placeholder="Add quality inspection note..."
          />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={perItemQty.length === 0 || totalRestock + totalUnsellable <= 0}
            onClick={handleConfirm}
            className={`px-4 py-2 rounded-xl text-xs font-bold text-white shadow-lg cursor-pointer disabled:opacity-50 ${
              totalRestock > 0
                ? 'bg-orange-600 hover:bg-orange-700 shadow-orange-500/25'
                : 'bg-rose-600 hover:bg-rose-500 shadow-rose-600/25'
            }`}
          >
            {totalRestock > 0 && totalUnsellable > 0
              ? 'Confirm Partial Restock & Unsellable'
              : totalRestock > 0
              ? 'Confirm Restock to Stock'
              : 'Confirm Unsellable (Do Not Restock)'}
          </button>
        </div>
      </div>
    </div>
  );
}
