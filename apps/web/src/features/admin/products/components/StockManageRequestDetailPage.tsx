'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Layers,
  AlertTriangle,
  Clock,
  RotateCcw,
  ArrowUpRight,
  MapPin,
  Truck,
  Store,
  Package,
  ExternalLink,
  Calendar,
  FileText,
  X,
  RefreshCw,
} from 'lucide-react';
import type { StockManageRequestRecord } from '@/features/merchant/portal/products/types';
import {
  fetchAllStockManageRequests,
  reviewStockManageRequestApi,
  computeRequestNetDelta,
} from './stockManageApi';

export interface StockManageRequestDetailPageProps {
  requestId: string;
}

export function StockManageRequestDetailPage({
  requestId,
}: StockManageRequestDetailPageProps) {
  const [request, setRequest] = useState<StockManageRequestRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [previewImage, setPreviewImage] = useState<{ title: string; url: string } | null>(null);

  const loadRequest = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAllStockManageRequests();
      const found = list.find((r) => r.id === requestId) || null;
      setRequest(found);
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    loadRequest();
  }, [loadRequest]);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  };

  const handleReview = async (action: 'APPROVE' | 'REJECT', reason?: string) => {
    if (!request) return;
    setProcessing(true);
    const result = await reviewStockManageRequestApi(request.id, action, reason);
    setProcessing(false);

    if (result.ok) {
      setRejectModalOpen(false);
      setRejectReason('');
      await loadRequest();
      const opType = request.operationType || 'ADJUST';
      if (action === 'APPROVE') {
        const gp = result.data?.request?.requestedChanges?.gatePassNo;
        if (opType === 'RETURN') {
          showToast(
            'success',
            `Recall approved (-${request.requestedQty || 0} pcs deducted)${gp ? ` · Gate Pass: ${gp}` : ''}.`
          );
        } else if (opType === 'RESTOCK') {
          showToast(
            'success',
            `Inbound restock approved (+${request.requestedQty || 0} pcs added to live stock).`
          );
        } else {
          showToast('success', 'Stock & variant update approved and applied to live inventory.');
        }
      } else {
        showToast('success', 'Request has been rejected and the merchant has been notified.');
      }
    } else {
      showToast('error', result.error || 'Failed to process request.');
    }
  };

  if (loading) {
    return (
      <div className="py-24 text-center space-y-3">
        <div className="h-7 w-7 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Loading stock request details…
        </p>
      </div>
    );
  }

  if (!request) {
    return (
      <div className="space-y-4">
        <Link
          href="/admin/stock-requests"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Stock Requests</span>
        </Link>
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 p-12 text-center space-y-2">
          <Layers className="h-8 w-8 text-slate-400 mx-auto" />
          <h2 className="text-base font-bold text-navy-900 dark:text-white">
            Stock Request Not Found
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No stock manage request exists with ID “{requestId}”. It may have been cancelled by the merchant.
          </p>
        </div>
      </div>
    );
  }

  const isPending = request.status === 'PENDING';
  const opType = request.operationType || 'ADJUST';
  const isRecall = opType === 'RETURN';
  const isRestock = opType === 'RESTOCK';
  const netDelta = computeRequestNetDelta(request);
  const projectedTotal = Math.max(0, request.currentTotalStock + netDelta);
  const variantLabel = [request.color, request.size].filter(Boolean).join(' / ');

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <Link
            href="/admin/stock-requests"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Stock Requests</span>
          </Link>

          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-extrabold tracking-tight text-navy-900 dark:text-white">
              {request.productTitle}
            </h1>

            {/* Informative Non-Clickable Status Badge */}
            <span
              className={`inline-flex items-center gap-1 text-[11px] uppercase font-bold tracking-wider px-2.5 py-1 rounded-full border select-none ${
                isPending
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                  : request.status === 'APPROVED'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
              }`}
            >
              {isPending ? (
                <Clock className="h-3 w-3" />
              ) : request.status === 'APPROVED' ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <AlertTriangle className="h-3 w-3" />
              )}
              <span>{request.status}</span>
            </span>

            {/* Operation Type Pill */}
            {isRecall ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-500/10 border border-orange-500/20 text-orange-600 dark:text-orange-400 font-bold text-[11px] uppercase tracking-wider">
                <RotateCcw className="h-3 w-3" />
                <span>Recall / Return</span>
              </span>
            ) : isRestock ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold text-[11px] uppercase tracking-wider">
                <ArrowUpRight className="h-3 w-3" />
                <span>Inbound Restock</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-slate-200 font-bold text-[11px] uppercase tracking-wider">
                <Layers className="h-3 w-3 text-orange-500" />
                <span>Stock &amp; Variant Update</span>
              </span>
            )}
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono">
            Request ID: {request.id} · SKU: {request.variantSku || request.productSku || '—'}
            {request.externalRef ? ` · External Ref: ${request.externalRef}` : ''}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={loadRequest}
            className="p-2.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-slate-500 hover:text-orange-600 transition-colors cursor-pointer"
            title="Refresh details"
          >
            <RefreshCw className="h-4 w-4" />
          </button>

          {isPending && (
            <>
              <button
                type="button"
                disabled={processing}
                onClick={() => {
                  setRejectReason('');
                  setRejectModalOpen(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <XCircle className="h-4 w-4" />
                <span>Reject Request</span>
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={() => handleReview('APPROVE')}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-600/20 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{processing ? 'Processing…' : 'Approve & Apply Stock'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {toast && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
            toast.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main 2-Column Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT COLUMN (2/3) */}
        <div className="lg:col-span-2 space-y-6">
          {/* 1. Product Summary Card */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                {request.productImageUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={request.productImageUrl}
                    alt={request.productTitle}
                    onClick={() =>
                      setPreviewImage({
                        title: request.productTitle,
                        url: request.productImageUrl!,
                      })
                    }
                    className="h-16 w-16 rounded-xl object-cover border border-slate-200 dark:border-white/10 shrink-0 cursor-pointer hover:opacity-90"
                  />
                ) : (
                  <div className="h-16 w-16 rounded-xl bg-slate-100 dark:bg-navy-800 flex items-center justify-center text-slate-400 shrink-0">
                    <Package className="h-7 w-7" />
                  </div>
                )}
                <div className="min-w-0 space-y-1">
                  <div className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                    Target Product
                  </div>
                  <h2 className="text-base font-extrabold text-navy-900 dark:text-white truncate">
                    {request.productTitle}
                  </h2>
                  <div className="flex items-center gap-2 flex-wrap text-xs">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-navy-950 font-mono font-bold text-slate-700 dark:text-slate-300">
                      {request.productSku || request.variantSku || '—'}
                    </span>
                    {variantLabel && (
                      <span className="text-slate-500 dark:text-slate-400 font-semibold">
                        Variant: {variantLabel}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <Link
                href={`/admin/products/${encodeURIComponent(request.productId)}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 text-xs font-bold text-navy-900 dark:text-slate-200 transition-colors shrink-0 self-start sm:self-center"
              >
                <span>Open Product</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {/* 2. Restock / Recall Summary Card (when operationType is RESTOCK or RETURN) */}
          {(isRestock || isRecall) && (
            <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-navy-950/60 flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
                  {isRecall ? (
                    <RotateCcw className="h-4 w-4 text-orange-500" />
                  ) : (
                    <ArrowUpRight className="h-4 w-4 text-emerald-500" />
                  )}
                  <span>
                    {isRecall ? 'Recall / Stock Return Breakdown' : 'Inbound Restock Breakdown'}
                  </span>
                </h3>
                <span
                  className={`font-mono text-sm font-extrabold ${
                    isRecall
                      ? 'text-orange-600 dark:text-orange-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {isRecall ? `-${request.requestedQty || 0} pcs` : `+${request.requestedQty || 0} pcs`}
                </span>
              </div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/70 dark:border-white/10">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
                    Variant / SKU
                  </span>
                  <div className="font-bold text-navy-900 dark:text-white">
                    {request.adjustments.length > 1
                      ? `${request.adjustments.length} Variants`
                      : variantLabel ||
                        [request.adjustments[0]?.color, request.adjustments[0]?.size]
                          .filter(Boolean)
                          .join(' / ') ||
                        'Default Variant'}
                  </div>
                  {(request.variantSku ||
                    (request.adjustments.length === 1 && request.adjustments[0]?.variantSku)) && (
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {request.variantSku || request.adjustments[0]?.variantSku}
                    </div>
                  )}
                  {request.externalRef && (
                    <div className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 mt-1">
                      Ext Ref: {request.externalRef}
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/70 dark:border-white/10">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
                    Requested Quantity
                  </span>
                  <div
                    className={`text-lg font-extrabold font-mono ${
                      isRecall
                        ? 'text-orange-600 dark:text-orange-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {isRecall ? '-' : '+'}
                    {request.requestedQty || 0} pcs
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/70 dark:border-white/10">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
                    Snapshot Total Stock
                  </span>
                  <div className="text-lg font-extrabold font-mono text-navy-900 dark:text-white">
                    {request.currentTotalStock} pcs
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. Quantity Adjustments Table */}
          {request.adjustments.length > 0 && (
            <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-navy-950/60 flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-navy-900 dark:text-white">
                  {isRestock
                    ? `Restock Variant Breakdown (${request.adjustments.length})`
                    : `Variant Quantity Adjustments (${request.adjustments.length})`}
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-navy-950/50 text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-200/80 dark:border-white/10">
                    <tr>
                      <th className="py-3 px-4">Variant</th>
                      <th className="py-3 px-4">SKU</th>
                      <th className="py-3 px-4 text-right">Previous Qty</th>
                      <th className="py-3 px-4 text-right">
                        {isRestock ? 'Projected Qty' : 'Requested Qty'}
                      </th>
                      <th className="py-3 px-4 text-right">
                        {isRestock ? 'Add Qty' : 'Net Change'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {request.adjustments.map((adj, idx) => {
                      const prev = Number(adj.previousQuantity ?? 0);
                      const next = Number(adj.newQuantity ?? prev);
                      const diff =
                        isRestock && Number(adj.addQuantity) > 0
                          ? Number(adj.addQuantity)
                          : next - prev;
                      return (
                        <tr key={idx} className="hover:bg-slate-50/60 dark:hover:bg-navy-800/40">
                          <td className="py-3 px-4 font-bold text-navy-900 dark:text-white">
                            {[adj.color, adj.size].filter(Boolean).join(' / ') || 'Standard'}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400">
                            {adj.variantSku || '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-500 dark:text-slate-400">
                            {adj.previousQuantity ?? '—'} pcs
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-navy-900 dark:text-white">
                            {adj.newQuantity} pcs
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-extrabold">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] ${
                                diff > 0
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : diff < 0
                                  ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
                                  : 'bg-slate-100 dark:bg-navy-800 text-slate-500'
                              }`}
                            >
                              {diff > 0 ? `+${diff}` : diff} pcs
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. New Variants Table */}
          {request.newVariants.length > 0 && (
            <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-navy-950/60 flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-navy-900 dark:text-white">
                  New Variants to Add ({request.newVariants.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-navy-950/50 text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-200/80 dark:border-white/10">
                    <tr>
                      <th className="py-3 px-4">Photo</th>
                      <th className="py-3 px-4">Color / Size</th>
                      <th className="py-3 px-4 text-right">Opening Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {request.newVariants.map((nv, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/60 dark:hover:bg-navy-800/40">
                        <td className="py-3 px-4">
                          {nv.imageUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewImage({
                                  title: `${request.productTitle} — ${[nv.color, nv.size]
                                    .filter(Boolean)
                                    .join(' / ')}`,
                                  url: nv.imageUrl!,
                                })
                              }
                              className="cursor-pointer hover:opacity-85"
                              title="Click to zoom photo"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={nv.imageUrl}
                                alt={nv.color || 'Variant'}
                                className="h-12 w-12 rounded-xl object-cover border border-emerald-400/50"
                              />
                            </button>
                          ) : (
                            <div className="h-12 w-12 rounded-xl bg-slate-100 dark:bg-navy-800 flex items-center justify-center text-slate-400">
                              <Package className="h-5 w-5" />
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-bold text-navy-900 dark:text-white">
                          {[nv.color, nv.size].filter(Boolean).join(' / ') || 'Standard'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                          +{nv.stock} pcs
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 5. Reason, Logistics & Review Outcome */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 space-y-4 shadow-xs">
            <h3 className="text-sm font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
              <FileText className="h-4 w-4 text-orange-500" />
              <span>Notes, Destination &amp; Tracking</span>
            </h3>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
                  Merchant Reason / Note
                </span>
                <p className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-200 leading-relaxed">
                  {request.reason || request.note || 'No additional note provided by merchant.'}
                </p>
              </div>

              {(request.destination || request.carrier || request.trackingRef || request.externalRef) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {request.externalRef && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/70 dark:border-white/10">
                      <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1 mb-1">
                        <FileText className="h-3 w-3 text-indigo-500" />
                        <span>External Reference</span>
                      </span>
                      <p className="font-mono font-bold text-navy-900 dark:text-white break-all">
                        {request.externalRef}
                      </p>
                    </div>
                  )}
                  {request.destination && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/70 dark:border-white/10">
                      <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1 mb-1">
                        <MapPin className="h-3 w-3 text-orange-500" />
                        <span>Destination / Return Address</span>
                      </span>
                      <p className="font-semibold text-navy-900 dark:text-white break-words">
                        {request.destination}
                      </p>
                    </div>
                  )}

                  {(request.carrier || request.trackingRef) && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/70 dark:border-white/10">
                      <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1 mb-1">
                        <Truck className="h-3 w-3 text-emerald-500" />
                        <span>Carrier &amp; Tracking</span>
                      </span>
                      <p className="font-mono font-bold text-navy-900 dark:text-white">
                        {[request.carrier, request.trackingRef].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {request.status === 'APPROVED' && request.gatePassNo && (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between">
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                    Approved Gate Pass Number
                  </span>
                  <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-300">
                    {request.gatePassNo}
                  </span>
                </div>
              )}

              {request.status === 'REJECTED' && request.rejectionReason && (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20">
                  <span className="text-[10px] uppercase font-bold text-rose-500 block mb-1">
                    Admin Rejection Reason
                  </span>
                  <p className="font-semibold text-rose-700 dark:text-rose-300">
                    {request.rejectionReason}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT SIDEBAR (1/3) */}
        <div className="space-y-6">
          {/* Merchant Card */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 space-y-3 shadow-xs">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Store className="h-3.5 w-3.5 text-orange-500" />
              <span>Merchant Details</span>
            </h3>
            <div>
              <div className="font-mono text-xs font-bold text-orange-600 dark:text-orange-400">
                {request.merchantCode || '—'}
              </div>
              <div className="text-base font-extrabold text-navy-900 dark:text-white mt-0.5">
                {request.merchantName || 'Merchant'}
              </div>
            </div>
            {request.merchantCode && (
              <Link
                href={`/admin/merchants/${encodeURIComponent(request.merchantCode)}`}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 text-xs font-bold text-navy-900 dark:text-slate-200 transition-colors"
              >
                <span>View Merchant Profile</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>

          {/* Inventory Impact Summary */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 space-y-3.5 shadow-xs">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              Stock Impact Summary
            </h3>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Snapshot Stock</span>
                <span className="font-mono font-bold text-navy-900 dark:text-white">
                  {request.currentTotalStock} pcs
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Net Stock Change</span>
                <span
                  className={`font-mono font-extrabold ${
                    netDelta > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : netDelta < 0
                      ? 'text-orange-600 dark:text-orange-400'
                      : 'text-slate-500'
                  }`}
                >
                  {netDelta > 0 ? `+${netDelta}` : netDelta} pcs
                </span>
              </div>
              <div className="pt-2.5 border-t border-slate-100 dark:border-white/10 flex items-center justify-between">
                <span className="font-bold text-navy-900 dark:text-white">Projected Total</span>
                <span className="font-mono text-sm font-extrabold text-orange-600 dark:text-orange-400">
                  {projectedTotal} pcs
                </span>
              </div>
            </div>
          </div>

          {/* Timeline Card */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 space-y-3 shadow-xs">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-orange-500" />
              <span>Request Timeline</span>
            </h3>
            <div className="space-y-2.5 text-xs">
              <div>
                <span className="text-[11px] text-slate-400 block">Submitted At</span>
                <span className="font-semibold text-navy-900 dark:text-white">
                  {new Date(request.createdAt).toLocaleString()}
                </span>
              </div>
              {request.reviewedAt && (
                <div>
                  <span className="text-[11px] text-slate-400 block">Reviewed At</span>
                  <span className="font-semibold text-navy-900 dark:text-white">
                    {new Date(request.reviewedAt).toLocaleString()}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Reject Reason Modal */}
      {rejectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/70 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-navy-900 dark:text-white">
                Reject Stock Request
              </h4>
              <button
                type="button"
                onClick={() => setRejectModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-navy-900 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Enter reason for rejecting this stock/variant request..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs text-navy-900 dark:text-white focus:outline-none focus:border-rose-500"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModalOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={() => handleReview('REJECT', rejectReason)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {processing ? 'Rejecting…' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image Zoom Preview Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/80 backdrop-blur-xs"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="max-w-lg w-full rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-navy-900 dark:text-white truncate">
                {previewImage.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-navy-900 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewImage.url}
              alt={previewImage.title}
              className="w-full max-h-[65vh] object-contain rounded-xl bg-slate-50 dark:bg-navy-950"
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default StockManageRequestDetailPage;
