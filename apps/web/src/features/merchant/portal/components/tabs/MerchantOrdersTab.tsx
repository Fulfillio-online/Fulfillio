'use client';

import React, { useState, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Package,
  Plus,
  Printer,
  Search,
  SlidersHorizontal,
  Download,
  Clock,
  Truck,
  CheckCircle2,
  TrendingUp,
  ExternalLink,
  RefreshCw,
  Database,
  RotateCcw,
  ArrowRight,
} from 'lucide-react';
import { FraudRatioBadge } from '@/components/ui/FraudRatioBadge';
import { MerchantOrderItem, MerchantProductItem, ResellerMemo, isOrderCancellable } from '../../types';
import { MerchantExpandableCard } from '../common/MerchantExpandableCard';
import { useMerchant } from '../../MerchantContext';

const CreateManualOrderModal = dynamic(
  () => import('../modals/CreateManualOrderModal').then((m) => m.CreateManualOrderModal),
  { ssr: false },
);

const CancelOrderModal = dynamic(
  () => import('./order-details/CancelOrderModal').then((m) => m.CancelOrderModal),
  { ssr: false },
);

interface MerchantOrdersTabProps {
  orders: MerchantOrderItem[];
  products: MerchantProductItem[];
  memoList: ResellerMemo[];
  onCreateOrder: (
    order: MerchantOrderItem,
    productIdOrItems?:
      | string
      | {
          productId: string;
          qty: number;
          variantId?: string;
          variantSku?: string;
          color?: string;
          size?: string;
        }[],
    qty?: number
  ) => void | Promise<{ ok: boolean; error?: string } | void>;
  onCancelOrder: (orderId: string, reason?: string) => Promise<boolean> | void;
  onTriggerToast: (msg: string) => void;
}

type TabFilter = 'ALL' | 'PENDING' | 'PROCESSING' | 'COURIER_BOOKED' | 'HANDOVER' | 'CANCELLED';

export const getCleanOrderId = (order: { id?: string; orderNumber?: string }) => {
  const raw = order.id || order.orderNumber || '';
  return raw.replace(/^#/, '').trim();
};

export function MerchantOrdersTab({
  orders,
  products,
  memoList,
  onCreateOrder,
  onCancelOrder,
  onTriggerToast,
}: MerchantOrdersTabProps) {
  const router = useRouter();
  const { syncLocalOrdersToDatabase, profile } = useMerchant();
  const [isSyncing, setIsSyncing] = useState(false);
  const [isCreateOrderOpen, setIsCreateOrderOpen] = useState(false);
  const [cancellingOrder, setCancellingOrder] = useState<MerchantOrderItem | null>(null);
  const [activeTab, setActiveTab] = useState<TabFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8; // Matching the reference screenshot showing 8 items per page

  const handleSyncDatabase = async () => {
    setIsSyncing(true);
    try {
      await syncLocalOrdersToDatabase();
    } catch {
      onTriggerToast('ডাটাবেজে আপলোড হতে সমস্যা হয়েছে।');
    } finally {
      setIsSyncing(false);
    }
  };

  // Calculate Stat Cards Metrics
  const stats = useMemo(() => {
    const total = orders.length;
    const pending = orders.filter(
      (o) => o.status === 'PENDING' || o.status === 'ON_HOLD_STOCK' || o.status === 'ON_HOLD_FRAUD',
    ).length;
    const courierBooked = orders.filter((o) => o.status === 'DISPATCHED').length;
    const handover = orders.filter(
      (o) => o.status === 'DELIVERED' || o.status === 'PARTIAL_DELIVERED',
    ).length;
    const cancelled = orders.filter(
      (o) => o.status === 'CANCELLED' || o.status === 'RETURNED',
    ).length;
    const processing = orders.filter(
      (o) =>
        o.status === 'ALLOCATED' ||
        o.status === 'PICKING' ||
        o.status === 'PICKED' ||
        o.status === 'PACKED',
    ).length;

    return { total, pending, inDelivery: courierBooked, courierBooked, delivered: handover, handover, processing, cancelled };
  }, [orders]);

  // Filter Orders by Tab and Search
  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      // Tab filter
      if (
        activeTab === 'PENDING' &&
        o.status !== 'PENDING' &&
        o.status !== 'ON_HOLD_STOCK' &&
        o.status !== 'ON_HOLD_FRAUD'
      )
        return false;
      if (
        activeTab === 'PROCESSING' &&
        o.status !== 'ALLOCATED' &&
        o.status !== 'PICKING' &&
        o.status !== 'PICKED' &&
        o.status !== 'PACKED'
      )
        return false;
      if (activeTab === 'COURIER_BOOKED' && o.status !== 'DISPATCHED') return false;
      if (
        activeTab === 'HANDOVER' &&
        o.status !== 'DELIVERED' &&
        o.status !== 'PARTIAL_DELIVERED'
      )
        return false;
      if (
        activeTab === 'CANCELLED' &&
        o.status !== 'CANCELLED' &&
        o.status !== 'RETURNED'
      )
        return false;

      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchId = (o.orderNumber || o.id).toLowerCase().includes(q);
        const matchCustomer = o.customer.toLowerCase().includes(q);
        const matchPhone = o.phone.toLowerCase().includes(q);
        const matchCourier = o.courier.toLowerCase().includes(q);
        const matchMemo = (o.memoCode || '').toLowerCase().includes(q);
        if (!matchId && !matchCustomer && !matchPhone && !matchCourier && !matchMemo) {
          return false;
        }
      }

      return true;
    });
  }, [orders, activeTab, searchQuery]);

  // Pagination Slice
  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const paginatedOrders = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredOrders.slice(start, start + pageSize);
  }, [filteredOrders, currentPage, pageSize]);

  // CSV Export
  const handleExportCsv = () => {
    const headers = [
      'Order ID',
      'Date',
      'Customer',
      'Phone',
      'Address',
      'Amount (BDT)',
      'Payment Method',
      'Payment Status',
      'Courier',
      'Status',
      'Memo Code',
      'Order Note',
    ];
    const rows = filteredOrders.map((o) => [
      `"${o.orderNumber || o.id}"`,
      `"${o.date}"`,
      `"${o.customer}"`,
      `"${o.phone}"`,
      `"${o.address.replace(/"/g, '""')}"`,
      o.amount,
      `"${o.paymentMethod || 'Cash on Delivery'}"`,
      `"${o.paymentStatus || 'Unpaid'}"`,
      `"${o.courier}"`,
      `"${o.status}"`,
      `"${o.memoCode || 'MEMO-DEFAULT'}"`,
      `"${(o.notes || '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`,
    ]);

    // Excel UTF-8 BOM prefix for clean characters
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fulfillio_orders_export_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onTriggerToast(`Exported ${filteredOrders.length} orders to Excel successfully.`);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'DELIVERED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
            Handover
          </span>
        );
      case 'PARTIAL_DELIVERED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-teal-500"></span>
            Partial Delivered
          </span>
        );
      case 'DISPATCHED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-500 dark:text-blue-400 border border-blue-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-400"></span>
            Courier Booked
          </span>
        );
      case 'PACKED':
      case 'ALLOCATED':
      case 'PICKING':
      case 'PICKED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400"></span>
            Processing
          </span>
        );
      case 'ON_HOLD_STOCK':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-orange-500"></span>
            On Hold (Stock)
          </span>
        );
      case 'ON_HOLD_FRAUD':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500"></span>
            On Hold (Review)
          </span>
        );
      case 'RETURNED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-purple-500"></span>
            Returned (RTO)
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-400"></span>
            Cancelled
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-500/10 text-sky-400 border border-sky-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-400"></span>
            Pending
          </span>
        );
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3.5 sm:gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-400">
              <Package className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-navy-900 dark:text-white">Orders</h1>
              <p className="text-xs text-slate-400 mt-0.5">Manage, track, and fulfill your customer orders.</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            disabled={isSyncing}
            onClick={handleSyncDatabase}
            className="flex-1 sm:flex-initial px-4 py-2.5 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer disabled:opacity-50"
            title="Upload cached local orders to PostgreSQL database"
          >
            <RefreshCw className={`h-4 w-4 text-emerald-600 dark:text-emerald-400 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Uploading...' : 'Sync to Database'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="flex-1 sm:flex-initial px-4 py-2.5 bg-white dark:bg-navy-900 hover:bg-slate-50 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer hover:border-orange-500/30"
            title="Export orders to Excel (.csv)"
          >
            <Download className="h-4 w-4 text-orange-600 dark:text-orange-400" />
            <span>Export to Excel</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!memoList || memoList.length === 0) {
                onTriggerToast('Cannot create order: Please create a custom Memo Template in Memo Designer (/merchant/memos) first.');
                return;
              }
              setIsCreateOrderOpen(true);
            }}
            className="flex-1 sm:flex-initial px-4 py-2.5 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-md shadow-orange-500/20 transition-all cursor-pointer active:scale-95"
          >
            <Plus className="h-4 w-4" />
            <span>Create Order</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Metrics Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {/* Card 1: Total Orders */}
        <div className="bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 rounded-xl shadow-xs p-3 sm:p-4 flex flex-col justify-between shadow-sm">
          <div className="flex justify-between items-start">
            <span className="text-[11px] sm:text-xs font-medium text-slate-400">Total Orders</span>
            <div className="p-1.5 bg-orange-500/10 border border-orange-500/30 rounded-lg text-orange-500">
              <Package className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </div>
          </div>
          <div className="mt-2.5 sm:mt-3">
            <div className="text-xl sm:text-2xl font-extrabold text-navy-900 dark:text-white">{stats.total}</div>
{stats.total > 0 ? (
              <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-emerald-500 font-medium mt-1 truncate">
                <TrendingUp className="h-3 w-3 shrink-0" />
                <span>+18.2%</span>
              </div>
            ) : (
              <div className="text-[10px] sm:text-[11px] text-slate-400 font-normal mt-1 truncate">
                <span>0 orders</span>
              </div>
            )}
          </div>
        </div>

        {/* Card 2: Pending Fulfillment */}
        <div className="bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 rounded-xl shadow-xs p-3 sm:p-4 flex flex-col justify-between shadow-sm">
          <div className="flex justify-between items-start">
            <span className="text-[11px] sm:text-xs font-medium text-slate-400">Pending</span>
            <div className="p-1.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-400">
              <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </div>
          </div>
          <div className="mt-2.5 sm:mt-3">
            <div className="text-xl sm:text-2xl font-extrabold text-navy-900 dark:text-white">{stats.pending}</div>
            <div className="text-[10px] sm:text-[11px] text-amber-400/90 font-medium mt-1 truncate">need attention</div>
          </div>
        </div>

        {/* Card 3: Courier Booked */}
        <div className="bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 rounded-xl shadow-xs p-3 sm:p-4 flex flex-col justify-between shadow-sm">
          <div className="flex justify-between items-start">
            <span className="text-[11px] sm:text-xs font-medium text-slate-400">Courier Booked</span>
            <div className="p-1.5 bg-blue-500/10 border border-blue-500/30 rounded-lg text-blue-400">
              <Truck className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </div>
          </div>
          <div className="mt-2.5 sm:mt-3">
            <div className="text-xl sm:text-2xl font-extrabold text-navy-900 dark:text-white">{stats.courierBooked}</div>
            <div className="text-[10px] sm:text-[11px] text-blue-400/90 font-medium mt-1 truncate">with courier</div>
          </div>
        </div>

        {/* Card 4: Handover */}
        <div className="bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 rounded-xl shadow-xs p-3 sm:p-4 flex flex-col justify-between shadow-sm">
          <div className="flex justify-between items-start">
            <span className="text-[11px] sm:text-xs font-medium text-slate-400">Handover</span>
            <div className="p-1.5 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </div>
          </div>
          <div className="mt-2.5 sm:mt-3">
            <div className="text-xl sm:text-2xl font-extrabold text-navy-900 dark:text-white">{stats.handover}</div>
            <div className="text-[10px] sm:text-[11px] text-slate-400 font-normal mt-1 truncate">{stats.handover > 0 ? '+12.4% completed' : 'No dispatches yet'}</div>
          </div>
        </div>
      </div>

      {/* Filter Toolbar & Tab Bar */}
      <div className="bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 rounded-xl shadow-xs p-3.5 sm:p-4 space-y-3.5 sm:space-y-4 shadow-sm">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
          <div>
            <h2 className="text-base font-bold text-navy-900 dark:text-white">All orders</h2>
            <p className="text-xs text-slate-400">{filteredOrders.length} orders matching your filters</p>
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto">
            <div className="relative flex-1 md:w-72">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search orders or customers..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-9 pr-3.5 py-1.5 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-navy-900 dark:text-white placeholder-slate-500 focus:outline-none focus:border-orange-500 transition-colors"
              />
            </div>

            <button
              onClick={() => {
                setSearchQuery('');
                setActiveTab('ALL');
                setCurrentPage(1);
              }}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400" />
              <span>Filters</span>
            </button>
          </div>
        </div>

        {/* Tab Filters */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-t border-slate-200 dark:border-white/10/80 pt-3 pb-1 -mx-1 px-1">
          <button
            onClick={() => {
              setActiveTab('ALL');
              setCurrentPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
              activeTab === 'ALL'
                ? 'bg-slate-100 dark:bg-navy-800 text-navy-900 dark:text-white border border-slate-200 dark:border-white/10'
                : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800/60'
            }`}
          >
            All Orders ({stats.total})
          </button>
          <button
            onClick={() => {
              setActiveTab('PENDING');
              setCurrentPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
              activeTab === 'PENDING'
                ? 'bg-slate-100 dark:bg-navy-800 text-navy-900 dark:text-white border border-slate-200 dark:border-white/10'
                : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800/60'
            }`}
          >
            Pending ({stats.pending})
          </button>
          <button
            onClick={() => {
              setActiveTab('PROCESSING');
              setCurrentPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
              activeTab === 'PROCESSING'
                ? 'bg-slate-100 dark:bg-navy-800 text-navy-900 dark:text-white border border-slate-200 dark:border-white/10'
                : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800/60'
            }`}
          >
            Processing ({stats.processing})
          </button>
          <button
            onClick={() => {
              setActiveTab('COURIER_BOOKED');
              setCurrentPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
              activeTab === 'COURIER_BOOKED'
                ? 'bg-slate-100 dark:bg-navy-800 text-navy-900 dark:text-white border border-slate-200 dark:border-white/10'
                : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800/60'
            }`}
          >
            Courier Booked ({stats.courierBooked})
          </button>
          <button
            onClick={() => {
              setActiveTab('HANDOVER');
              setCurrentPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
              activeTab === 'HANDOVER'
                ? 'bg-slate-100 dark:bg-navy-800 text-navy-900 dark:text-white border border-slate-200 dark:border-white/10'
                : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800/60'
            }`}
          >
            Handover ({stats.handover})
          </button>
          <button
            onClick={() => {
              setActiveTab('CANCELLED');
              setCurrentPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
              activeTab === 'CANCELLED'
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800/60'
            }`}
          >
            Cancelled ({stats.cancelled})
          </button>
        </div>

        {activeTab === 'CANCELLED' && (
          <div className="p-3.5 rounded-xl bg-orange-500/10 border border-orange-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-navy-900 dark:text-white">
            <div className="flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
              <span>
                Cancelled items are automatically restored to your available warehouse stock. View detailed storage bin allocations and cryptographic proof hashes.
              </span>
            </div>
            <Link
              href="/merchant/returns?tab=CANCELLED"
              className="text-orange-600 dark:text-orange-400 font-bold hover:underline shrink-0 flex items-center gap-1"
            >
              <span>Returns &amp; Cancellations Hub</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* Mobile Orders Card View (block md:hidden) */}
        <div className="block md:hidden space-y-2.5">
          {paginatedOrders.length === 0 ? (
            <div className="py-12 text-center text-slate-500 bg-slate-50/80 dark:bg-navy-950/60 rounded-xl border border-slate-200 dark:border-white/10">
              <Package className="h-8 w-8 mx-auto text-slate-600 mb-2" />
              <p className="text-xs">No orders found matching your filters.</p>
            </div>
          ) : (
            paginatedOrders.map((o) => (
              <MerchantExpandableCard
                key={o.id}
                statusBadge={getStatusBadge(o.status)}
                row1={
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <div className="p-1 bg-slate-100 dark:bg-navy-800 rounded text-emerald-400 shrink-0">
                      <Package className="h-3 w-3" />
                    </div>
                    <span className="font-mono font-bold text-navy-900 dark:text-white text-xs">
                      {o.orderNumber || `#${o.id}`}
                    </span>
                    <span className="text-[10px] text-slate-500 font-sans">
                      · {o.date}
                    </span>
                  </div>
                }
                row2={
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-xs text-navy-900 dark:text-white">{o.customer}</span>
                    <span className="text-slate-500 text-[11px]">·</span>
                    <span className="text-[11px] text-slate-400 font-medium">
                      {o.qty || 1} {o.qty === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                }
                row3={
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-extrabold text-navy-900 dark:text-white">
                      ৳{Number(o.amount).toLocaleString()}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                        o.paymentStatus === 'Paid'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : o.paymentStatus === 'Partial'
                          ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                          : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      {o.paymentStatus === 'Paid'
                        ? 'Paid (100%)'
                        : o.paymentStatus === 'Partial'
                        ? `Adv: ৳${o.advancePayment}`
                        : 'Unpaid (COD)'}
                    </span>
                    {o.advancePayment && o.advancePayment > 0 && (
                      <span className="text-[10px] font-mono text-emerald-400 font-medium">
                        Due: ৳{(o.codAmount ?? Math.max(0, o.amount - o.advancePayment)).toLocaleString()}
                      </span>
                    )}
                  </div>
                }
                expandedContent={
                  <div className="space-y-2.5">
                    {/* Customer Details Box with 1-tap Phone Call */}
                    <div className="p-2.5 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400 text-[11px]">Customer & Phone:</span>
                        <a
                          href={`tel:${o.phone}`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-orange-600 dark:text-orange-400 hover:text-emerald-300 font-mono font-bold text-xs inline-flex items-center gap-1"
                        >
                          <span>📞 {o.phone}</span>
                        </a>
                      </div>
                      {o.address && (
                        <div className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
                          <span className="text-slate-500">Address: </span>
                          {o.address}
                        </div>
                      )}
                      {o.notes && o.notes.trim() && (
                        <div className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-500/25 rounded-md px-2 py-1 leading-snug whitespace-pre-line">
                          <span className="font-bold">Note: </span>
                          {o.notes}
                        </div>
                      )}
                    </div>

                    {/* Courier & Delivery Grid */}
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="p-2 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10">
                        <span className="text-slate-500 text-[10px] uppercase font-semibold block">Courier</span>
                        <span className="font-semibold text-navy-900 dark:text-white block mt-0.5">{o.courier}</span>
                        <span className="text-slate-400 text-[10px]">Fee: ৳{o.deliveryFee ?? 60}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10">
                        <span className="text-slate-500 text-[10px] uppercase font-semibold block">Invoice Code</span>
                        <span className="font-mono font-semibold text-indigo-300 block mt-0.5">
                          {o.memoCode || 'MEMO-DEFAULT'}
                        </span>
                        <span className="text-slate-400 text-[10px]">
                          {o.paymentMethod || 'Cash on Delivery'}
                        </span>
                      </div>
                    </div>
                  </div>
                }
                actions={
                  <>
                    <Link
                      href={`/merchant/orders/${encodeURIComponent(getCleanOrderId(o))}`}
                      className="flex-1 min-w-[120px] py-2 px-3 rounded-lg bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-navy-900 dark:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors border border-slate-200/80 dark:border-white/10 cursor-pointer"
                    >
                      <span>View Full Details</span>
                    </Link>

                    <Link
                      href={`/print/memo/${encodeURIComponent(getCleanOrderId(o))}?memoCode=${encodeURIComponent(o.memoCode || 'MEMO-DEFAULT')}&customerName=${encodeURIComponent(o.customer)}&customerPhone=${encodeURIComponent(o.phone)}&customerAddress=${encodeURIComponent(o.address)}&codAmount=${o.amount}`}
                      className="flex-1 min-w-[120px] py-2 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-navy-700 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 hover:text-orange-600 dark:hover:text-orange-400 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      title="Print 2-in-1 4x6 Thermal Memo Slip"
                    >
                      <Printer className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
                      <span>Print 4x6&quot; Memo</span>
                    </Link>

                    {isOrderCancellable(o.status, o.courierStatus) && (
                      <button
                        type="button"
                        onClick={() => setCancellingOrder(o)}
                        className="flex-1 min-w-[120px] py-2 px-3 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/40 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span>Cancel Order</span>
                      </button>
                    )}
                  </>
                }
              />
            ))
          )}
        </div>

        {/* Desktop Orders Data Table (hidden md:block) */}
        <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200 dark:border-white/10">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-navy-950/70 text-slate-600 dark:text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-white/10">
              <tr>
                <th className="py-3 px-2.5 xl:px-3.5">Order</th>
                <th className="py-3 px-2.5 xl:px-3.5">Customer</th>
                <th className="py-3 px-2.5 xl:px-3.5">Date</th>
                <th className="py-3 px-2.5 xl:px-3.5">Amount</th>
                <th className="py-3 px-2.5 xl:px-3.5">Payment</th>
                <th className="py-3 px-2.5 xl:px-3.5">Delivery</th>
                <th className="py-3 px-2.5 xl:px-3.5">Status</th>
                <th className="py-3 px-2.5 xl:px-3.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-white/5 bg-white dark:bg-navy-900/60">
              {paginatedOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    No orders found matching your filters.
                  </td>
                </tr>
              ) : (
                paginatedOrders.map((o) => (
                  <tr
                    key={o.id}
                    onClick={() => router.push(`/merchant/orders/${encodeURIComponent(getCleanOrderId(o))}`)}
                    className="hover:bg-slate-50/80 dark:hover:bg-navy-800/40 cursor-pointer transition-colors group"
                  >
                    {/* ORDER ID & Items */}
                    <td className="py-3 px-2.5 xl:px-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="p-1.5 bg-slate-100 dark:bg-navy-800 rounded text-slate-500 dark:text-slate-400 group-hover:text-orange-600 dark:hover:text-orange-400 group-hover:bg-slate-200 dark:hover:bg-navy-700/80 transition-colors">
                          <Package className="h-3.5 w-3.5" />
                        </div>
                        <div>
                          <Link href={`/merchant/orders/${encodeURIComponent(getCleanOrderId(o))}`} className="font-mono font-bold text-navy-900 dark:text-white group-hover:text-orange-600 dark:hover:text-orange-400 transition-colors block">
                            {o.orderNumber?.startsWith('#') ? o.orderNumber : `#${o.orderNumber || o.id}`}
                          </Link>
                          <span className="text-[11px] text-slate-500 font-medium">
                            {o.qty || 1} {o.qty === 1 ? 'item' : 'items'}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* CUSTOMER */}
                    <td className="py-3 px-2.5 xl:px-3.5">
                      <div className="font-semibold text-navy-900 dark:text-white">{o.customer}</div>
                      <div className="text-[11px] font-mono text-slate-400">{o.phone}</div>
                    </td>

                    {/* DATE */}
                    <td className="py-3 px-2.5 xl:px-3.5 text-slate-700 dark:text-slate-300 font-medium">{o.date}</td>

                    {/* AMOUNT */}
                    <td className="py-3 px-2.5 xl:px-3.5">
                      <div className="font-bold text-navy-900 dark:text-white">৳{Number(o.amount).toLocaleString()}</div>
                      {o.advancePayment && o.advancePayment > 0 ? (
                        <div className="text-[10px] text-emerald-400 font-medium">
                          COD: ৳{(o.codAmount ?? Math.max(0, o.amount - o.advancePayment)).toLocaleString()}
                        </div>
                      ) : null}
                    </td>

                    {/* PAYMENT */}
                    <td className="py-3 px-2.5 xl:px-3.5">
                      <div className="text-navy-900 dark:text-white font-medium">{o.paymentMethod || 'Cash on Delivery'}</div>
                      <div
                        className={`text-[11px] font-semibold ${
                          o.paymentStatus === 'Paid'
                            ? 'text-emerald-400'
                            : o.paymentStatus === 'Partial'
                            ? 'text-sky-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {o.paymentStatus === 'Paid'
                          ? 'Paid (100%)'
                          : o.paymentStatus === 'Partial'
                          ? `Partial (Adv: ৳${o.advancePayment})`
                          : 'Unpaid (COD)'}
                      </div>
                    </td>

                    {/* DELIVERY */}
                    <td className="py-3 px-2.5 xl:px-3.5">
                      <div className="text-navy-900 dark:text-white font-semibold">{o.courier}</div>
                      <div className="text-[11px] text-slate-400">Charge: ৳{o.deliveryFee ?? 60}</div>
                    </td>

                    {/* STATUS */}
                    <td className="py-3 px-2.5 xl:px-3.5">{getStatusBadge(o.status)}</td>

                    {/* ACTION */}
                    <td className="py-3 px-2.5 xl:px-3.5 text-center" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-center gap-2">
                        <Link
                          href={`/print/memo/${encodeURIComponent(getCleanOrderId(o))}?memoCode=${encodeURIComponent(o.memoCode || 'MEMO-DEFAULT')}&customerName=${encodeURIComponent(o.customer)}&customerPhone=${encodeURIComponent(o.phone)}&customerAddress=${encodeURIComponent(o.address)}&codAmount=${o.amount}`}
                          className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-navy-700 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 hover:text-orange-600 dark:hover:text-orange-400 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                          title="Print 2-in-1 4x6 Thermal Memo Slip"
                        >
                          <Printer className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
                          <span>Print</span>
                        </Link>
                        {isOrderCancellable(o.status, o.courierStatus) && (
                          <button
                            type="button"
                            onClick={() => setCancellingOrder(o)}
                            className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/40 text-rose-600 dark:text-rose-400 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer"
                            title="Cancel order and restore stock"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-2 text-xs text-slate-400">
          <div className="text-center sm:text-left">
            Showing <span className="font-semibold text-navy-900 dark:text-white">{filteredOrders.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}</span> to{' '}
            <span className="font-semibold text-navy-900 dark:text-white">
              {Math.min(currentPage * pageSize, filteredOrders.length)}
            </span>{' '}
            of <span className="font-semibold text-navy-900 dark:text-white">{filteredOrders.length}</span> results
          </div>

          <div className="flex items-center gap-1.5 flex-wrap justify-center">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1.5 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 disabled:opacity-40 disabled:hover:bg-slate-100 dark:bg-navy-800 text-slate-700 dark:text-slate-300 rounded-lg font-medium transition-colors cursor-pointer"
            >
              &lt; Previous
            </button>

            {/* Mobile simplified page indicator */}
            <span className="sm:hidden px-2 py-1 text-slate-700 dark:text-slate-300 font-semibold text-xs">
              {currentPage} / {totalPages}
            </span>

            {/* Desktop page number buttons */}
            <div className="hidden sm:flex items-center gap-1">
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`h-7 w-7 rounded-lg font-semibold flex items-center justify-center transition-colors cursor-pointer ${
                    currentPage === page
                      ? 'bg-slate-100 text-slate-950 font-bold'
                      : 'bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {page}
                </button>
              ))}
            </div>

            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1.5 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 disabled:opacity-40 disabled:hover:bg-slate-100 dark:bg-navy-800 text-slate-700 dark:text-slate-300 rounded-lg font-medium transition-colors cursor-pointer"
            >
              Next &gt;
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Earnings Banner */}
      <div className="bg-emerald-500/10 dark:bg-emerald-950/30 border border-emerald-500/20 dark:border-emerald-500/30 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 text-emerald-800 dark:text-emerald-300">
          <div className="p-1.5 bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-lg shrink-0">
            <Package className="h-4 w-4" />
          </div>
          <span className="font-medium">Orders marked as delivered are automatically added to your COD earnings wallet.</span>
        </div>
        <Link
          href="/merchant/billing"
          className="text-orange-600 dark:text-orange-400 hover:text-orange-700 dark:hover:text-orange-300 font-bold inline-flex items-center gap-1 shrink-0 transition-colors"
        >
          <span>View COD Earnings &rarr;</span>
        </Link>
      </div>

      {/* Create Manual Order Modal */}
      {isCreateOrderOpen && (
        <CreateManualOrderModal
          isOpen={isCreateOrderOpen}
          onClose={() => setIsCreateOrderOpen(false)}
          products={products}
          memoList={memoList}
          baseHandlingFee={profile?.baseHandlingFee ?? 45}
          onCreateOrder={onCreateOrder}
          onTriggerToast={onTriggerToast}
        />
      )}

      {/* Cancel Order Confirmation Modal */}
      {cancellingOrder && (
        <CancelOrderModal
          isOpen={Boolean(cancellingOrder)}
          orderNumber={cancellingOrder.orderNumber || cancellingOrder.id}
          customerName={cancellingOrder.customer}
          amount={cancellingOrder.amount}
          qty={cancellingOrder.qty}
          onClose={() => setCancellingOrder(null)}
          onConfirm={async (reason) => {
            await onCancelOrder(cancellingOrder.orderNumber || cancellingOrder.id, reason);
            setCancellingOrder(null);
          }}
        />
      )}
    </div>
  );
}
