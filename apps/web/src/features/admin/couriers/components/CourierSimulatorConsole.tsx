'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Activity,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Truck,
  Code2,
  ExternalLink,
  Search,
  Package,
  Clock,
} from 'lucide-react';
import {
  CourierPoolSummaryItem,
  HandedOverConsignmentItem,
  SimulateCourierStatusResponse,
  shippingApi,
} from '@/lib/api/shippingApi';

const COURIER_STATUS_ACTIONS: Array<{
  value: string;
  label: string;
  shortLabel: string;
  style: string;
  isFinal?: boolean;
}> = [
  {
    value: 'in_review',
    label: 'In Review',
    shortLabel: 'In Review',
    style:
      'bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-navy-800 dark:text-slate-100 border border-slate-300 dark:border-white/15',
  },
  {
    value: 'picked_up',
    label: '→ Rider Picked Up',
    shortLabel: 'Picked Up',
    style:
      'bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-navy-800 dark:text-slate-100 border border-slate-300 dark:border-white/15',
  },
  {
    value: 'in_transit',
    label: '→ In Transit (Sorting Hub)',
    shortLabel: 'In Transit',
    style:
      'bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/70 text-sky-700 dark:text-sky-300 border border-sky-500/30',
  },
  {
    value: 'out_for_delivery',
    label: '→ Out for Delivery',
    shortLabel: 'Out for Delivery',
    style:
      'bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/70 text-amber-700 dark:text-amber-300 border border-amber-500/30',
  },
  {
    value: 'delivered',
    label: '✓ Delivered (COD Collected)',
    shortLabel: 'Delivered',
    style: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow',
    isFinal: true,
  },
  {
    value: 'partial_delivered',
    label: '◐ Partial Delivered',
    shortLabel: 'Partial Delivered',
    style: 'bg-orange-600 hover:bg-orange-700 text-white shadow',
    isFinal: true,
  },
  {
    value: 'cancelled',
    label: '↩ Returned / RTO',
    shortLabel: 'Returned / RTO',
    style:
      'bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/80 text-rose-700 dark:text-rose-300 border border-rose-500/30',
    isFinal: true,
  },
];

function getOrderStatusBadgeClass(status: string): string {
  switch (status) {
    case 'DELIVERED':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'PARTIAL_DELIVERED':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    case 'RETURNED':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
    default:
      return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30';
  }
}

export function CourierSimulatorConsole() {
  const [consignments, setConsignments] = useState<HandedOverConsignmentItem[]>([]);
  const [summaries, setSummaries] = useState<CourierPoolSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingStatus, setUpdatingStatus] = useState<string | null>(null);

  const [providerFilter, setProviderFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string>('');

  const [lastResult, setLastResult] = useState<SimulateCourierStatusResponse | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchConsignments = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await shippingApi.listConsignments({
        provider: providerFilter !== 'ALL' ? providerFilter : undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        search: searchQuery.trim() || undefined,
        limit: 100,
      });
      const list = Array.isArray(res?.consignments) ? res.consignments : [];
      setConsignments(list);
      setSummaries(Array.isArray(res?.summaries) ? res.summaries : []);
      setSelectedOrderId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list[0]?.id || null;
      });
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'Failed to load handed-over consignments from database API.',
      );
    } finally {
      setLoading(false);
    }
  }, [providerFilter, statusFilter, searchQuery]);

  useEffect(() => {
    fetchConsignments();
  }, [fetchConsignments]);

  const selectedConsignment =
    consignments.find((c) => c.id === selectedOrderId) || consignments[0] || null;

  const isSelectedOrderFinalized = Boolean(
    selectedConsignment &&
      (selectedConsignment.status === 'DELIVERED' ||
        selectedConsignment.status === 'PARTIAL_DELIVERED' ||
        selectedConsignment.status === 'RETURNED'),
  );

  const handleUpdateCourierStatus = async (courierStatus: string) => {
    if (!selectedConsignment || updatingStatus) return;
    setUpdatingStatus(courierStatus);
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const result = await shippingApi.simulateOrderCourierStatus(selectedConsignment.id, {
        courierStatus,
        note: statusNote.trim() || undefined,
      });
      setLastResult(result);
      setStatusNote('');

      const displayId = result.externalOrderId || result.orderId;
      const sideEffects: string[] = [
        `Order #${displayId} → ${result.status}`,
        `Courier status → ${result.courierDeliveryStatus}`,
        `Webhook '${result.webhookEvent}' emitted`,
      ];
      if (result.orderReturnStatus) {
        sideEffects.push(`Return Hub synced (${result.orderReturnStatus})`);
      }
      setNoticeMessage(sideEffects.join(' • '));

      await fetchConsignments();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('fulfillio-warehouse-sync'));
      }
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          `Failed to update courier status to '${courierStatus}' for Order #${selectedConsignment.externalOrderId || selectedConsignment.id}.`,
      );
    } finally {
      setUpdatingStatus(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold text-navy-800 dark:text-white">
                Handed-Over Orders &amp; Courier Status Simulator
              </h2>
              <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                PostgreSQL Live + Full Webhook Pipeline
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Select any real handed-over order to update its courier delivery status — automatically settles COD on delivery, syncs Return Hub on RTO, and emits merchant/Supplyro webhooks.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchConsignments}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 inline-flex items-center gap-1.5 self-start md:self-auto transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Orders</span>
        </button>
      </div>

      {/* Notices */}
      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {noticeMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-500/40 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{noticeMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setNoticeMessage(null)}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Real Courier COD Pool Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {summaries.map((s) => (
          <div
            key={s.provider}
            className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-xl p-3.5 space-y-1.5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-navy-800 dark:text-slate-100">
                {s.provider} COD Pool
              </span>
              <span className="text-[11px] tabular-nums font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-navy-800 text-orange-600 dark:text-orange-400">
                {s.totalConsignments} orders ({s.inTransitCount} active)
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-slate-600 dark:text-slate-300">Net Delivered Payout:</span>
              <span className="text-base font-extrabold tabular-nums text-orange-600 dark:text-orange-400">
                ৳{s.netPayableToMerchant.toLocaleString()}
              </span>
            </div>
            <div className="text-xs tabular-nums text-slate-500 dark:text-slate-400 flex justify-between pt-1 border-t border-slate-200/80 dark:border-white/10">
              <span>COD Collected: ৳{s.totalCodCollected.toLocaleString()}</span>
              <span>
                Del: {s.deliveredCount} &middot; RTO: {s.returnedCount}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-xl p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shadow-sm">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search order ID (#SUP-...), tracking code, consignment ID, customer or phone..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs text-navy-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-orange-500"
          />
        </div>

        <select
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
        >
          <option value="ALL">All Couriers</option>
          <option value="STEADFAST">Steadfast</option>
          <option value="PATHAO">Pathao</option>
          <option value="REDX">RedX</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
        >
          <option value="ALL">All Handed-Over Orders</option>
          <option value="DISPATCHED">In Transit (DISPATCHED)</option>
          <option value="DELIVERED">Delivered</option>
          <option value="PARTIAL_DELIVERED">Partial Delivered</option>
          <option value="RETURNED">Returned / RTO</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Real Handed-Over Orders List (5 cols) */}
        <div className="lg:col-span-5 bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-xl p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
              Handed-Over Consignments ({consignments.length})
            </span>
            {loading && <RefreshCw className="w-3.5 h-3.5 animate-spin text-slate-500" />}
          </div>

          {consignments.length === 0 && !loading ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No handed-over courier consignments found matching these filters. Book &amp; dispatch an order from the Orders Pipeline or WMS Handover first.
            </div>
          ) : (
            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {consignments.map((c) => {
                const isSelected = c.id === selectedConsignment?.id;
                const displayOrderId = (c.externalOrderId || c.id).replace(/^#/, '');
                return (
                  <div
                    key={c.id}
                    onClick={() => setSelectedOrderId(c.id)}
                    className={`p-3 rounded-lg border cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-orange-50/70 dark:bg-orange-950/25 border-orange-500/70 shadow-sm'
                        : 'bg-slate-50 dark:bg-navy-950 border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold text-orange-600 dark:text-orange-400 truncate">
                        #{displayOrderId}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-white dark:bg-navy-800 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 shrink-0">
                        {c.courierProvider}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 mt-1">
                      <span className="truncate">
                        {c.merchantCode} &middot; {c.customerName} ({c.city})
                      </span>
                      <span className="tabular-nums text-navy-800 dark:text-white font-bold shrink-0">
                        ৳{c.codAmount.toLocaleString()}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] mt-1.5 pt-1.5 border-t border-slate-200/70 dark:border-white/10">
                      <span className="font-mono text-indigo-600 dark:text-indigo-400 truncate">
                        {c.trackingCode || c.consignmentId || 'No Tracking'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {c.courierDeliveryStatus}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${getOrderStatusBadgeClass(c.status)}`}
                        >
                          {c.status}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Courier Status Controller & Webhook Log (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {selectedConsignment ? (
            <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-xl p-4 sm:p-5 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3.5">
                <div>
                  <span className="text-[11px] text-orange-600 dark:text-orange-400 uppercase font-bold tracking-wider">
                    Handed-Over Consignment Inspector
                  </span>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <h3 className="text-base font-bold text-navy-800 dark:text-white font-mono">
                      #{(selectedConsignment.externalOrderId || selectedConsignment.id).replace(/^#/, '')}
                    </h3>
                    <Link
                      href={`/admin/orders/${encodeURIComponent(selectedConsignment.id)}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline"
                    >
                      <span>Open Order</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    <strong>{selectedConsignment.merchantCode}</strong> ({selectedConsignment.merchantName}) &bull;{' '}
                    {selectedConsignment.customerName} ({selectedConsignment.customerPhone}) &bull;{' '}
                    {selectedConsignment.city}
                  </p>
                  <div className="flex items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1 flex-wrap">
                    <span className="inline-flex items-center gap-1">
                      <Truck className="w-3 h-3 text-orange-500" />
                      {selectedConsignment.courierProvider}
                    </span>
                    {selectedConsignment.trackingCode && (
                      <span>Tracking: {selectedConsignment.trackingCode}</span>
                    )}
                    {selectedConsignment.consignmentId && (
                      <span>Consignment: {selectedConsignment.consignmentId}</span>
                    )}
                  </div>
                </div>

                <div className="text-left sm:text-right shrink-0 space-y-1">
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold border ${getOrderStatusBadgeClass(selectedConsignment.status)}`}
                  >
                    Order: {selectedConsignment.status}
                  </span>
                  <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                    Courier Status: <strong>{selectedConsignment.courierDeliveryStatus}</strong>
                  </div>
                </div>
              </div>

              {/* Items Summary */}
              {selectedConsignment.items.length > 0 && (
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200/80 dark:border-white/10 text-xs flex flex-wrap items-center gap-2">
                  <Package className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                  {selectedConsignment.items.map((it) => (
                    <span
                      key={it.id}
                      className="px-2 py-0.5 rounded bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-[11px] text-slate-700 dark:text-slate-200"
                    >
                      {it.productTitle} &times;{it.quantity}
                    </span>
                  ))}
                  <span className="ml-auto font-mono font-bold text-navy-900 dark:text-white">
                    COD: ৳{selectedConsignment.codAmount.toLocaleString()}
                  </span>
                </div>
              )}

              {/* Status Update Controls */}
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-200 block mb-1">
                    Optional Courier Tracking Note (Included in Timeline &amp; Webhook)
                  </label>
                  <input
                    type="text"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    disabled={isSelectedOrderFinalized || Boolean(updatingStatus)}
                    placeholder="e.g. Rider arrived at Dhanmondi customer address / Customer refused parcel"
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs text-navy-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-orange-500 disabled:opacity-50"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Update / Simulate Courier Status (Full Real Lifecycle):
                    </span>
                    {isSelectedOrderFinalized && (
                      <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        Order is finalized ({selectedConsignment.status})
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {COURIER_STATUS_ACTIONS.map((act) => {
                      const isDisabled = Boolean(updatingStatus) || isSelectedOrderFinalized;
                      const isActiveLoading = updatingStatus === act.value;
                      return (
                        <button
                          key={act.value}
                          type="button"
                          disabled={isDisabled}
                          onClick={() => handleUpdateCourierStatus(act.value)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-1.5 ${act.style}`}
                        >
                          {isActiveLoading && <RefreshCw className="w-3 h-3 animate-spin" />}
                          <span>{act.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Order Timeline from PostgreSQL */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-orange-500" />
                  <span>PostgreSQL Order &amp; Courier Event Timeline</span>
                </span>
                {selectedConsignment.timeline.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No courier events logged yet.</p>
                ) : (
                  <div className="space-y-2 border-l-2 border-orange-500/40 ml-2 pl-3 max-h-56 overflow-y-auto pr-1">
                    {[...selectedConsignment.timeline].reverse().map((pt, idx) => (
                      <div key={idx} className="relative text-xs">
                        <div className="absolute -left-[19px] top-1 w-2.5 h-2.5 rounded-full bg-orange-500 border border-white dark:border-navy-900" />
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-orange-700 dark:text-orange-300 font-mono">
                            {pt.rawStatus || pt.status || 'EVENT'}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {pt.timestamp
                              ? new Date(pt.timestamp).toLocaleString('en-GB', {
                                  day: '2-digit',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : ''}
                          </span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-200 text-xs mt-0.5">
                          {pt.message || 'Status updated'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Simulated Webhook Output */}
              {lastResult && lastResult.orderId === selectedConsignment.id && (
                <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      <Code2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>
                        Dispatched Event: {lastResult.webhookEvent} ({lastResult.provider})
                      </span>
                    </span>
                    <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                      Persisted to PostgreSQL
                    </span>
                  </div>
                  <pre className="p-3 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-[11px] font-mono text-slate-700 dark:text-slate-200 overflow-x-auto">
                    {JSON.stringify(lastResult.simulatedWebhookPayload, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          ) : (
            <div className="p-10 text-center bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-xl text-xs text-slate-600 dark:text-slate-300 shadow-sm">
              Select a handed-over consignment from the left list to view or update its courier delivery status.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default CourierSimulatorConsole;
