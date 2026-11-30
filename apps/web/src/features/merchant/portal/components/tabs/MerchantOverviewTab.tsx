'use client';

import React, { useState, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Package,
  ShoppingCart,
  Truck,
  Key,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  RotateCw,
  Plus,
  Banknote,
  AlertTriangle,
  BarChart3,
  PieChart as PieChartIcon,
  ShoppingBag,
  Tag,
  FileText,
  Wallet,
  Zap,
  RotateCcw,
} from 'lucide-react';
import { MerchantTab, MerchantOrderItem } from '../../types';
import { useMerchant } from '../../MerchantContext';
import { useMerchantEarnings } from '@/lib/hooks/useBilling';
import { MiniSparkline } from '@/features/admin/finance/components/MuiFinanceCharts';
import type { MerchantVelocityPoint } from './MuiMerchantCharts';

const MuiMerchantSalesChart = dynamic(
  () => import('./MuiMerchantCharts').then((m) => m.MuiMerchantSalesChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-[250px] w-full rounded-2xl bg-slate-100/70 dark:bg-navy-800/50 animate-pulse" />
    ),
  },
);

const MuiMerchantCodPieChart = dynamic(
  () => import('./MuiMerchantCharts').then((m) => m.MuiMerchantCodPieChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-[196px] w-[196px] mx-auto rounded-full bg-slate-100/70 dark:bg-navy-800/50 animate-pulse" />
    ),
  },
);

interface MerchantOverviewTabProps {
  memoCount: number;
  onSelectTab: (tab: MerchantTab) => void;
}

type MerchantTimeframe = 'today' | '7d' | '30d' | '3m' | '6m' | '1y';
type OrderQuickFilter = 'ALL' | 'PENDING' | 'IN_TRANSIT' | 'DELIVERED';

const TIMEFRAME_PILLS: Array<{ id: MerchantTimeframe; shortLabel: string; fullLabel: string }> = [
  { id: 'today', shortLabel: 'Today', fullLabel: 'Today (Live Hourly)' },
  { id: '7d', shortLabel: '7D', fullLabel: 'Last 7 Days' },
  { id: '30d', shortLabel: '30D', fullLabel: 'Last 30 Days' },
  { id: '3m', shortLabel: '3M', fullLabel: 'Last 3 Months' },
  { id: '6m', shortLabel: '6M', fullLabel: 'Last 6 Months' },
  { id: '1y', shortLabel: '1Y', fullLabel: 'This Year (12 Months)' },
];

function formatTaka(val: number): string {
  return `৳${Math.round(val || 0).toLocaleString('en-US')}`;
}

export function MerchantOverviewTab({ memoCount, onSelectTab }: MerchantOverviewTabProps) {
  const router = useRouter();
  const { profile, products, orders, asns } = useMerchant();
  const { data: billingData, refetch: refetchBilling } = useMerchantEarnings(
    profile.merchantCode,
    'ALL_TIME',
  );

  const [timeframe, setTimeframe] = useState<MerchantTimeframe>('7d');
  const [chartMode, setChartMode] = useState<'revenue' | 'orders'>('revenue');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [orderFilter, setOrderFilter] = useState<OrderQuickFilter>('ALL');
  const [productWidgetTab, setProductWidgetTab] = useState<'TOP_SELLING' | 'STOCK_ALERTS'>(
    'TOP_SELLING',
  );

  const handleRefresh = () => {
    setIsRefreshing(true);
    refetchBilling?.();
    setTimeout(() => {
      setIsRefreshing(false);
    }, 500);
  };

  // ---------------------------------------------------------------------------
  // E-Commerce Core Metrics & Live Calculations
  // ---------------------------------------------------------------------------
  const validOrders = useMemo(
    () =>
      orders.filter((o) => {
        const st = String(o.status || '').toUpperCase();
        return st !== 'CANCELLED' && st !== 'RETURNED';
      }),
    [orders],
  );

  const totalOrdersCount = orders.length;
  const totalGrossRevenue = validOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
  const avgOrderValue =
    validOrders.length > 0 ? Math.round(totalGrossRevenue / validOrders.length) : 0;

  const pendingOrdersCount = orders.filter((o) => {
    const st = String(o.status || '').toUpperCase();
    return st === 'PENDING' || st === 'ALLOCATED';
  }).length;
  const packedOrdersCount = orders.filter((o) => {
    const st = String(o.status || '').toUpperCase();
    return st === 'PICKING' || st === 'PICKED' || st === 'PACKED';
  }).length;
  const dispatchedOrdersCount = orders.filter(
    (o) => String(o.status || '').toUpperCase() === 'DISPATCHED',
  ).length;
  const deliveredOrdersCount = orders.filter((o) => {
    const st = String(o.status || '').toUpperCase();
    return st === 'DELIVERED' || st === 'PARTIAL_DELIVERED';
  }).length;
  const returnedOrdersCount = orders.filter(
    (o) => String(o.status || '').toUpperCase() === 'RETURNED',
  ).length;
  const terminalOrdersCount = deliveredOrdersCount + returnedOrdersCount;
  const deliveryRatePercent =
    terminalOrdersCount > 0 ? Math.round((deliveredOrdersCount / terminalOrdersCount) * 100) : 0;

  // Inventory & Catalog Metrics
  const totalStockUnits = products.reduce((sum, p) => sum + (Number(p.stock) || 0), 0);
  const totalInventoryValue = products.reduce(
    (sum, p) => sum + (Number(p.stock) || 0) * (Number(p.price) || 0),
    0,
  );
  const activeSkusCount = products.filter(
    (p) => p.status !== 'DRAFT' && !p.isDraft,
  ).length;
  const lowStockProducts = useMemo(
    () =>
      products.filter(
        (p) => p.status !== 'DRAFT' && !p.isDraft && (p.stock || 0) > 0 && (p.stock || 0) <= 15,
      ),
    [products],
  );
  const outOfStockProducts = useMemo(
    () =>
      products.filter(
        (p) => p.status !== 'DRAFT' && !p.isDraft && (p.stock || 0) === 0,
      ),
    [products],
  );

  // Real 3PL Financial Settlement Figures (sourced from /api/billing/earnings)
  const billingSummary = billingData?.summary;
  const estNetWalletBalance = billingSummary?.withdrawableTotal ?? 0;
  const estCourierFees = billingSummary?.totalDeliveryFees ?? 0;
  const estFulfillmentFees =
    (billingSummary?.totalHandlingFees ?? 0) + (billingSummary?.totalPackagingFees ?? 0);
  const realGrossBilling = billingSummary?.totalGrossEarnings ?? 0;
  const realNetEarned = billingSummary?.totalNetEarnings ?? 0;

  const netPercent =
    realGrossBilling > 0 ? Math.max(0, Math.round((realNetEarned / realGrossBilling) * 100)) : 0;
  const courierPercent =
    realGrossBilling > 0 ? Math.max(0, Math.round((estCourierFees / realGrossBilling) * 100)) : 0;
  const feePercent =
    realGrossBilling > 0 ? Math.max(0, 100 - netPercent - courierPercent) : 0;

  // Time-series velocity data
  const velocityData: MerchantVelocityPoint[] = useMemo(() => {
    const now = new Date();
    const parseOrderDate = (o: MerchantOrderItem): Date | null => {
      const raw = (o as any).createdAt || o.date;
      if (!raw) return null;
      const d = new Date(raw);
      return Number.isNaN(d.getTime()) ? null : d;
    };

    const parsedOrders = validOrders.map((o) => ({
      order: o,
      dt: parseOrderDate(o),
      amt: Number(o.amount) || 0,
    }));

    if (timeframe === 'today') {
      const slots = [0, 3, 6, 9, 12, 15, 18, 21];
      const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
      return slots.map((hr) => {
        const label =
          hr === 0 ? '12AM' : hr < 12 ? `${hr}AM` : hr === 12 ? '12PM' : `${hr - 12}PM`;
        const matches = parsedOrders.filter(({ dt }) => {
          if (!dt) return false;
          const k = `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}`;
          return k === todayKey && dt.getHours() >= hr && dt.getHours() < hr + 3;
        });
        return {
          label,
          amount: Math.round(matches.reduce((s, m) => s + m.amt, 0)),
          orderCount: matches.length,
        };
      });
    }

    if (timeframe === '7d') {
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i));
        const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
        const matches = parsedOrders.filter(
          ({ dt }) => dt && `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}` === key,
        );
        return {
          label: d.toLocaleDateString('en-US', { weekday: 'short' }),
          amount: Math.round(matches.reduce((s, m) => s + m.amt, 0)),
          orderCount: matches.length,
        };
      });
    }

    if (timeframe === '30d') {
      const DAY_MS = 24 * 60 * 60 * 1000;
      return Array.from({ length: 4 }, (_, w) => {
        const bucketEnd = new Date(now.getTime() - (3 - w) * 7 * DAY_MS);
        const bucketStart = new Date(bucketEnd.getTime() - 7 * DAY_MS);
        const matches = parsedOrders.filter(
          ({ dt }) => dt && dt.getTime() > bucketStart.getTime() && dt.getTime() <= bucketEnd.getTime(),
        );
        return {
          label: bucketStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          amount: Math.round(matches.reduce((s, m) => s + m.amt, 0)),
          orderCount: matches.length,
        };
      });
    }

    const monthsCount = timeframe === '3m' ? 3 : timeframe === '6m' ? 6 : 12;
    return Array.from({ length: monthsCount }, (_, idx) => {
      const target = new Date(now.getFullYear(), now.getMonth() - (monthsCount - 1 - idx), 1);
      const matches = parsedOrders.filter(
        ({ dt }) =>
          dt && dt.getFullYear() === target.getFullYear() && dt.getMonth() === target.getMonth(),
      );
      return {
        label: target.toLocaleDateString('en-US', { month: 'short' }),
        amount: Math.round(matches.reduce((s, m) => s + m.amt, 0)),
        orderCount: matches.length,
      };
    });
  }, [timeframe, validOrders]);

  const sparklines = useMemo(
    () => ({
      revenue: velocityData.map((d) => d.amount),
      orders: velocityData.map((d) => d.orderCount),
    }),
    [velocityData],
  );

  // Filtered Recent Orders
  const filteredRecentOrders = useMemo(() => {
    const list = orders.filter((o) => {
      const st = String(o.status || '').toUpperCase();
      if (orderFilter === 'ALL') return true;
      if (orderFilter === 'PENDING') {
        return (
          st === 'PENDING' ||
          st === 'ALLOCATED' ||
          st === 'PICKING' ||
          st === 'PICKED' ||
          st === 'PACKED'
        );
      }
      if (orderFilter === 'IN_TRANSIT') return st === 'DISPATCHED';
      if (orderFilter === 'DELIVERED') {
        return st === 'DELIVERED' || st === 'PARTIAL_DELIVERED';
      }
      return true;
    });
    return list.slice(0, 6);
  }, [orders, orderFilter]);

  // Top Selling Products
  const topSellingProducts = useMemo(() => {
    return [...products]
      .filter((p) => p.status !== 'DRAFT' && !p.isDraft)
      .map((p) => {
        const matchingOrders = validOrders.filter(
          (o) =>
            o.productId === p.id ||
            (o.items && o.items.toLowerCase().includes(p.title.toLowerCase())),
        );
        const unitsSold =
          matchingOrders.reduce((acc, o) => acc + (Number(o.qty) || 1), 0) ||
          p.totalOrders ||
          0;
        const revenue = unitsSold * (Number(p.price) || 0);
        return { ...p, unitsSold, revenue };
      })
      .sort((a, b) => b.revenue - a.revenue || b.stock - a.stock)
      .slice(0, 5);
  }, [products, validOrders]);

  // Category Breakdown
  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { count: number; stock: number; value: number }>();
    products.forEach((p) => {
      const cat = p.category || 'Fashion & Apparel';
      const curr = map.get(cat) || { count: 0, stock: 0, value: 0 };
      curr.count += 1;
      curr.stock += Number(p.stock) || 0;
      curr.value += (Number(p.stock) || 0) * (Number(p.price) || 0);
      map.set(cat, curr);
    });
    const entries = Array.from(map.entries()).map(([name, stats]) => ({ name, ...stats }));
    const totalVal = entries.reduce((s, e) => s + e.value, 0) || 1;
    return entries
      .sort((a, b) => b.value - a.value)
      .slice(0, 4)
      .map((e) => ({
        ...e,
        sharePercent: Math.max(5, Math.round((e.value / totalVal) * 100)),
      }));
  }, [products]);

  const activeTimeframeLabel =
    TIMEFRAME_PILLS.find((t) => t.id === timeframe)?.fullLabel || 'Last 7 Days';

  // Pure informative Status Badge (NEVER a button)
  const renderOrderStatusBadge = (status: MerchantOrderItem['status']) => {
    switch (status) {
      case 'DELIVERED':
        return (
          <span className="inline-flex items-center justify-center text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full border select-none bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
            Delivered
          </span>
        );
      case 'DISPATCHED':
        return (
          <span className="inline-flex items-center justify-center text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full border select-none bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30">
            In Transit
          </span>
        );
      case 'PICKED':
      case 'PACKED':
        return (
          <span className="inline-flex items-center justify-center text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full border select-none bg-indigo-50 dark:bg-indigo-600/10 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30">
            {status}
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center justify-center text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full border select-none bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30">
            Cancelled
          </span>
        );
      case 'PENDING':
      case 'ALLOCATED':
      default:
        return (
          <span className="inline-flex items-center justify-center text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full border select-none bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30">
            {status === 'ALLOCATED' ? 'Allocated' : 'Pending'}
          </span>
        );
    }
  };

  const stockAlertCount = lowStockProducts.length + outOfStockProducts.length;

  return (
    <div className="space-y-6">
      {/* =====================================================================
          1. CLEAN TOP BAR & PILL TIMEFRAME ROW (Quantro style)
      ===================================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-extrabold tracking-tight text-navy-900 dark:text-white">
              {profile.storeName || 'Store Overview'}
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 select-none">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>Live · {profile.merchantCode}</span>
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Welcome back,{' '}
            <strong className="text-navy-900 dark:text-slate-200 font-semibold">
              {profile.ownerName || 'Partner'}
            </strong>
            . Track your sales, COD payouts, and live warehouse stock.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectTab('orders')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-navy-900 dark:bg-orange-600 hover:bg-navy-800 dark:hover:bg-orange-500 text-xs font-bold text-white shadow-sm transition-all cursor-pointer active:scale-95"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Manage Orders</span>
          </button>

          <Link
            href="/merchant/products/new"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/15 text-xs font-bold text-navy-900 dark:text-slate-100 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
            <span>Add Product</span>
          </Link>

          <button
            type="button"
            onClick={handleRefresh}
            title="Refresh store metrics"
            className="p-2 rounded-full bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/15 text-slate-500 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
          >
            <RotateCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-orange-500' : ''}`} />
          </button>
        </div>
      </div>

      {/* Compact Timeframe Pill Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center p-1 rounded-full bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 shadow-2xs gap-0.5">
          {TIMEFRAME_PILLS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTimeframe(opt.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                timeframe === opt.id
                  ? 'bg-orange-600 text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
              }`}
            >
              {opt.shortLabel}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onSelectTab('billing')}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/25 text-xs font-bold text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer"
        >
          <Wallet className="w-3.5 h-3.5" />
          <span>Claimable: {formatTaka(estNetWalletBalance)}</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* =====================================================================
          2. ROW 1: 4 SIGNATURE QUANTRO + FINEXY HERO KPI CARDS
      ===================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Vibrant Orange Hero Card (Gross Sales) */}
        <div className="p-5 rounded-3xl bg-gradient-to-br from-orange-500 via-orange-600 to-amber-600 text-white shadow-lg shadow-orange-500/20 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-9 h-9 rounded-2xl bg-white/15 flex items-center justify-center">
              <Banknote className="w-4 h-4 text-white" />
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/15">
              Gross Sales
            </span>
          </div>
          <div className="flex items-end justify-between gap-2 mt-4">
            <div>
              <div className="text-2xl sm:text-[26px] font-black tracking-tight font-mono leading-none">
                {formatTaka(totalGrossRevenue)}
              </div>
              <div className="text-[11px] text-white/85 mt-1.5 font-medium">
                {validOrders.length} active · AOV {formatTaka(avgOrderValue)}
              </div>
            </div>
            <MiniSparkline values={sparklines.revenue} color="#ffffff" id="m-hero-sales" />
          </div>
        </div>

        {/* Card 2: Claimable COD Payout */}
        <div className="p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-9 h-9 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('billing')}
              className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span>Withdraw</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
          <div className="mt-4">
            <div className="text-2xl sm:text-[26px] font-black tracking-tight text-emerald-600 dark:text-emerald-400 font-mono leading-none">
              {formatTaka(estNetWalletBalance)}
            </div>
            <div className="text-[11px] text-slate-400 mt-1.5 font-mono flex items-center gap-1.5 flex-wrap">
              <span>Wallet {formatTaka(billingSummary?.availableBalance ?? 0)}</span>
              <span>·</span>
              <span>Hold {formatTaka(billingSummary?.pendingEarnings ?? 0)}</span>
            </div>
          </div>
        </div>

        {/* Card 3: Store Orders */}
        <div className="p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-9 h-9 rounded-2xl bg-slate-100 dark:bg-navy-800 text-navy-900 dark:text-white flex items-center justify-center">
              <ShoppingCart className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-semibold text-slate-400">Store Orders</span>
          </div>
          <div className="flex items-end justify-between gap-2 mt-4">
            <div>
              <div className="text-2xl sm:text-[26px] font-black tracking-tight text-navy-900 dark:text-white font-mono leading-none">
                {totalOrdersCount.toLocaleString()}
              </div>
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-1.5">
                {terminalOrdersCount > 0
                  ? `${deliveryRatePercent}% delivered`
                  : `${pendingOrdersCount + packedOrdersCount} processing`}
              </div>
            </div>
            <MiniSparkline values={sparklines.orders} color="#f97316" id="m-hero-orders" />
          </div>
        </div>

        {/* Card 4: Warehouse Inventory */}
        <div className="p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-9 h-9 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Boxes className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-semibold text-slate-400">
              {activeSkusCount} Active SKUs
            </span>
          </div>
          <div className="mt-4">
            <div className="text-2xl sm:text-[26px] font-black tracking-tight text-navy-900 dark:text-white font-mono leading-none">
              {totalStockUnits.toLocaleString()}{' '}
              <span className="text-xs font-semibold text-slate-400 font-sans">units</span>
            </div>
            <div className="text-[11px] mt-1.5 flex items-center gap-1.5 flex-wrap">
              {stockAlertCount > 0 ? (
                <span className="text-amber-600 dark:text-amber-400 font-bold inline-flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  {lowStockProducts.length} low · {outOfStockProducts.length} out
                </span>
              ) : (
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  {formatTaka(totalInventoryValue)} stock value
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* =====================================================================
          3. ROW 2: MAIN BENTO ANALYTICS (8 COLS VELOCITY + 4 COLS COD PIE)
      ===================================================================== */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left: Sales & Order Velocity (8 cols) */}
        <div className="xl:col-span-8 p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-navy-900 dark:text-white">
                  Sales &amp; Order Velocity
                </h2>
                <p className="text-[11px] text-slate-400">{activeTimeframeLabel}</p>
              </div>
            </div>

            <div className="flex items-center p-1 rounded-full bg-slate-100 dark:bg-navy-950 border border-slate-200/80 dark:border-white/10 text-[11px] font-bold">
              {(
                [
                  { id: 'revenue', label: 'Revenue' },
                  { id: 'orders', label: 'Orders' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setChartMode(tab.id)}
                  className={`px-3.5 py-1 rounded-full transition-all cursor-pointer ${
                    chartMode === tab.id
                      ? 'bg-navy-900 dark:bg-orange-600 text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <MuiMerchantSalesChart
            data={velocityData}
            mode={chartMode}
            hasSales={totalGrossRevenue > 0}
          />

          {/* Compact 4-Stage Fulfillment Funnel Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-slate-100 dark:border-white/10 text-center">
            <div className="px-2 py-2 rounded-2xl bg-amber-500/5">
              <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 block">
                Pending
              </span>
              <strong className="text-xs font-mono font-extrabold text-amber-600 dark:text-amber-400">
                {pendingOrdersCount}
              </strong>
            </div>
            <div className="px-2 py-2 rounded-2xl bg-orange-500/5">
              <span className="text-[10px] font-semibold text-orange-600 dark:text-orange-400 block">
                Packing
              </span>
              <strong className="text-xs font-mono font-extrabold text-orange-600 dark:text-orange-400">
                {packedOrdersCount}
              </strong>
            </div>
            <div className="px-2 py-2 rounded-2xl bg-sky-500/5">
              <span className="text-[10px] font-semibold text-sky-600 dark:text-sky-400 block">
                In Transit
              </span>
              <strong className="text-xs font-mono font-extrabold text-sky-600 dark:text-sky-400">
                {dispatchedOrdersCount}
              </strong>
            </div>
            <div className="px-2 py-2 rounded-2xl bg-emerald-500/5">
              <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 block">
                Delivered
              </span>
              <strong className="text-xs font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                {deliveredOrdersCount}{' '}
                {terminalOrdersCount > 0 && (
                  <span className="text-[10px] font-normal">({deliveryRatePercent}%)</span>
                )}
              </strong>
            </div>
          </div>
        </div>

        {/* Right: COD Settlement Solid Pie Chart (4 cols) */}
        <div className="xl:col-span-4 p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-navy-800 flex items-center justify-center text-navy-900 dark:text-white">
                <PieChartIcon className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-navy-900 dark:text-white">
                  COD Settlement
                </h2>
                <p className="text-[11px] text-slate-400">Net earnings vs deductions</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectTab('billing')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-navy-800 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 text-[11px] font-bold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            >
              <span>Payouts</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          <div className="py-1">
            <MuiMerchantCodPieChart
              netEarned={realNetEarned}
              courierFees={estCourierFees}
              fulfillmentFees={estFulfillmentFees}
            />
          </div>

          {/* Clean Quantro-style Legend Rows */}
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/10">
            {[
              {
                label: 'Net Payout',
                amount: formatTaka(realNetEarned),
                pct: netPercent,
                dot: 'bg-emerald-500',
              },
              {
                label: 'Courier Charges',
                amount: `-${formatTaka(estCourierFees)}`,
                pct: courierPercent,
                dot: 'bg-amber-500',
              },
              {
                label: '3PL Pick & Pack',
                amount: `-${formatTaka(estFulfillmentFees)}`,
                pct: feePercent,
                dot: 'bg-rose-500',
              },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 font-medium text-slate-600 dark:text-slate-300">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${row.dot}`} />
                  <span>{row.label}</span>
                </span>
                <span className="flex items-center gap-2.5 font-mono">
                  <span className="text-navy-900 dark:text-white font-bold">{row.amount}</span>
                  <span className="text-[11px] text-slate-400 w-8 text-right">{row.pct}%</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* =====================================================================
          4. ROW 3: RECENT ORDERS TABLE (7 COLS) + CATALOG PERFORMANCE (5 COLS)
      ===================================================================== */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left: Recent Customer Orders (7 cols) */}
        <div className="xl:col-span-7 p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center">
                  <ShoppingCart className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-navy-900 dark:text-white">
                    Recent Orders
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Click any order to inspect live fulfillment
                  </p>
                </div>
              </div>

              <div className="flex items-center p-1 rounded-full bg-slate-100 dark:bg-navy-950 border border-slate-200/80 dark:border-white/10 text-[11px] font-bold">
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'PENDING', label: 'Processing' },
                    { id: 'IN_TRANSIT', label: 'Shipped' },
                    { id: 'DELIVERED', label: 'Delivered' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOrderFilter(tab.id)}
                    className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                      orderFilter === tab.id
                        ? 'bg-navy-900 dark:bg-orange-600 text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200/70 dark:border-white/10">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-navy-950 border-b border-slate-200/70 dark:border-white/10 text-[11px] uppercase font-bold tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-3.5">Order</th>
                    <th className="py-2.5 px-3.5">Customer</th>
                    <th className="py-2.5 px-3.5 hidden sm:table-cell">Item</th>
                    <th className="py-2.5 px-3.5 text-right">Amount</th>
                    <th className="py-2.5 px-3.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/10 text-xs">
                  {filteredRecentOrders.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        No matching orders found.
                      </td>
                    </tr>
                  ) : (
                    filteredRecentOrders.map((ord) => (
                      <tr
                        key={ord.id}
                        onClick={() => router.push(`/merchant/orders/${ord.id}`)}
                        className="hover:bg-slate-50/80 dark:hover:bg-navy-800/40 transition-colors cursor-pointer group"
                      >
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <span className="font-mono font-bold text-navy-900 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors block">
                            {ord.orderNumber || ord.id}
                          </span>
                          <span className="text-[10px] text-slate-400">{ord.date}</span>
                        </td>
                        <td className="py-3 px-3.5">
                          <span className="font-semibold text-navy-900 dark:text-white block truncate max-w-[130px]">
                            {ord.customer}
                          </span>
                          <span className="text-[10px] text-slate-400 block truncate max-w-[130px]">
                            {ord.courier || 'Steadfast'}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 hidden sm:table-cell">
                          <span className="text-slate-700 dark:text-slate-300 font-medium block truncate max-w-[150px]">
                            {ord.items}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            Qty {ord.qty} · {ord.memoCode}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          <span className="font-mono font-bold text-navy-900 dark:text-white block">
                            {formatTaka(Number(ord.amount) || 0)}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {ord.paymentMethod || 'COD'}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-center whitespace-nowrap">
                          {renderOrderStatusBadge(ord.status)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-xs">
            <span className="text-slate-400">
              Showing {filteredRecentOrders.length} of {orders.length} orders
            </span>
            <button
              type="button"
              onClick={() => onSelectTab('orders')}
              className="font-bold text-orange-600 dark:text-orange-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span>View All Orders</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right: Catalog Performance & Stock Alerts (5 cols) */}
        <div className="xl:col-span-5 p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center">
                  <Package className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-navy-900 dark:text-white">
                    Catalog Health
                  </h2>
                  <p className="text-[11px] text-slate-400">Top sellers &amp; low stock</p>
                </div>
              </div>

              <div className="flex items-center p-1 rounded-full bg-slate-100 dark:bg-navy-950 border border-slate-200/80 dark:border-white/10 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setProductWidgetTab('TOP_SELLING')}
                  className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                    productWidgetTab === 'TOP_SELLING'
                      ? 'bg-navy-900 dark:bg-orange-600 text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
                  }`}
                >
                  Top Selling
                </button>
                <button
                  type="button"
                  onClick={() => setProductWidgetTab('STOCK_ALERTS')}
                  className={`px-3 py-1 rounded-full transition-all flex items-center gap-1 cursor-pointer ${
                    productWidgetTab === 'STOCK_ALERTS'
                      ? 'bg-navy-900 dark:bg-orange-600 text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
                  }`}
                >
                  <span>Alerts</span>
                  {stockAlertCount > 0 && (
                    <span className="px-1.5 rounded-full text-[10px] bg-amber-500/20 text-amber-600 dark:text-amber-300">
                      {stockAlertCount}
                    </span>
                  )}
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-white/10">
              {productWidgetTab === 'TOP_SELLING' ? (
                topSellingProducts.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No active products in catalog yet.
                  </div>
                ) : (
                  topSellingProducts.map((prod) => {
                    const isOut = (prod.stock || 0) === 0;
                    const isLow = !isOut && (prod.stock || 0) <= 15;
                    return (
                      <div
                        key={prod.id}
                        onClick={() => router.push(`/merchant/products/${prod.id}`)}
                        className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-navy-800/40 px-2 -mx-2 rounded-xl transition-colors cursor-pointer group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-navy-800 border border-slate-200/70 dark:border-white/10 flex items-center justify-center overflow-hidden shrink-0">
                            {prod.imageUrl ? (
                              <img
                                src={prod.imageUrl}
                                alt={prod.title}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Package className="h-4 w-4 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-xs font-bold text-navy-900 dark:text-white truncate group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
                              {prod.title}
                            </h4>
                            <div className="text-[11px] text-slate-400 font-mono truncate">
                              {prod.sku} · {formatTaka(prod.price || 0)}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span
                            className={`inline-flex items-center justify-center text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full border select-none ${
                              isOut
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                                : isLow
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                            }`}
                          >
                            {isOut ? 'Out' : `${prod.stock} left`}
                          </span>
                          <span className="block text-[10px] text-slate-400 mt-0.5 font-mono">
                            Bin {prod.bin || 'A-01'}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )
              ) : [...outOfStockProducts, ...lowStockProducts].length === 0 ? (
                <div className="py-10 text-center space-y-1.5">
                  <CheckCircle2 className="h-7 w-7 text-emerald-500 mx-auto" />
                  <p className="text-xs font-bold text-navy-900 dark:text-white">
                    All SKUs Healthy
                  </p>
                  <p className="text-[11px] text-slate-400">
                    No products below the 15-unit reorder threshold.
                  </p>
                </div>
              ) : (
                [...outOfStockProducts, ...lowStockProducts].slice(0, 5).map((prod) => {
                  const isOut = (prod.stock || 0) === 0;
                  return (
                    <div
                      key={prod.id}
                      onClick={() => router.push(`/merchant/products/${prod.id}`)}
                      className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-navy-800/40 px-2 -mx-2 rounded-xl transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-navy-900 dark:text-white truncate">
                          {prod.title}
                        </h4>
                        <span className="text-[11px] font-mono text-slate-400">
                          {prod.sku} · Bin {prod.bin || 'A-01'}
                        </span>
                      </div>
                      <span
                        className={`inline-flex items-center justify-center text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full border select-none shrink-0 ${
                          isOut
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                        }`}
                      >
                        {isOut ? '0 Left' : `${prod.stock} Left`}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => onSelectTab('inbound')}
              className="font-semibold text-slate-500 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
            >
              + Restock ASN ({asns.length})
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('products')}
              className="font-bold text-orange-600 dark:text-orange-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span>Manage Catalog</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* =====================================================================
          5. ROW 4: STOCK BY CATEGORY (7 COLS) + STORE LAUNCHPAD (5 COLS)
      ===================================================================== */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left: Stock Valuation by Category (7 cols) */}
        <div className="xl:col-span-7 p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center">
                <Tag className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-navy-900 dark:text-white">
                  Inventory Valuation by Category
                </h2>
                <p className="text-[11px] text-slate-400">
                  Total stock value: {formatTaka(totalInventoryValue)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectTab('categories')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-navy-800 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 text-[11px] font-bold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            >
              <span>Categories</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          <div className="space-y-3.5 flex-1">
            {categoryBreakdown.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No category data available yet.
              </div>
            ) : (
              categoryBreakdown.map((cat) => (
                <div key={cat.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-navy-900 dark:text-white truncate max-w-[200px]">
                      {cat.name}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {cat.stock} units ·{' '}
                      <strong className="text-navy-900 dark:text-white">
                        {formatTaka(cat.value)}
                      </strong>
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-navy-950 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-orange-600 to-amber-400"
                      style={{ width: `${cat.sharePercent}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: Store Quick Launchpad (5 cols) */}
        <div className="xl:col-span-5 p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-navy-800 text-navy-900 dark:text-white flex items-center justify-center">
              <Zap className="w-4 h-4 text-orange-500" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-navy-900 dark:text-white">
                Store Tools &amp; Automation
              </h2>
              <p className="text-[11px] text-slate-400">Direct portal shortcuts</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 flex-1">
            {[
              {
                label: 'Branded Memos',
                sub: `${memoCount || 1} active template(s)`,
                tab: 'memo-designer' as MerchantTab,
                icon: FileText,
                accent: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
              },
              {
                label: 'Inbound ASNs',
                sub: `${asns.length} shipment(s)`,
                tab: 'inbound' as MerchantTab,
                icon: Truck,
                accent: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
              },
              {
                label: 'API & Webhooks',
                sub: 'Woo & Shopify sync',
                tab: 'api-keys' as MerchantTab,
                icon: Key,
                accent: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
              },
              {
                label: 'Returns Portal',
                sub: `${returnedOrdersCount} returned order(s)`,
                tab: 'returns' as MerchantTab,
                icon: RotateCcw,
                accent: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
              },
            ].map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.label}
                  type="button"
                  onClick={() => onSelectTab(tool.tab)}
                  className="p-3 rounded-2xl bg-slate-50/80 dark:bg-navy-950/60 border border-slate-200/60 dark:border-white/10 hover:border-orange-500/40 hover:bg-orange-500/[0.03] transition-all text-left group cursor-pointer flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center ${tool.accent}`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <ArrowUpRight className="w-3 h-3 text-slate-400 group-hover:text-orange-500 transition-colors" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-navy-900 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
                      {tool.label}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{tool.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
