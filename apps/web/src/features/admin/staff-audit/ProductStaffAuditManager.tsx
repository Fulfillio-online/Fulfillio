'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  Filter,
  MoreVertical,
  Package,
  PackageCheck,
  Printer,
  RefreshCw,
  RotateCcw,
  Truck,
  UserCheck,
  Users,
} from 'lucide-react';
import { SearchInput } from '@/components/ui';
import {
  staffApi,
  getCachedStaffDirectory,
  ProductFulfillmentAuditRow,
  StaffStageActor,
} from '@/lib/api/staffApi';
import type { StaffProfileDto } from '@fulfillio/contracts';
import { STORAGE_KEY_ORDERS, INITIAL_PIPELINE_ORDERS } from '@/features/admin/orders/mockData';
import type { WarehousePipelineOrder } from '@/features/admin/orders/types';

type StageFilter =
  | 'ALL'
  | 'PICKED'
  | 'PACKED'
  | 'HANDED_OVER'
  | 'COMPLETED_ALL_3'
  | 'PENDING_PICK';

function formatAuditTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  return `"${str.replace(/"/g, '""')}"`;
}

function buildRowsFromLocalOrders(
  orders: WarehousePipelineOrder[],
  staffDirectory: StaffProfileDto[]
): ProductFulfillmentAuditRow[] {
  const staffById = new Map<string, StaffProfileDto>();
  const staffByName = new Map<string, StaffProfileDto>();
  for (const s of staffDirectory) {
    staffById.set(s.id, s);
    staffByName.set(s.name.toLowerCase(), s);
  }

  const resolveCode = (id?: string | null, name?: string | null): string | null => {
    if (id && staffById.has(id)) return staffById.get(id)!.staffCode;
    if (name && staffByName.has(name.toLowerCase())) {
      return staffByName.get(name.toLowerCase())!.staffCode;
    }
    return null;
  };

  const rows: ProductFulfillmentAuditRow[] = [];

  for (const order of orders) {
    const items =
      order.items && order.items.length > 0
        ? order.items
        : [
            {
              sku: order.sku || 'SKU-001',
              title: (order.productTitle || 'Warehouse Item')
                .replace(/\s*\(\+\d+\s*more\)/gi, '')
                .replace(/\s*\+\s*\d+\s*more/gi, '')
                .trim(),
              image: order.productImage || '',
              color: order.color || 'Standard',
              size: order.size || 'Standard',
              qty: order.qty || 1,
              unitPrice: order.codAmount || 0,
              bin: order.bin || 'A-01-01',
            },
          ];

    items.forEach((it, idx) => {
      rows.push({
        itemId: `${order.dbId || order.id}-item-${idx}`,
        orderId: order.dbId || order.id,
        displayOrderId: order.id,
        orderStatus: order.dbStatus || order.stage,
        orderCreatedAt: order.createdAtIso || new Date().toISOString(),
        merchantCode: order.merchantCode || 'UNKNOWN',
        merchantName: order.merchantName || 'Merchant',
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        productTitle: it.title || 'Warehouse Item',
        sku: it.sku || order.sku || 'SKU-N/A',
        variantLabel: [it.color, it.size].filter(Boolean).join(' / ') || 'Standard',
        productImage: it.image || order.productImage || '',
        binCode: it.bin || order.bin || 'A-01-01',
        quantity: Math.max(1, Number(it.qty) || 1),
        unitPrice: Number(it.unitPrice || 0),
        courierProvider: order.courier || null,
        trackingCode: order.trackingCode || null,
        consignmentId: order.consignmentId || null,
        isMemoPrinted: Boolean(order.isMemoPrinted),
        pickedBy: order.pickedByStaffName
          ? {
              staffId: order.pickedByStaffId || null,
              staffCode: resolveCode(order.pickedByStaffId, order.pickedByStaffName),
              staffName: order.pickedByStaffName,
              at: order.pickedAt || null,
            }
          : null,
        packedBy: order.packedByStaffName
          ? {
              staffId: order.packedByStaffId || null,
              staffCode: resolveCode(order.packedByStaffId, order.packedByStaffName),
              staffName: order.packedByStaffName,
              at: order.packedAt || null,
            }
          : null,
        dispatchedBy: order.dispatchedByStaffName
          ? {
              staffId: order.dispatchedByStaffId || null,
              staffCode: resolveCode(order.dispatchedByStaffId, order.dispatchedByStaffName),
              staffName: order.dispatchedByStaffName,
              at: order.dispatchedAt || null,
            }
          : null,
      });
    });
  }

  return rows;
}

function getAuditStatusBadge(row: ProductFulfillmentAuditRow): {
  label: string;
  classes: string;
} {
  const upper = String(row.orderStatus || '').toUpperCase();
  if (upper === 'CANCELLED') {
    return {
      label: 'Cancelled',
      classes: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
    };
  }
  if (upper === 'RETURNED') {
    return {
      label: 'Returned',
      classes: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
    };
  }
  if (row.dispatchedBy || upper === 'DISPATCHED' || upper === 'DELIVERED' || upper === 'HANDED_OVER') {
    return {
      label: upper === 'DELIVERED' ? 'Delivered' : 'Handed Over',
      classes: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
    };
  }
  if (row.packedBy || row.isMemoPrinted) {
    return {
      label: 'Packed',
      classes: 'bg-indigo-50 dark:bg-indigo-600/10 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30',
    };
  }
  if (row.pickedBy) {
    return {
      label: 'Picked',
      classes: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30',
    };
  }
  return {
    label: 'Pending Pick',
    classes: 'bg-slate-100 dark:bg-navy-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10',
  };
}

function ProductThumb({ src, alt }: { src?: string; alt: string }) {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div className="h-10 w-10 rounded-xl bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-white/10 flex items-center justify-center shrink-0 text-slate-400 dark:text-slate-500">
        <Package className="w-4 h-4" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setHasError(true)}
      className="h-10 w-10 rounded-xl object-cover border border-slate-200 dark:border-white/10 shrink-0 bg-slate-100 dark:bg-navy-800"
    />
  );
}

function StaffStageCell({
  actor,
  stage,
  courier,
  trackingCode,
  onSelectStaff,
}: {
  actor: StaffStageActor | null;
  stage: 'PICK' | 'PACK' | 'HANDOVER';
  courier?: string | null;
  trackingCode?: string | null;
  onSelectStaff?: (staffIdOrName: string) => void;
}) {
  if (!actor) {
    const emptyLabel =
      stage === 'PICK'
        ? 'Not Picked'
        : stage === 'PACK'
        ? 'Not Packed'
        : 'Not Handed Over';
    return (
      <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500 font-medium">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
        <span>{emptyLabel}</span>
      </div>
    );
  }

  const badgeTone =
    stage === 'PICK'
      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
      : stage === 'PACK'
      ? 'bg-indigo-50 dark:bg-indigo-600/10 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30'
      : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';

  const Icon =
    stage === 'PICK' ? PackageCheck : stage === 'PACK' ? Printer : Truck;

  return (
    <div className="space-y-1 max-w-[185px]">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onSelectStaff?.(actor.staffId || actor.staffName)}
          title={`Filter by ${actor.staffName}`}
          className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-lg border transition-opacity hover:opacity-85 cursor-pointer max-w-full ${badgeTone}`}
        >
          <Icon className="w-3 h-3 shrink-0" />
          <span className="truncate">{actor.staffName}</span>
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
        {actor.staffCode && (
          <span className="font-mono font-bold text-slate-600 dark:text-slate-300">
            {actor.staffCode}
          </span>
        )}
        {actor.at && (
          <span className="inline-flex items-center gap-0.5 tabular-nums">
            <Clock className="w-2.5 h-2.5 text-slate-400" />
            {formatAuditTime(actor.at)}
          </span>
        )}
      </div>
      {stage === 'HANDOVER' && (courier || trackingCode) && (
        <div className="flex flex-wrap items-center gap-1 text-[10px]">
          {courier && (
            <span className="font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-navy-950 text-navy-800 dark:text-slate-200 border border-slate-200 dark:border-white/10">
              {courier}
            </span>
          )}
          {trackingCode && (
            <span className="font-mono text-orange-600 dark:text-orange-400 truncate max-w-[115px]">
              {trackingCode}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function ProductStaffAuditManager() {
  const router = useRouter();
  const [rows, setRows] = useState<ProductFulfillmentAuditRow[]>([]);
  const [staffList, setStaffList] = useState<StaffProfileDto[]>(() => getCachedStaffDirectory());
  const [loading, setLoading] = useState(true);
  const [syncTick, setSyncTick] = useState(0);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [staffFilter, setStaffFilter] = useState<string>('ALL');
  const [stageFilter, setStageFilter] = useState<StageFilter>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Pagination
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // UI state
  const [toast, setToast] = useState<string | null>(null);
  const [expandedMobileId, setExpandedMobileId] = useState<string | null>(null);

  // Portaled dropdown state
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const portalRef = useRef<HTMLDivElement>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3500);
  };

  // Load staff directory
  useEffect(() => {
    let cancelled = false;
    staffApi
      .listStaff()
      .then((list) => {
        if (!cancelled && Array.isArray(list)) setStaffList(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Load audit rows from backend API with localStorage fallback
  const loadAuditData = useCallback(async () => {
    setLoading(true);
    try {
      const apiRes = await staffApi.getProductFulfillmentAudit({
        limit: 200,
        page: 1,
      });

      if (apiRes && Array.isArray(apiRes.items) && apiRes.items.length > 0) {
        setRows(apiRes.items);
        setLoading(false);
        return;
      }
    } catch {
      // Fallback to localStorage cached pipeline orders
    }

    try {
      const raw = localStorage.getItem(STORAGE_KEY_ORDERS);
      const localOrders: WarehousePipelineOrder[] = raw
        ? JSON.parse(raw)
        : INITIAL_PIPELINE_ORDERS;
      const built = buildRowsFromLocalOrders(
        Array.isArray(localOrders) && localOrders.length > 0
          ? localOrders
          : INITIAL_PIPELINE_ORDERS,
        staffList
      );
      setRows(built);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [staffList]);

  useEffect(() => {
    loadAuditData();
  }, [loadAuditData, syncTick]);

  useEffect(() => {
    const handleSync = () => setSyncTick((t) => t + 1);
    window.addEventListener('fulfillio-warehouse-sync', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('fulfillio-warehouse-sync', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  // Reset page on filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, staffFilter, stageFilter, fromDate, toDate, pageSize]);

  // Close floating portal menu on outside click / scroll / escape
  useEffect(() => {
    if (!openMenuId) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (portalRef.current && !portalRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    const handleScrollResize = () => setOpenMenuId(null);

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScrollResize, true);
    window.addEventListener('resize', handleScrollResize);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScrollResize, true);
      window.removeEventListener('resize', handleScrollResize);
    };
  }, [openMenuId]);

  const handleToggleMenu = (id: string, e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (openMenuId === id) {
      setOpenMenuId(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuHeight = 165;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUpward = spaceBelow < menuHeight && spaceAbove >= spaceBelow;
    const rawTop = openUpward ? rect.top - menuHeight - 6 : rect.bottom + 6;
    const clampedTop = Math.max(10, Math.min(rawTop, window.innerHeight - menuHeight - 10));

    setMenuStyle({
      position: 'fixed',
      top: clampedTop,
      right: Math.max(10, window.innerWidth - rect.right),
      maxHeight: 'calc(100vh - 20px)',
      overflowY: 'auto',
      zIndex: 9999,
    });
    setOpenMenuId(id);
  };

  // Client-side filtering for instant UX
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const startBound = fromDate ? new Date(`${fromDate}T00:00:00`) : null;
    const endBound = toDate ? new Date(`${toDate}T23:59:59.999`) : null;

    return rows.filter((row) => {
      if (startBound || endBound) {
        const d = new Date(row.orderCreatedAt);
        if (!Number.isNaN(d.getTime())) {
          if (startBound && d < startBound) return false;
          if (endBound && d > endBound) return false;
        }
      }

      if (staffFilter !== 'ALL') {
        const target = staffFilter.toLowerCase();
        const matchesActor = (actor: StaffStageActor | null) =>
          Boolean(
            actor &&
              (actor.staffId?.toLowerCase() === target ||
                actor.staffCode?.toLowerCase() === target ||
                actor.staffName.toLowerCase() === target)
          );
        if (
          !matchesActor(row.pickedBy) &&
          !matchesActor(row.packedBy) &&
          !matchesActor(row.dispatchedBy)
        ) {
          return false;
        }
      }

      if (stageFilter === 'PICKED' && !row.pickedBy) return false;
      if (stageFilter === 'PACKED' && !row.packedBy) return false;
      if (stageFilter === 'HANDED_OVER' && !row.dispatchedBy) return false;
      if (
        stageFilter === 'COMPLETED_ALL_3' &&
        (!row.pickedBy || !row.packedBy || !row.dispatchedBy)
      ) {
        return false;
      }
      if (stageFilter === 'PENDING_PICK' && row.pickedBy) return false;

      if (q) {
        const haystack = [
          row.productTitle,
          row.sku,
          row.variantLabel,
          row.displayOrderId,
          row.orderId,
          row.customerName,
          row.customerPhone,
          row.merchantName,
          row.merchantCode,
          row.trackingCode || '',
          row.courierProvider || '',
          row.pickedBy?.staffName || '',
          row.pickedBy?.staffCode || '',
          row.packedBy?.staffName || '',
          row.packedBy?.staffCode || '',
          row.dispatchedBy?.staffName || '',
          row.dispatchedBy?.staffCode || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [rows, searchQuery, staffFilter, stageFilter, fromDate, toDate]);

  // Unique staff options (merge directory + any staff seen in rows)
  const staffFilterOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string }>();
    for (const s of staffList) {
      map.set(s.id, { value: s.id, label: `${s.staffCode} · ${s.name}` });
    }
    for (const r of rows) {
      for (const actor of [r.pickedBy, r.packedBy, r.dispatchedBy]) {
        if (!actor) continue;
        const key = actor.staffId || actor.staffName;
        if (!map.has(key)) {
          map.set(key, {
            value: key,
            label: actor.staffCode ? `${actor.staffCode} · ${actor.staffName}` : actor.staffName,
          });
        }
      }
    }
    return Array.from(map.values());
  }, [staffList, rows]);

  // KPI summary
  const kpis = useMemo(() => {
    const totalItems = filteredRows.length;
    const totalUnits = filteredRows.reduce((sum, r) => sum + r.quantity, 0);
    const picked = filteredRows.filter((r) => Boolean(r.pickedBy)).length;
    const packed = filteredRows.filter((r) => Boolean(r.packedBy)).length;
    const handedOver = filteredRows.filter((r) => Boolean(r.dispatchedBy)).length;
    return { totalItems, totalUnits, picked, packed, handedOver };
  }, [filteredRows]);

  // Pagination
  const totalItems = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedRows = filteredRows.slice(startIndex, startIndex + pageSize);

  const hasActiveFilters = Boolean(
    searchQuery || staffFilter !== 'ALL' || stageFilter !== 'ALL' || fromDate || toDate
  );

  const handleResetFilters = () => {
    setSearchQuery('');
    setStaffFilter('ALL');
    setStageFilter('ALL');
    setFromDate('');
    setToDate('');
  };

  const handleExportCsv = () => {
    const headers = [
      'Order ID',
      'Product Title',
      'SKU',
      'Variant',
      'Qty',
      'Bin',
      'Merchant',
      'Customer',
      'Picked By Staff',
      'Picked By Code',
      'Picked At',
      'Packed By Staff',
      'Packed By Code',
      'Packed At',
      'Courier Handover By Staff',
      'Handover By Code',
      'Courier',
      'Tracking Code',
      'Handed Over At',
      'Order Status',
    ];
    const csvRows = filteredRows.map((r) => [
      r.displayOrderId,
      r.productTitle,
      r.sku,
      r.variantLabel,
      r.quantity,
      r.binCode,
      r.merchantName,
      r.customerName,
      r.pickedBy?.staffName || '',
      r.pickedBy?.staffCode || '',
      r.pickedBy?.at ? formatAuditTime(r.pickedBy.at) : '',
      r.packedBy?.staffName || '',
      r.packedBy?.staffCode || '',
      r.packedBy?.at ? formatAuditTime(r.packedBy.at) : '',
      r.dispatchedBy?.staffName || '',
      r.dispatchedBy?.staffCode || '',
      r.courierProvider || '',
      r.trackingCode || '',
      r.dispatchedBy?.at ? formatAuditTime(r.dispatchedBy.at) : '',
      r.orderStatus,
    ]);
    const csv = [headers, ...csvRows]
      .map((line) => line.map(escapeCsvCell).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fulfillio-product-staff-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Exported ${filteredRows.length} product audit record(s) to CSV.`);
  };

  const openMenuRow = openMenuId ? paginatedRows.find((r) => r.itemId === openMenuId) || null : null;

  const pageNumbers = useMemo(() => {
    const pages: Array<number | 'ellipsis'> = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
      return pages;
    }
    pages.push(1);
    if (safePage > 3) pages.push('ellipsis');
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);
    for (let i = start; i <= end; i++) pages.push(i);
    if (safePage < totalPages - 2) pages.push('ellipsis');
    pages.push(totalPages);
    return pages;
  }, [safePage, totalPages]);

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed top-6 right-6 z-50 bg-orange-600 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 text-xs font-bold">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white flex items-center gap-2.5">
            <ClipboardCheck className="w-6 h-6 text-orange-600 dark:text-orange-400" />
            <span>Product Fulfillment Staff Audit</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Track product-by-product which warehouse staff picked, packed, and handed over each item to courier.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/staff"
            className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 flex items-center gap-1.5 shadow-2xs transition-colors"
          >
            <Users className="h-4 w-4 text-orange-600 dark:text-orange-400" />
            <span>Staff Directory</span>
          </Link>

          <button
            type="button"
            onClick={() => setSyncTick((t) => t + 1)}
            className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 text-orange-600 dark:text-orange-400 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-4 py-2.5 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-md shadow-orange-500/20 transition-all cursor-pointer active:scale-95"
          >
            <Download className="h-4 w-4" />
            <span>Export Audit CSV</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-orange-500/25 bg-gradient-to-br from-orange-500/10 via-white dark:via-navy-900 to-transparent p-5 flex items-center justify-between gap-4 shadow-sm select-none">
          <div className="min-w-0">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block truncate">
              Tracked Product Lines
            </span>
            <div className="text-2xl sm:text-3xl font-black text-navy-900 dark:text-white mt-1 tabular-nums">
              {kpis.totalItems.toLocaleString()}
            </div>
            <span className="text-xs font-semibold text-orange-600 dark:text-orange-400 mt-1 block">
              {kpis.totalUnits.toLocaleString()} total units
            </span>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/30 flex items-center justify-center shrink-0">
            <Package className="w-6 h-6" />
          </div>
        </div>

        <div className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-500/10 via-white dark:via-navy-900 to-transparent p-5 flex items-center justify-between gap-4 shadow-sm select-none">
          <div className="min-w-0">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block truncate">
              Picked by Staff
            </span>
            <div className="text-2xl sm:text-3xl font-black text-navy-900 dark:text-white mt-1 tabular-nums">
              {kpis.picked.toLocaleString()}
            </div>
            <span className="text-xs font-semibold text-amber-600 dark:text-amber-300 mt-1 block">
              {kpis.totalItems > 0 ? Math.round((kpis.picked / kpis.totalItems) * 100) : 0}% verified from bin
            </span>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 flex items-center justify-center shrink-0">
            <PackageCheck className="w-6 h-6" />
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-500/25 bg-gradient-to-br from-indigo-500/10 via-white dark:via-navy-900 to-transparent p-5 flex items-center justify-between gap-4 shadow-sm select-none">
          <div className="min-w-0">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block truncate">
              Packed by Staff
            </span>
            <div className="text-2xl sm:text-3xl font-black text-navy-900 dark:text-white mt-1 tabular-nums">
              {kpis.packed.toLocaleString()}
            </div>
            <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-300 mt-1 block">
              {kpis.totalItems > 0 ? Math.round((kpis.packed / kpis.totalItems) * 100) : 0}% sealed &amp; labeled
            </span>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-indigo-50 dark:bg-indigo-600/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center shrink-0">
            <Printer className="w-6 h-6" />
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/10 via-white dark:via-navy-900 to-transparent p-5 flex items-center justify-between gap-4 shadow-sm select-none">
          <div className="min-w-0">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block truncate">
              Courier Handover
            </span>
            <div className="text-2xl sm:text-3xl font-black text-navy-900 dark:text-white mt-1 tabular-nums">
              {kpis.handedOver.toLocaleString()}
            </div>
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mt-1 block">
              {kpis.totalItems > 0 ? Math.round((kpis.handedOver / kpis.totalItems) * 100) : 0}% handed to rider
            </span>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Truck className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5">
          <div className="flex-1 min-w-0">
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              onClear={() => setSearchQuery('')}
              placeholder="Search Product Name, SKU, Order ID, Staff Name/Code, Customer or Tracking..."
              className="w-full text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs">
              <Calendar className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
              <span className="text-slate-500 dark:text-slate-400 font-semibold">From</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="Filter from date"
                className="bg-transparent text-navy-900 dark:text-slate-100 font-semibold focus:outline-none cursor-pointer"
              />
            </div>

            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs">
              <Calendar className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
              <span className="text-slate-500 dark:text-slate-400 font-semibold">To</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="Filter to date"
                className="bg-transparent text-navy-900 dark:text-slate-100 font-semibold focus:outline-none cursor-pointer"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-white/5">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-semibold mr-1">
            <Filter className="w-3.5 h-3.5 text-orange-500" />
            <span>Filter:</span>
          </div>

          <select
            value={staffFilter}
            onChange={(e) => setStaffFilter(e.target.value)}
            aria-label="Filter by Staff"
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 focus:outline-none focus:border-orange-500 cursor-pointer shadow-2xs"
          >
            <option value="ALL">All Staff Members</option>
            {staffFilterOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as StageFilter)}
            aria-label="Filter by Fulfillment Stage"
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 focus:outline-none focus:border-orange-500 cursor-pointer shadow-2xs"
          >
            <option value="ALL">All Fulfillment Stages</option>
            <option value="PICKED">Picked by Staff</option>
            <option value="PACKED">Packed by Staff</option>
            <option value="HANDED_OVER">Handed Over to Courier</option>
            <option value="COMPLETED_ALL_3">Full Chain Completed (Pick + Pack + Handover)</option>
            <option value="PENDING_PICK">Pending Pick (Not Picked Yet)</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Audit Table Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 overflow-hidden shadow-sm">
        {/* Mobile Accordion Cards (< md) */}
        <div className="block md:hidden p-3 space-y-2.5">
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-400 animate-pulse">
              Loading product fulfillment staff audit...
            </div>
          ) : paginatedRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No product fulfillment records match your filters.
            </div>
          ) : (
            paginatedRows.map((row) => {
              const badge = getAuditStatusBadge(row);
              const isExpanded = expandedMobileId === row.itemId;
              return (
                <div
                  key={row.itemId}
                  className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 overflow-hidden"
                >
                  <div
                    onClick={() => setExpandedMobileId(isExpanded ? null : row.itemId)}
                    className="p-3.5 flex items-start justify-between gap-3 cursor-pointer select-none"
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <ProductThumb src={row.productImage} alt={row.productTitle} />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="font-bold text-xs text-navy-900 dark:text-white truncate">
                          {row.productTitle}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-navy-950 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10">
                            {row.sku}
                          </span>
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20">
                            ×{row.quantity}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Order <span className="font-mono font-bold text-navy-900 dark:text-white">{row.displayOrderId}</span> · {row.customerName}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span
                        className={`inline-flex items-center justify-center text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full border select-none ${badge.classes}`}
                      >
                        {badge.label}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                      />
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-3.5 pb-3.5 pt-2.5 border-t border-slate-100 dark:border-white/5 bg-slate-50/70 dark:bg-navy-950/60 space-y-2.5 text-xs">
                      <div className="grid grid-cols-1 gap-2">
                        <div className="p-2.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/5 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-500">1. Picked By</span>
                          <StaffStageCell
                            actor={row.pickedBy}
                            stage="PICK"
                            onSelectStaff={setStaffFilter}
                          />
                        </div>
                        <div className="p-2.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/5 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-500">2. Packed By</span>
                          <StaffStageCell
                            actor={row.packedBy}
                            stage="PACK"
                            onSelectStaff={setStaffFilter}
                          />
                        </div>
                        <div className="p-2.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/5 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-500">3. Courier Handover</span>
                          <StaffStageCell
                            actor={row.dispatchedBy}
                            stage="HANDOVER"
                            courier={row.courierProvider}
                            trackingCode={row.trackingCode}
                            onSelectStaff={setStaffFilter}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <Link
                          href={`/admin/orders/${encodeURIComponent(row.displayOrderId)}?from=all`}
                          className="px-3 py-1.5 rounded-xl bg-orange-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Order Details</span>
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table (>= md) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 dark:bg-navy-950/80 text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wider font-bold border-b border-slate-200 dark:border-white/10">
              <tr>
                <th className="py-3.5 px-3.5 whitespace-nowrap">Product &amp; SKU</th>
                <th className="py-3.5 px-3.5 whitespace-nowrap">Order &amp; Customer</th>
                <th className="py-3.5 px-3.5 whitespace-nowrap">1. Picked By</th>
                <th className="py-3.5 px-3.5 whitespace-nowrap">2. Packed By</th>
                <th className="py-3.5 px-3.5 whitespace-nowrap">3. Courier Handover By</th>
                <th className="py-3.5 px-3.5 text-center whitespace-nowrap">Status</th>
                <th className="py-3.5 px-3.5 text-center whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400 animate-pulse">
                    Loading product fulfillment staff audit...
                  </td>
                </tr>
              ) : paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-500 dark:text-slate-400">
                    No product fulfillment records match your selected filters.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row) => {
                  const badge = getAuditStatusBadge(row);
                  return (
                    <tr
                      key={row.itemId}
                      className="hover:bg-slate-50/90 dark:hover:bg-navy-800/40 transition-colors"
                    >
                      {/* 1. Product & SKU */}
                      <td className="py-3.5 px-3.5 align-top min-w-[240px] max-w-[300px]">
                        <div className="flex items-start gap-2.5">
                          <ProductThumb src={row.productImage} alt={row.productTitle} />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div
                              className="font-bold text-navy-900 dark:text-white truncate leading-tight"
                              title={row.productTitle}
                            >
                              {row.productTitle}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-navy-950 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10">
                                {row.sku}
                              </span>
                              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20 tabular-nums">
                                ×{row.quantity}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {row.variantLabel} · Bin <span className="font-mono font-semibold">{row.binCode}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 2. Order & Customer */}
                      <td className="py-3.5 px-3.5 align-top whitespace-nowrap">
                        <div className="space-y-0.5">
                          <Link
                            href={`/admin/orders/${encodeURIComponent(row.displayOrderId)}?from=all`}
                            className="font-mono font-black text-navy-900 dark:text-white hover:text-orange-600 dark:hover:text-orange-400 block transition-colors"
                          >
                            {row.displayOrderId}
                          </Link>
                          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 truncate max-w-[150px]">
                            {row.customerName}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[150px]">
                            {row.merchantName} ({row.merchantCode})
                          </div>
                        </div>
                      </td>

                      {/* 3. Picked By */}
                      <td className="py-3.5 px-3.5 align-top">
                        <StaffStageCell
                          actor={row.pickedBy}
                          stage="PICK"
                          onSelectStaff={setStaffFilter}
                        />
                      </td>

                      {/* 4. Packed By */}
                      <td className="py-3.5 px-3.5 align-top">
                        <StaffStageCell
                          actor={row.packedBy}
                          stage="PACK"
                          onSelectStaff={setStaffFilter}
                        />
                      </td>

                      {/* 5. Courier Handover By */}
                      <td className="py-3.5 px-3.5 align-top">
                        <StaffStageCell
                          actor={row.dispatchedBy}
                          stage="HANDOVER"
                          courier={row.courierProvider}
                          trackingCode={row.trackingCode}
                          onSelectStaff={setStaffFilter}
                        />
                      </td>

                      {/* 6. Status (Pure Non-Clickable Informative Badge) */}
                      <td className="py-3.5 px-3.5 align-top text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-center text-[11px] uppercase font-bold tracking-wider px-2.5 py-1 rounded-full border select-none ${badge.classes}`}
                        >
                          {badge.label}
                        </span>
                      </td>

                      {/* 7. Actions (Single 3-Dots Trigger Only) */}
                      <td className="py-3.5 px-3.5 align-top text-center whitespace-nowrap">
                        <div className="flex items-center justify-center">
                          <button
                            type="button"
                            onClick={(e) => handleToggleMenu(row.itemId, e)}
                            aria-label="Audit row actions"
                            className="p-2 rounded-xl text-slate-500 hover:text-navy-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors cursor-pointer"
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

        {/* Bottom Pagination Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3.5 border-t border-slate-200/80 dark:border-white/10 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/50 dark:bg-navy-950/50">
          <div>
            Showing{' '}
            <strong className="text-navy-900 dark:text-white font-mono">
              {totalItems === 0 ? 0 : startIndex + 1}
            </strong>{' '}
            to{' '}
            <strong className="text-navy-900 dark:text-white font-mono">
              {Math.min(startIndex + pageSize, totalItems)}
            </strong>{' '}
            of{' '}
            <strong className="text-navy-900 dark:text-white font-mono">{totalItems}</strong>{' '}
            product records
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5">
              <span>Rows per page:</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                aria-label="Rows per page"
                className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 px-2 py-1 text-xs font-semibold text-navy-900 dark:text-white cursor-pointer"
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
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                aria-label="Previous page"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 text-slate-600 dark:text-slate-300 hover:border-orange-500 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              {pageNumbers.map((pg, idx) =>
                pg === 'ellipsis' ? (
                  <span key={`e-${idx}`} className="px-1.5 text-slate-400">
                    …
                  </span>
                ) : (
                  <button
                    key={pg}
                    type="button"
                    onClick={() => setCurrentPage(pg)}
                    className={`min-w-[28px] h-7 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      pg === safePage
                        ? 'bg-orange-600 text-white shadow-xs'
                        : 'border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 text-slate-700 dark:text-slate-300 hover:border-orange-500'
                    }`}
                  >
                    {pg}
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                aria-label="Next page"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 text-slate-600 dark:text-slate-300 hover:border-orange-500 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Portaled Floating Action Menu */}
      {openMenuRow &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={portalRef}
            style={menuStyle}
            className="w-56 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-2xl py-1 text-left font-sans text-xs"
          >
            <button
              type="button"
              onClick={() => {
                setOpenMenuId(null);
                router.push(`/admin/orders/${encodeURIComponent(openMenuRow.displayOrderId)}?from=all`);
              }}
              className="w-full px-3 py-2 text-left text-navy-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-navy-800 flex items-center gap-2 transition-colors cursor-pointer font-semibold"
            >
              <Eye className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
              <span>View Order Details</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpenMenuId(null);
                setSearchQuery(openMenuRow.sku);
              }}
              className="w-full px-3 py-2 text-left text-navy-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-navy-800 flex items-center gap-2 transition-colors cursor-pointer font-semibold"
            >
              <Package className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Filter by SKU ({openMenuRow.sku})</span>
            </button>

            {(openMenuRow.pickedBy || openMenuRow.packedBy || openMenuRow.dispatchedBy) && (
              <>
                <div className="border-t border-slate-100 dark:border-white/10 my-1" />
                {openMenuRow.pickedBy && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      setStaffFilter(
                        openMenuRow.pickedBy!.staffId || openMenuRow.pickedBy!.staffName
                      );
                    }}
                    className="w-full px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-navy-800 flex items-center gap-2 transition-colors cursor-pointer font-medium"
                  >
                    <UserCheck className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="truncate">Picker: {openMenuRow.pickedBy.staffName}</span>
                  </button>
                )}
                {openMenuRow.packedBy && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      setStaffFilter(
                        openMenuRow.packedBy!.staffId || openMenuRow.packedBy!.staffName
                      );
                    }}
                    className="w-full px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-navy-800 flex items-center gap-2 transition-colors cursor-pointer font-medium"
                  >
                    <UserCheck className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span className="truncate">Packer: {openMenuRow.packedBy.staffName}</span>
                  </button>
                )}
                {openMenuRow.dispatchedBy && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      setStaffFilter(
                        openMenuRow.dispatchedBy!.staffId || openMenuRow.dispatchedBy!.staffName
                      );
                    }}
                    className="w-full px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-navy-800 flex items-center gap-2 transition-colors cursor-pointer font-medium"
                  >
                    <UserCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="truncate">Handover: {openMenuRow.dispatchedBy.staffName}</span>
                  </button>
                )}
              </>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}

export default ProductStaffAuditManager;
