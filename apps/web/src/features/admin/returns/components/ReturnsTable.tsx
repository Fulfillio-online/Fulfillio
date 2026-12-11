'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Clock,
  Truck,
  CheckCircle2,
  ShieldAlert,
  MapPin,
  Sparkles,
  ExternalLink,
  PackageCheck,
} from 'lucide-react';
import { ReturnStatus, WarehouseReturnRecord } from '../types';

const COURIER_OPTIONS = ['STEADFAST', 'PATHAO', 'REDX', 'PAPERFLY', 'CUSTOM'] as const;

const TRANSIT_STATUS_OPTIONS: Array<{ value: ReturnStatus; label: string }> = [
  { value: 'COURIER_ASSIGNED', label: 'Courier Assigned' },
  { value: 'PICKUP_SCHEDULED', label: 'Pickup Scheduled' },
  { value: 'IN_RETURN_TRANSIT', label: 'In Return Transit' },
  { value: 'ARRIVED_AT_WAREHOUSE', label: 'Arrived at Warehouse' },
];

function formatSourceLabel(source?: string): string {
  const s = String(source || '').toUpperCase();
  if (s === 'API' || s === 'SUPPLYRO') return 'Supplyro / API';
  if (s === 'MERCHANT_PORTAL') return 'Merchant Portal';
  if (s === 'COURIER_RTO' || s === 'COURIER_WEBHOOK') return 'Courier RTO';
  return 'Warehouse Manual';
}

interface ReturnsTableProps {
  returns: WarehouseReturnRecord[];
  availableBins: string[];
  rowBinSelections: Record<string, string>;
  busyOrderId?: string | null;
  onBinSelectionChange: (returnId: string, bin: string) => void;
  onAssignCourier: (
    item: WarehouseReturnRecord,
    courier: string,
    trackingCode?: string
  ) => void;
  onUpdateTransitStatus: (
    item: WarehouseReturnRecord,
    nextStatus: ReturnStatus
  ) => void;
  onOpenQcModal: (item: WarehouseReturnRecord, mode: 'RESTOCK' | 'UNSELLABLE') => void;
  getLiveStock: (sku: string, fallback: number) => number;
}

export function ReturnsTable({
  returns,
  availableBins,
  rowBinSelections,
  busyOrderId = null,
  onBinSelectionChange,
  onAssignCourier,
  onUpdateTransitStatus,
  onOpenQcModal,
  getLiveStock,
}: ReturnsTableProps) {
  const [courierDrafts, setCourierDrafts] = useState<Record<string, string>>({});
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>({});
  const [editingCourierId, setEditingCourierId] = useState<string | null>(null);

  return (
    <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden shadow-xl">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[1180px]">
          <thead>
            <tr className="border-b border-slate-200 dark:border-white/10 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 bg-slate-50/60 dark:bg-navy-950/60">
              <th className="py-3.5 px-4">RTO ID &amp; Source</th>
              <th className="py-3.5 px-4">Order ID</th>
              <th className="py-3.5 px-4">Merchant</th>
              <th className="py-3.5 px-4">Return Courier &amp; Tracking</th>
              <th className="py-3.5 px-4">Target Restock Bin</th>
              <th className="py-3.5 px-4 text-center">Live Stock</th>
              <th className="py-3.5 px-4">Return Reason / QC Notes</th>
              <th className="py-3.5 px-4 text-center">Status &amp; Transit</th>
              <th className="py-3.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 dark:divide-white/10 text-sm">
            {returns.map((item) => {
              const liveStock = getLiveStock(item.fullSku, item.currentStockSnapshot);
              const selectedBin = rowBinSelections[item.id] || item.targetBin;
              const cleanOrderId = (item.orderId || item.id.replace(/^RTO-/, '') || '').replace(/^#/, '').trim();
              const displayOrderId = (item.externalOrderId || cleanOrderId).replace(/^#/, '').trim();
              const hasExternalOrderId = Boolean(
                item.externalOrderId && item.externalOrderId.replace(/^#/, '').trim() !== cleanOrderId
              );
              const isBusy = busyOrderId === cleanOrderId || busyOrderId === item.id;

              const defaultCourier = String(
                item.returnCourier || item.originalCourier || item.courier || 'STEADFAST'
              )
                .trim()
                .toUpperCase();
              const selectedCourier =
                courierDrafts[item.id] ||
                (COURIER_OPTIONS.includes(defaultCourier as any) ? defaultCourier : 'STEADFAST');
              const draftTracking =
                trackingDrafts[item.id] !== undefined
                  ? trackingDrafts[item.id]
                  : item.returnTrackingCode || '';

              const isFinalized =
                item.status === 'RESTOCKED' ||
                item.status === 'UNSELLABLE' ||
                item.status === 'PARTIAL_RESTOCKED';
              const isArrived = item.status === 'ARRIVED_AT_WAREHOUSE';
              const isTransit =
                item.status === 'COURIER_ASSIGNED' ||
                item.status === 'PICKUP_SCHEDULED' ||
                item.status === 'IN_RETURN_TRANSIT';
              const showCourierAssignForm =
                item.status === 'RETURN_REQUESTED' || editingCourierId === item.id;

              return (
                <tr key={item.id} className="hover:bg-slate-100/40 dark:hover:bg-navy-800/40 transition-colors">
                  {/* RTO ID & Source */}
                  <td className="py-3.5 px-4">
                    <span className="tabular-nums font-bold text-navy-800 dark:text-white block text-xs">
                      {item.id}
                    </span>
                    <span className="inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10">
                      {formatSourceLabel(item.source)}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-1">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>{item.receivedAt}</span>
                    </span>
                  </td>

                  {/* Order ID */}
                  <td className="py-3.5 px-4">
                    <Link
                      href={`/admin/orders/${encodeURIComponent(cleanOrderId)}`}
                      className="inline-flex items-center gap-1.5 font-mono font-bold text-orange-600 dark:text-orange-400 hover:underline"
                      title={`Check Order #${displayOrderId}`}
                    >
                      <span>#{displayOrderId}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </Link>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className="text-xs tabular-nums font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-navy-800 px-2 py-0.5 rounded border border-slate-200/80 dark:border-white/10">
                        Qty: {item.qty}
                      </span>
                      {hasExternalOrderId && (
                        <span
                          className="font-mono text-[11px] text-slate-500 dark:text-slate-400"
                          title={cleanOrderId}
                        >
                          Ref: #{cleanOrderId.slice(0, 8)}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Merchant */}
                  <td className="py-3.5 px-4">
                    <span className="tabular-nums text-xs font-bold text-orange-600 dark:text-orange-400 block">
                      {item.merchantCode}
                    </span>
                    <span className="text-xs text-slate-700 dark:text-slate-200">{item.merchantName}</span>
                  </td>

                  {/* Return Courier & Tracking */}
                  <td className="py-3.5 px-4">
                    {showCourierAssignForm ? (
                      <div className="space-y-1.5 min-w-[180px]">
                        <div className="flex items-center gap-1.5">
                          <select
                            value={selectedCourier}
                            onChange={(e) =>
                              setCourierDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            aria-label={`Select return courier for ${displayOrderId}`}
                            className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/15 text-xs font-semibold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
                          >
                            {COURIER_OPTIONS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              onAssignCourier(item, selectedCourier, draftTracking);
                              setEditingCourierId(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-[11px] font-bold text-white whitespace-nowrap cursor-pointer"
                          >
                            {isBusy ? 'Saving...' : 'Assign'}
                          </button>
                        </div>
                        <input
                          type="text"
                          value={draftTracking}
                          onChange={(e) =>
                            setTrackingDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder="Return tracking (optional)"
                          className="w-full px-2 py-1 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-[11px] text-navy-900 dark:text-white placeholder-slate-400"
                        />
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-center gap-1.5">
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100">
                            <Truck className="w-3 h-3 text-orange-600 dark:text-orange-400" />
                            <span>{item.returnCourier || item.courier}</span>
                          </div>
                          {isTransit && (
                            <button
                              type="button"
                              onClick={() => setEditingCourierId(item.id)}
                              className="text-[11px] font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                            >
                              Change
                            </button>
                          )}
                        </div>
                        <div className="tabular-nums text-xs text-slate-600 dark:text-slate-300 mt-1 block">
                          {item.returnTrackingCode || item.trackingCode}
                        </div>
                        {item.courierStatus && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                            {item.courierStatus}
                          </div>
                        )}
                      </div>
                    )}
                  </td>

                  {/* Target Restock Bin */}
                  <td className="py-3.5 px-4">
                    {isArrived ? (
                      <select
                        value={selectedBin}
                        onChange={(e) => onBinSelectionChange(item.id, e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs tabular-nums text-orange-700 dark:text-orange-300 focus:outline-none focus:border-orange-500"
                      >
                        {availableBins.map((bin) => (
                          <option key={bin} value={bin}>
                            Bin {bin}
                          </option>
                        ))}
                      </select>
                    ) : item.status === 'UNSELLABLE' ? (
                      <span className="px-2.5 py-1 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-700 dark:text-rose-300 font-semibold inline-block">
                        Not Restocked
                      </span>
                    ) : isFinalized ? (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs tabular-nums text-slate-700 dark:text-slate-200 inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-orange-600 dark:text-orange-400" />
                        <span>Bin {item.restockedBin || item.targetBin}</span>
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>

                  {/* Live Stock */}
                  <td className="py-3.5 px-4 text-center tabular-nums font-bold text-navy-800 dark:text-white">
                    {liveStock} pcs
                  </td>

                  {/* Return Reason / Inspector Notes */}
                  <td className="py-3.5 px-4 max-w-xs">
                    <p className="text-xs text-slate-700 dark:text-slate-200 line-clamp-2">{item.returnReason}</p>
                    {item.inspectorNote && (
                      <p className="text-xs text-orange-600 dark:text-orange-400 mt-1 italic line-clamp-2">
                        QC: {item.inspectorNote}
                      </p>
                    )}
                  </td>

                  {/* Status & Courier Transit */}
                  <td className="py-3.5 px-4 text-center">
                    <div className="flex flex-col items-center gap-1.5">
                      {item.status === 'RETURN_REQUESTED' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                          RETURN REQUESTED
                        </span>
                      )}
                      {item.status === 'COURIER_ASSIGNED' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">
                          COURIER ASSIGNED
                        </span>
                      )}
                      {item.status === 'PICKUP_SCHEDULED' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30">
                          PICKUP SCHEDULED
                        </span>
                      )}
                      {item.status === 'IN_RETURN_TRANSIT' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30">
                          <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
                          IN RETURN TRANSIT
                        </span>
                      )}
                      {item.status === 'ARRIVED_AT_WAREHOUSE' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-500/30">
                          <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />
                          ARRIVED AT WAREHOUSE
                        </span>
                      )}
                      {item.status === 'RESTOCKED' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          RESTOCKED
                        </span>
                      )}
                      {item.status === 'UNSELLABLE' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30">
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                          UNSELLABLE
                        </span>
                      )}
                      {item.status === 'PARTIAL_RESTOCKED' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/30">
                          RESTOCKED ({item.restockedQty || 0}) / UNSELLABLE ({item.unsellableQty || 0})
                        </span>
                      )}

                      {isTransit && (
                        <select
                          value={item.status}
                          disabled={isBusy}
                          onChange={(e) =>
                            onUpdateTransitStatus(item, e.target.value as ReturnStatus)
                          }
                          aria-label={`Update return transit status for ${displayOrderId}`}
                          className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/15 text-[11px] font-semibold text-navy-800 dark:text-slate-100 focus:outline-none focus:border-orange-500 cursor-pointer"
                        >
                          {TRANSIT_STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </td>

                  {/* Action Buttons */}
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {isTransit && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onUpdateTransitStatus(item, 'ARRIVED_AT_WAREHOUSE')}
                          className="px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-xs font-bold text-white shadow-sm inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          <span>Mark Arrived</span>
                        </button>
                      )}
                      {isArrived && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onOpenQcModal(item, 'RESTOCK')}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white shadow-sm flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Restock to Stock</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onOpenQcModal(item, 'UNSELLABLE')}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Unsellable
                          </button>
                        </>
                      )}
                      <Link
                        href={`/admin/orders/${encodeURIComponent(cleanOrderId)}`}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1 border border-slate-200/80 dark:border-white/10 transition-colors whitespace-nowrap"
                        title="View Order Details"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>View</span>
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}

            {returns.length === 0 && (
              <tr>
                <td colSpan={9} className="py-12 text-center text-slate-600 dark:text-slate-300">
                  No return parcels match your search or filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
