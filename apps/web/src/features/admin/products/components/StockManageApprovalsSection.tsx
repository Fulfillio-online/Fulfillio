'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  XCircle,
  Layers,
  AlertTriangle,
  RefreshCw,
  Search,
  ChevronLeft,
  ChevronRight,
  Clock,
  RotateCcw,
  ArrowUpRight,
  MoreVertical,
  Eye,
  Package,
  ExternalLink,
  X,
} from 'lucide-react';
import type { StockManageRequestRecord } from '@/features/merchant/portal/products/types';
import {
  fetchAllStockManageRequests,
  reviewStockManageRequestApi,
  computeRequestNetDelta,
} from './stockManageApi';

export interface StockManageApprovalsSectionProps {
  onApprovedOrRejected?: (message: string) => void;
  showStats?: boolean;
}

interface FloatingMenuState {
  request: StockManageRequestRecord;
  top: number;
  left: number;
}

export function StockManageApprovalsSection({
  onApprovedOrRejected,
  showStats = false,
}: StockManageApprovalsSectionProps) {
  const router = useRouter();
  const [requests, setRequests] = useState<StockManageRequestRecord[]>([]);
  const [filter, setFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');
  const [searchQuery, setSearchQuery] = useState('');
  const [merchantFilter, setMerchantFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState<
    'ALL' | 'RETURN' | 'RESTOCK' | 'NEW_VARIANTS' | 'ADJUSTMENTS'
  >('ALL');
  const [sortOrder, setSortOrder] = useState<'NEWEST' | 'OLDEST'>('NEWEST');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [rejectModalTarget, setRejectModalTarget] = useState<StockManageRequestRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [menuState, setMenuState] = useState<FloatingMenuState | null>(null);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    try {
      const mapped = await fetchAllStockManageRequests();
      setRequests(mapped);
    } catch {
      // ignore network error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRequests();
    const onSync = () => fetchRequests();
    window.addEventListener('fulfillio-warehouse-sync', onSync);
    window.addEventListener('focus', onSync);
    return () => {
      window.removeEventListener('fulfillio-warehouse-sync', onSync);
      window.removeEventListener('focus', onSync);
    };
  }, [fetchRequests]);

  // Close floating portal menu on scroll, resize, or outside click
  useEffect(() => {
    if (!menuState) return;
    const closeMenu = () => setMenuState(null);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('click', closeMenu);
    return () => {
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('click', closeMenu);
    };
  }, [menuState]);

  const handleToggleMenu = (
    req: StockManageRequestRecord,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    e.stopPropagation();
    if (menuState?.request.id === req.id) {
      setMenuState(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 216;
    const menuHeight = req.status === 'PENDING' ? 210 : 120;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUpwards = spaceBelow < menuHeight && spaceAbove >= spaceBelow;
    const rawTop = openUpwards ? rect.top - menuHeight - 6 : rect.bottom + 6;
    const clampedTop = Math.max(10, Math.min(rawTop, window.innerHeight - menuHeight - 10));
    const clampedLeft = Math.max(
      10,
      Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 10)
    );
    setMenuState({ request: req, top: clampedTop, left: clampedLeft });
  };

  const handleReview = async (
    requestId: string,
    action: 'APPROVE' | 'REJECT',
    reason?: string
  ) => {
    setProcessingId(requestId);
    setErrorBanner(null);
    try {
      const result = await reviewStockManageRequestApi(requestId, action, reason);
      if (result.ok) {
        const reviewedReq = result.data?.request;
        const changes = reviewedReq?.requestedChanges || {};
        await fetchRequests();
        setRejectModalTarget(null);
        setRejectReason('');
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(requestId);
          return next;
        });
        const opType =
          changes.operationType || requests.find((r) => r.id === requestId)?.operationType;
        if (action === 'APPROVE') {
          if (opType === 'RETURN') {
            const gp = changes.gatePassNo ? ` · Gate Pass: ${changes.gatePassNo}` : '';
            onApprovedOrRejected?.(
              `Product recall approved (-${changes.requestedQty || ''} pcs deducted)${gp}`
            );
          } else if (opType === 'RESTOCK') {
            onApprovedOrRejected?.(
              `Inbound restock approved (+${changes.requestedQty || ''} pcs added to live stock)!`
            );
          } else {
            onApprovedOrRejected?.('Stock & variant update approved and applied to live catalog!');
          }
        } else {
          onApprovedOrRejected?.(
            opType === 'RETURN'
              ? 'Product recall / return request rejected.'
              : 'Stock & variant update request rejected.'
          );
        }
      } else {
        setErrorBanner(result.error || 'Failed to process request.');
      }
    } finally {
      setProcessingId(null);
    }
  };

  const handleBulkApprove = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setProcessingId('__bulk__');
    setErrorBanner(null);
    try {
      let approvedCount = 0;
      const failures: string[] = [];
      for (const id of ids) {
        const res = await reviewStockManageRequestApi(id, 'APPROVE');
        if (res.ok) {
          approvedCount++;
        } else {
          failures.push(res.error || `Request ${id} failed`);
        }
      }
      await fetchRequests();
      setSelectedIds(new Set());
      if (failures.length > 0) {
        setErrorBanner(failures[0]);
      }
      if (approvedCount > 0) {
        onApprovedOrRejected?.(`Approved & applied ${approvedCount} stock request(s)!`);
      }
    } finally {
      setProcessingId(null);
    }
  };

  const merchantOptions = useMemo(() => {
    const map = new Map<string, string>();
    requests.forEach((r) => {
      if (r.merchantCode) {
        map.set(
          r.merchantCode,
          r.merchantName ? `${r.merchantCode} — ${r.merchantName}` : r.merchantCode
        );
      }
    });
    return Array.from(map.entries());
  }, [requests]);

  const statusCounts = useMemo(
    () => ({
      PENDING: requests.filter((r) => r.status === 'PENDING').length,
      APPROVED: requests.filter((r) => r.status === 'APPROVED').length,
      REJECTED: requests.filter((r) => r.status === 'REJECTED').length,
      ALL: requests.length,
    }),
    [requests]
  );

  const typeCounts = useMemo(() => {
    const pending = requests.filter((r) => r.status === 'PENDING');
    return {
      restocks: pending.filter((r) => r.operationType === 'RESTOCK').length,
      recalls: pending.filter((r) => r.operationType === 'RETURN').length,
      variantUpdates: pending.filter(
        (r) => r.operationType !== 'RESTOCK' && r.operationType !== 'RETURN'
      ).length,
    };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = requests.filter((r) => {
      if (filter !== 'ALL' && r.status !== filter) return false;
      if (merchantFilter !== 'ALL' && r.merchantCode !== merchantFilter) return false;
      const opType = r.operationType || 'ADJUST';
      if (typeFilter === 'RETURN' && opType !== 'RETURN') return false;
      if (typeFilter === 'RESTOCK' && opType !== 'RESTOCK') return false;
      if (typeFilter === 'NEW_VARIANTS' && r.newVariants.length === 0) return false;
      if (typeFilter === 'ADJUSTMENTS' && r.adjustments.length === 0) return false;
      if (!q) return true;
      return (
        r.productTitle.toLowerCase().includes(q) ||
        r.productSku.toLowerCase().includes(q) ||
        (r.variantSku || '').toLowerCase().includes(q) ||
        (r.merchantCode || '').toLowerCase().includes(q) ||
        (r.merchantName || '').toLowerCase().includes(q) ||
        (r.destination || '').toLowerCase().includes(q) ||
        (r.trackingRef || '').toLowerCase().includes(q) ||
        (r.externalRef || '').toLowerCase().includes(q) ||
        (r.reason || '').toLowerCase().includes(q) ||
        r.adjustments.some((adj) => (adj.variantSku || '').toLowerCase().includes(q))
      );
    });
    return [...list].sort((a, b) => {
      const ta = Date.parse(a.createdAt) || 0;
      const tb = Date.parse(b.createdAt) || 0;
      return sortOrder === 'NEWEST' ? tb - ta : ta - tb;
    });
  }, [requests, filter, merchantFilter, typeFilter, searchQuery, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filteredRequests.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRequests = filteredRequests.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  useEffect(() => {
    setPage(1);
    setSelectedIds(new Set());
  }, [filter, merchantFilter, typeFilter, searchQuery, sortOrder, pageSize]);

  const pendingOnPage = paginatedRequests.filter((r) => r.status === 'PENDING');
  const allPendingSelected =
    pendingOnPage.length > 0 && pendingOnPage.every((r) => selectedIds.has(r.id));

  const renderRequestSummary = (req: StockManageRequestRecord) => {
    const opType = req.operationType || 'ADJUST';
    const netDelta = computeRequestNetDelta(req);
    const variantLabel = [req.color, req.size].filter(Boolean).join(' / ');

    if (opType === 'RETURN') {
      return (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <span className="font-mono font-extrabold text-orange-600 dark:text-orange-400">
              -{req.requestedQty || 0} pcs
            </span>
            <span className="text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
              {variantLabel || 'Recall from warehouse'}
            </span>
          </div>
          {req.destination && (
            <div className="text-[11px] text-slate-400 truncate max-w-[210px]">
              To: {req.destination}
            </div>
          )}
        </div>
      );
    }

    if (opType === 'RESTOCK') {
      const restockAdjs = req.adjustments || [];
      const singleAdjLabel =
        restockAdjs.length === 1
          ? [restockAdjs[0].color, restockAdjs[0].size].filter(Boolean).join(' / ')
          : '';
      const summaryLabel =
        restockAdjs.length > 1
          ? `${restockAdjs.length} variants`
          : variantLabel || singleAdjLabel || 'Inbound restock';
      const multiPreview =
        restockAdjs.length > 1
          ? restockAdjs
              .slice(0, 3)
              .map((adj) => {
                const lbl =
                  [adj.color, adj.size].filter(Boolean).join('/') || adj.variantSku || 'Variant';
                const qty =
                  Number(adj.addQuantity) > 0
                    ? Number(adj.addQuantity)
                    : Math.max(0, Number(adj.newQuantity ?? 0) - Number(adj.previousQuantity ?? 0));
                return `${lbl} (+${qty})`;
              })
              .join(', ') + (restockAdjs.length > 3 ? ` +${restockAdjs.length - 3} more` : '')
          : '';

      return (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <span className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
              +{netDelta || req.requestedQty || 0} pcs
            </span>
            <span className="text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
              {summaryLabel}
            </span>
          </div>
          {multiPreview && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[230px]">
              {multiPreview}
            </div>
          )}
          {req.externalRef && (
            <div className="text-[11px] font-mono text-indigo-500 dark:text-indigo-400 truncate max-w-[210px]">
              Ext Ref: {req.externalRef}
            </div>
          )}
          {req.trackingRef && (
            <div className="text-[11px] font-mono text-slate-400 truncate max-w-[210px]">
              Ref: {req.trackingRef}
            </div>
          )}
        </div>
      );
    }

    const parts: string[] = [];
    if (req.newVariants.length > 0) {
      parts.push(`${req.newVariants.length} new variant${req.newVariants.length > 1 ? 's' : ''}`);
    }
    if (req.adjustments.length > 0) {
      parts.push(`${req.adjustments.length} qty edit${req.adjustments.length > 1 ? 's' : ''}`);
    }

    return (
      <div className="space-y-0.5">
        <div className="flex items-center gap-1.5 flex-wrap">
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
          <span className="text-slate-600 dark:text-slate-300 font-medium">
            {parts.length > 0 ? parts.join(' · ') : 'Stock update'}
          </span>
        </div>
        {req.reason && (
          <div className="text-[11px] text-slate-400 truncate max-w-[210px]">{req.reason}</div>
        )}
      </div>
    );
  };

  const renderStatusBadge = (status: StockManageRequestRecord['status']) => {
    const isPending = status === 'PENDING';
    const isApproved = status === 'APPROVED';
    return (
      <span
        className={`inline-flex items-center justify-center text-[11px] uppercase font-bold tracking-wider px-2.5 py-1 rounded-full border select-none ${
          isPending
            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
            : isApproved
            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
            : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
        }`}
      >
        {isPending ? 'Pending' : isApproved ? 'Approved' : 'Rejected'}
      </span>
    );
  };

  const renderTypeBadge = (req: StockManageRequestRecord) => {
    const opType = req.operationType || 'ADJUST';
    if (opType === 'RETURN') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-500/10 border border-orange-500/20 text-orange-600 dark:text-orange-400 font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">
          <RotateCcw className="h-3 w-3" />
          <span>Recall</span>
        </span>
      );
    }
    if (opType === 'RESTOCK') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">
          <ArrowUpRight className="h-3 w-3" />
          <span>Restock</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-slate-200 font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">
        <Layers className="h-3 w-3 text-orange-500" />
        <span>Stock &amp; Variant</span>
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Optional KPI Summary Strip for Dedicated Page */}
      {showStats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                Pending Review
              </span>
              <span className="h-8 w-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center">
                <Clock className="h-4 w-4" />
              </span>
            </div>
            <div className="text-2xl font-extrabold font-mono text-navy-900 dark:text-white mt-2">
              {statusCounts.PENDING}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Awaiting warehouse approval
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                Pending Restocks
              </span>
              <span className="h-8 w-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </div>
            <div className="text-2xl font-extrabold font-mono text-navy-900 dark:text-white mt-2">
              {typeCounts.restocks}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Inbound stock additions
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                Pending Recalls
              </span>
              <span className="h-8 w-8 rounded-xl bg-orange-500/15 text-orange-600 dark:text-orange-400 flex items-center justify-center">
                <RotateCcw className="h-4 w-4" />
              </span>
            </div>
            <div className="text-2xl font-extrabold font-mono text-navy-900 dark:text-white mt-2">
              {typeCounts.recalls}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Return / withdrawal requests
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                Approved Total
              </span>
              <span className="h-8 w-8 rounded-xl bg-slate-100 dark:bg-navy-800 text-navy-900 dark:text-slate-200 flex items-center justify-center">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              </span>
            </div>
            <div className="text-2xl font-extrabold font-mono text-navy-900 dark:text-white mt-2">
              {statusCounts.APPROVED}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {typeCounts.variantUpdates} variant/qty edit(s) pending
            </p>
          </div>
        </div>
      )}

      {/* Main Card Container */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 shadow-xs overflow-hidden">
        {/* Header & Status Tabs */}
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/60 dark:bg-navy-950/60">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-600 dark:text-orange-400 shrink-0">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-extrabold text-navy-900 dark:text-white">
                  Stock Manage Requests
                </h3>
                {statusCounts.PENDING > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                    {statusCounts.PENDING} Pending
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any request to open the full inspection page with variant breakdown and photos.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  filter === tab
                    ? 'bg-orange-600 text-white shadow-xs'
                    : 'bg-white dark:bg-navy-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:border-orange-400'
                }`}
              >
                <span>{tab === 'ALL' ? 'All' : tab.charAt(0) + tab.slice(1).toLowerCase()}</span>
                <span className="text-[10px] font-mono opacity-80">({statusCounts[tab]})</span>
              </button>
            ))}
            <button
              type="button"
              onClick={fetchRequests}
              className="p-2 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-slate-500 hover:text-orange-600 cursor-pointer transition-colors"
              title="Refresh requests"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Filter & Search Toolbar */}
        <div className="px-5 py-3 border-b border-slate-200/80 dark:border-white/10 flex flex-col md:flex-row gap-2.5 bg-white dark:bg-navy-900/40">
          <div className="relative flex-1">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by product, SKU, merchant code, or note..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
            />
          </div>

          <select
            value={merchantFilter}
            onChange={(e) => setMerchantFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
          >
            <option value="ALL">All Merchants ({merchantOptions.length})</option>
            {merchantOptions.map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as any)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
          >
            <option value="ALL">All Request Types</option>
            <option value="RETURN">Recall / Return (-)</option>
            <option value="RESTOCK">Inbound Restock (+)</option>
            <option value="NEW_VARIANTS">Has New Variants</option>
            <option value="ADJUSTMENTS">Qty Adjustments</option>
          </select>

          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as any)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
          >
            <option value="NEWEST">Newest First</option>
            <option value="OLDEST">Oldest First</option>
          </select>
        </div>

        {/* Error Alert Banner */}
        {errorBanner && (
          <div className="px-5 py-3 bg-rose-500/10 border-b border-rose-500/20 flex items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300 font-semibold">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="p-1 rounded hover:bg-rose-500/15 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Bulk Action Bar */}
        {selectedIds.size > 0 && (
          <div className="px-5 py-2.5 bg-orange-500/10 border-b border-orange-500/20 flex items-center justify-between gap-3">
            <span className="text-xs font-bold text-orange-700 dark:text-orange-300">
              {selectedIds.size} pending request(s) selected
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={processingId === '__bulk__'}
                onClick={handleBulkApprove}
                className="px-3.5 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{processingId === '__bulk__' ? 'Approving...' : 'Approve Selected'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Desktop Clean Table (7 Focused Columns — No Horizontal Cramping) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 dark:bg-navy-950/70 text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-200/80 dark:border-white/10">
              <tr>
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    checked={allPendingSelected}
                    disabled={pendingOnPage.length === 0}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedIds(new Set(pendingOnPage.map((r) => r.id)));
                      } else {
                        setSelectedIds(new Set());
                      }
                    }}
                    aria-label="Select all pending requests on page"
                    className="rounded border-slate-300 dark:border-white/20 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-4">Product &amp; SKU</th>
                <th className="py-3 px-4">Merchant</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Request Summary</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center w-16">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {paginatedRequests.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-14 px-4 text-center text-slate-500 dark:text-slate-400"
                  >
                    No {filter === 'ALL' ? '' : filter.toLowerCase()} stock, recall, or variant
                    requests found.
                  </td>
                </tr>
              ) : (
                paginatedRequests.map((req) => {
                  const isPending = req.status === 'PENDING';
                  const detailHref = `/admin/stock-requests/${encodeURIComponent(req.id)}`;

                  return (
                    <tr
                      key={req.id}
                      onClick={() => router.push(detailHref)}
                      className="hover:bg-slate-50/80 dark:hover:bg-navy-800/40 transition-colors cursor-pointer group"
                    >
                      <td
                        className="py-3.5 px-4 align-middle"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          disabled={!isPending}
                          checked={selectedIds.has(req.id)}
                          onChange={(e) => {
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(req.id);
                              else next.delete(req.id);
                              return next;
                            });
                          }}
                          aria-label={`Select request ${req.id}`}
                          className="rounded border-slate-300 dark:border-white/20 cursor-pointer disabled:opacity-30"
                        />
                      </td>

                      {/* Product & SKU */}
                      <td className="py-3.5 px-4 align-middle">
                        <div className="flex items-center gap-3 min-w-0">
                          {req.productImageUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={req.productImageUrl}
                              alt={req.productTitle}
                              className="h-10 w-10 rounded-xl object-cover border border-slate-200 dark:border-white/10 shrink-0"
                            />
                          ) : (
                            <div className="h-10 w-10 rounded-xl bg-slate-100 dark:bg-navy-800 flex items-center justify-center text-slate-400 shrink-0">
                              <Package className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <Link
                              href={detailHref}
                              onClick={(e) => e.stopPropagation()}
                              className="font-bold text-navy-900 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors truncate block max-w-[220px]"
                            >
                              {req.productTitle}
                            </Link>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                              {req.variantSku || req.productSku || '—'}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Merchant */}
                      <td className="py-3.5 px-4 align-middle">
                        <div className="font-mono font-bold text-orange-600 dark:text-orange-400">
                          {req.merchantCode || '—'}
                        </div>
                        <div className="font-semibold text-navy-900 dark:text-white truncate max-w-[150px]">
                          {req.merchantName || 'Merchant'}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {new Date(req.createdAt).toLocaleDateString('en-GB', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                      </td>

                      {/* Type */}
                      <td className="py-3.5 px-4 align-middle">{renderTypeBadge(req)}</td>

                      {/* Request Summary */}
                      <td className="py-3.5 px-4 align-middle">{renderRequestSummary(req)}</td>

                      {/* Status (Pure Informative Non-Clickable Pill) */}
                      <td className="py-3.5 px-4 text-center align-middle">
                        {renderStatusBadge(req.status)}
                      </td>

                      {/* Actions (Single 3-Dots Trigger Only) */}
                      <td
                        className="py-3.5 px-4 text-center align-middle"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-center">
                          <button
                            type="button"
                            onClick={(e) => handleToggleMenu(req, e)}
                            className="p-2 rounded-xl text-slate-500 hover:text-navy-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors cursor-pointer"
                            aria-label="Actions menu"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards (< md) */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-white/5">
          {paginatedRequests.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
              No {filter === 'ALL' ? '' : filter.toLowerCase()} stock, recall, or variant requests
              found.
            </div>
          ) : (
            paginatedRequests.map((req) => {
              const isPending = req.status === 'PENDING';
              const detailHref = `/admin/stock-requests/${encodeURIComponent(req.id)}`;
              return (
                <div key={req.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {req.productImageUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={req.productImageUrl}
                          alt={req.productTitle}
                          className="h-10 w-10 rounded-xl object-cover border border-slate-200 dark:border-white/10 shrink-0"
                        />
                      ) : (
                        <div className="h-10 w-10 rounded-xl bg-slate-100 dark:bg-navy-800 flex items-center justify-center text-slate-400 shrink-0">
                          <Package className="h-4 w-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <Link
                          href={detailHref}
                          className="text-xs font-bold text-navy-900 dark:text-white hover:text-orange-600 truncate block"
                        >
                          {req.productTitle}
                        </Link>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {req.merchantCode} · {req.variantSku || req.productSku}
                        </div>
                      </div>
                    </div>
                    {renderStatusBadge(req.status)}
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    {renderTypeBadge(req)}
                    <div className="text-[11px] text-slate-400">
                      {new Date(req.createdAt).toLocaleDateString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-navy-950/60 text-xs">
                    {renderRequestSummary(req)}
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      href={detailHref}
                      className="flex-1 py-2 px-3 rounded-xl bg-slate-100 dark:bg-navy-800 text-navy-900 dark:text-white text-xs font-bold text-center"
                    >
                      View Details
                    </Link>
                    {isPending && (
                      <>
                        <button
                          type="button"
                          disabled={processingId === req.id}
                          onClick={() => handleReview(req.id, 'APPROVE')}
                          className="py-2 px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={processingId === req.id}
                          onClick={() => {
                            setRejectModalTarget(req);
                            setRejectReason('');
                          }}
                          className="py-2 px-3 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-bold cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Complete Pagination Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200/80 dark:border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div>
            Showing{' '}
            <strong className="text-navy-900 dark:text-white font-mono">
              {filteredRequests.length === 0 ? 0 : (safePage - 1) * pageSize + 1}
            </strong>{' '}
            to{' '}
            <strong className="text-navy-900 dark:text-white font-mono">
              {Math.min(safePage * pageSize, filteredRequests.length)}
            </strong>{' '}
            of{' '}
            <strong className="text-navy-900 dark:text-white font-mono">
              {filteredRequests.length}
            </strong>{' '}
            requests
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5">
              <span>Rows per page:</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-950 px-2 py-1 text-xs font-semibold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 disabled:opacity-40 hover:border-orange-400 cursor-pointer"
                aria-label="Previous page"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-2.5 py-1 rounded-lg bg-orange-600 text-white font-mono font-bold text-[11px]">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 disabled:opacity-40 hover:border-orange-400 cursor-pointer"
                aria-label="Next page"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Portaled Floating Action Menu (Clamped to Viewport) */}
      {menuState &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: menuState.top,
              left: menuState.left,
              width: 216,
              maxHeight: 'calc(100vh - 20px)',
            }}
            className="z-[9999] overflow-y-auto rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 shadow-2xl p-1.5 text-xs"
          >
            <Link
              href={`/admin/stock-requests/${encodeURIComponent(menuState.request.id)}`}
              onClick={() => setMenuState(null)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl font-semibold text-navy-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors"
            >
              <Eye className="h-3.5 w-3.5 text-orange-500" />
              <span>View Full Details</span>
            </Link>

            <Link
              href={`/admin/products/${encodeURIComponent(menuState.request.productId)}`}
              onClick={() => setMenuState(null)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
              <span>View Product Page</span>
            </Link>

            {menuState.request.status === 'PENDING' && (
              <>
                <div className="my-1 border-t border-slate-100 dark:border-white/10" />
                <button
                  type="button"
                  disabled={processingId === menuState.request.id}
                  onClick={() => {
                    const targetId = menuState.request.id;
                    setMenuState(null);
                    handleReview(targetId, 'APPROVE');
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Approve &amp; Apply</span>
                </button>
                <button
                  type="button"
                  disabled={processingId === menuState.request.id}
                  onClick={() => {
                    const target = menuState.request;
                    setMenuState(null);
                    setRejectModalTarget(target);
                    setRejectReason('');
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Reject Request</span>
                </button>
              </>
            )}
          </div>,
          document.body
        )}

      {/* Reject Reason Modal */}
      {rejectModalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/70 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-navy-900 dark:text-white truncate pr-2">
                Reject Stock Request ({rejectModalTarget.productTitle})
              </h4>
              <button
                type="button"
                onClick={() => setRejectModalTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-navy-900 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Enter reason for rejecting this stock/variant update..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs text-navy-900 dark:text-white focus:outline-none focus:border-rose-500"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModalTarget(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={processingId === rejectModalTarget.id}
                onClick={() => handleReview(rejectModalTarget.id, 'REJECT', rejectReason)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
