'use client';

import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  Printer,
  Plus,
  RotateCw,
  Store,
  AlertCircle,
  Banknote,
  TrendingUp,
  TrendingDown,
  Wallet,
  Receipt,
  Info,
} from 'lucide-react';
import {
  CompanyFinanceEntryDto,
  FinanceEntryType,
  FinanceTimeframePreset,
} from '@fulfillio/contracts';
import { useAdminFinanceAnalytics } from '@/lib/hooks/useBilling';
import { CodSettlementSection } from './components/CodSettlementSection';
import {
  RevenueExpenseBreakdown,
  FinanceLedgerTable,
} from './components/CompanyProfitLossSection';
import {
  PerformanceTrendChart,
  MerchantBreakdownTable,
} from './components/OrderVolumeAndMerchantsSection';
import { MiniSparkline } from './components/MuiFinanceCharts';
import { FinanceEntryModal } from './components/modals/FinanceEntryModal';

const PRESET_OPTIONS: Array<{ id: FinanceTimeframePreset; label: string }> = [
  { id: 'TODAY', label: 'Today' },
  { id: 'LAST_7_DAYS', label: '7D' },
  { id: 'THIS_MONTH', label: 'This Month' },
  { id: 'LAST_30_DAYS', label: '30D' },
  { id: 'ALL_TIME', label: 'All Time' },
  { id: 'CUSTOM', label: 'Custom' },
];

function getDefaultMonthStart(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

function getTodayDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function formatTaka(val: number): string {
  return `৳${Math.round(val || 0).toLocaleString('en-US')}`;
}

export function FinanceAnalyticsHub() {
  const [preset, setPreset] = useState<FinanceTimeframePreset>('THIS_MONTH');
  const [customStart, setCustomStart] = useState<string>(getDefaultMonthStart);
  const [customEnd, setCustomEnd] = useState<string>(getTodayDateString);
  const [selectedMerchantId, setSelectedMerchantId] = useState<string>('ALL');
  const [activeTableTab, setActiveTableTab] = useState<'merchants' | 'ledger'>('merchants');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalDefaultType, setModalDefaultType] = useState<FinanceEntryType>(
    FinanceEntryType.EXPENSE,
  );
  const [editingEntry, setEditingEntry] = useState<CompanyFinanceEntryDto | null>(null);

  const queryParams = useMemo(
    () => ({
      preset,
      startDate: preset === 'CUSTOM' ? customStart : undefined,
      endDate: preset === 'CUSTOM' ? customEnd : undefined,
      merchantId: selectedMerchantId !== 'ALL' ? selectedMerchantId : undefined,
    }),
    [preset, customStart, customEnd, selectedMerchantId],
  );

  const { data, isLoading, isFetching, isError, error, refetch } =
    useAdminFinanceAnalytics(queryParams);

  const sparklines = useMemo(() => {
    const b = data?.orderVolume?.buckets || [];
    return {
      rev: b.map((x) => x.revenue3pl),
      cod: b.map((x) => x.grossCod),
      profit: b.map((x) => x.netProfit),
    };
  }, [data]);

  const handleOpenNewEntry = (defaultType: FinanceEntryType) => {
    setEditingEntry(null);
    setModalDefaultType(defaultType);
    setIsModalOpen(true);
  };

  const handleEditEntry = (entry: CompanyFinanceEntryDto) => {
    setEditingEntry(entry);
    setModalDefaultType(entry.type);
    setIsModalOpen(true);
  };

  const handleExportCsv = () => {
    if (!data) return;

    const escapeCsv = (val: unknown) => {
      const s = String(val ?? '');
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const lines: string[] = [];
    lines.push('FULFILLIO FINANCE & ANALYTICS REPORT');
    lines.push(`Period,${escapeCsv(data.filter.label)}`);
    lines.push(`Merchant,${escapeCsv(data.filter.merchantName || 'All Merchants')}`);
    lines.push('');

    lines.push('SUMMARY');
    lines.push('Metric,Amount (BDT)');
    lines.push(`COD Collected,${data.codSettlement.totalOrderBillCollected}`);
    lines.push(`3PL & Courier Fees,${data.codSettlement.totalPlatformFeesDeducted}`);
    lines.push(`Merchant Net Payable,${data.codSettlement.merchantNetPayable}`);
    lines.push(`Paid to Merchants,${data.codSettlement.totalPaidToMerchants}`);
    lines.push(`Unpaid Merchant Liability,${data.codSettlement.totalUnpaidMerchantLiability}`);
    lines.push(`Gross 3PL Revenue,${data.companyProfitLoss.gross3plRevenue}`);
    lines.push(`Operating Expenses,${data.companyProfitLoss.totalOperatingExpenses}`);
    lines.push(`Net Profit / Loss,${data.companyProfitLoss.netProfit}`);
    lines.push(`Net Margin %,${data.companyProfitLoss.netMarginPercentage}%`);
    lines.push('');

    lines.push('MERCHANT BREAKDOWN');
    lines.push(
      'Code,Name,Total Orders,Delivered,Returned,COD Collected,Handling,Packaging,Delivery,Total 3PL Fees,Merchant Net,Paid Out,Unpaid Due',
    );
    for (const m of data.merchantBreakdown) {
      lines.push(
        [
          escapeCsv(m.merchantCode),
          escapeCsv(m.merchantName),
          m.totalOrders,
          m.deliveredOrders,
          m.returnedOrders,
          m.grossCodCollected,
          m.handlingFees,
          m.packagingFees,
          m.deliveryFees,
          m.total3plFees,
          m.merchantNetEarned,
          m.totalPaidOut,
          m.currentUnpaidDue,
        ].join(','),
      );
    }
    lines.push('');

    lines.push('FINANCE LEDGER');
    lines.push('Code,Date,Type,Category,Title,Merchant,Payment Method,Reference,Amount');
    for (const entry of data.ledgerEntries) {
      lines.push(
        [
          escapeCsv(entry.entryCode),
          escapeCsv(entry.entryDate.slice(0, 10)),
          escapeCsv(entry.type),
          escapeCsv(entry.category),
          escapeCsv(entry.title),
          escapeCsv(entry.merchantName || 'Company-wide'),
          escapeCsv(entry.paymentMethod || ''),
          escapeCsv(entry.referenceNo || ''),
          entry.amount,
        ].join(','),
      );
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fulfillio-finance-${preset.toLowerCase()}-${getTodayDateString()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Clean Top Bar (Quantro style) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-navy-900 dark:text-white">
            Finance Dashboard
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Track 3PL revenue, COD settlements, and profit in real time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleOpenNewEntry(FinanceEntryType.EXPENSE)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-navy-900 dark:bg-orange-600 hover:bg-navy-800 dark:hover:bg-orange-500 text-xs font-bold text-white shadow-sm transition-all cursor-pointer active:scale-95"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Entry</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/15 text-xs font-bold text-navy-900 dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
            <span>Export</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="p-2 rounded-full bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/15 text-slate-500 dark:text-slate-300 transition-colors cursor-pointer"
            title="Print Report"
          >
            <Printer className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            title="Refresh"
            className="p-2 rounded-full bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/15 text-slate-500 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
          >
            <RotateCw className={`w-4 h-4 ${isFetching ? 'animate-spin text-orange-500' : ''}`} />
          </button>
        </div>
      </div>

      {/* Compact Pill Filter Row */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center p-1 rounded-full bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 shadow-2xs gap-0.5">
            {PRESET_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPreset(opt.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  preset === opt.id
                    ? 'bg-orange-600 text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {preset === 'CUSTOM' && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/15 text-xs">
              <Calendar className="w-3.5 h-3.5 text-orange-500" />
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="bg-transparent text-xs font-semibold text-navy-900 dark:text-white focus:outline-none"
              />
              <span className="text-slate-400">–</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="bg-transparent text-xs font-semibold text-navy-900 dark:text-white focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 shadow-2xs">
          <Store className="w-3.5 h-3.5 text-orange-500 shrink-0" />
          <select
            value={selectedMerchantId}
            onChange={(e) => setSelectedMerchantId(e.target.value)}
            className="bg-transparent text-xs font-bold text-navy-900 dark:text-white focus:outline-none min-w-[170px] cursor-pointer"
          >
            <option value="ALL" className="dark:bg-navy-900">
              All Merchants
            </option>
            {(data?.merchantsList || []).map((m) => (
              <option key={m.id} value={m.id} className="dark:bg-navy-900">
                {m.merchantCode} — {m.businessName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Content */}
      {isError ? (
        <div className="p-5 rounded-3xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-rose-700 dark:text-rose-300">
                Could not load finance analytics
              </h3>
              <p className="text-xs text-rose-600/80 dark:text-rose-400/80">
                {(error as any)?.message || 'Check that the API server is running.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => refetch()}
            className="px-4 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : isLoading || !data ? (
        <div className="space-y-5 animate-pulse">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-32 rounded-3xl bg-slate-200/70 dark:bg-navy-900/60"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-8 h-96 rounded-3xl bg-slate-200/70 dark:bg-navy-900/60" />
            <div className="xl:col-span-4 h-96 rounded-3xl bg-slate-200/70 dark:bg-navy-900/60" />
          </div>
        </div>
      ) : (
        <>
          {data.companyProfitLoss.isMerchantScoped && (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-200">
              <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                Filtered to <strong>{data.filter.merchantName}</strong>. Company-wide overhead
                expenses appear under <strong>All Merchants</strong>.
              </span>
            </div>
          )}

          {/* Row 1: 4 Signature Quantro + Finexy KPI Cards with Mini Sparklines */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* Card 1: Signature Vibrant Orange Hero Card (Finexy) */}
            <div className="p-5 rounded-3xl bg-gradient-to-br from-orange-500 via-orange-600 to-amber-600 text-white shadow-lg shadow-orange-500/20 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-2xl bg-white/15 flex items-center justify-center">
                  <Receipt className="w-4 h-4 text-white" />
                </div>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/15">
                  3PL Revenue
                </span>
              </div>
              <div className="flex items-end justify-between gap-2 mt-4">
                <div>
                  <div className="text-2xl sm:text-[26px] font-black tracking-tight font-mono leading-none">
                    {formatTaka(data.companyProfitLoss.gross3plRevenue)}
                  </div>
                  <div className="text-[11px] text-white/80 mt-1.5 font-medium">
                    Expenses: {formatTaka(data.companyProfitLoss.totalOperatingExpenses)}
                  </div>
                </div>
                <MiniSparkline values={sparklines.rev} color="#ffffff" id="hero-rev" />
              </div>
            </div>

            {/* Card 2: COD Collected */}
            <div className="p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-2xl bg-slate-100 dark:bg-navy-800 flex items-center justify-center text-navy-900 dark:text-white">
                  <Banknote className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-semibold text-slate-400">COD Collected</span>
              </div>
              <div className="flex items-end justify-between gap-2 mt-4">
                <div>
                  <div className="text-2xl sm:text-[26px] font-black tracking-tight text-navy-900 dark:text-white font-mono leading-none">
                    {formatTaka(data.codSettlement.totalOrderBillCollected)}
                  </div>
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1.5">
                    {data.codSettlement.deliveredOrdersInPeriod} delivered orders
                  </div>
                </div>
                <MiniSparkline values={sparklines.cod} color="#f97316" id="hero-cod" />
              </div>
            </div>

            {/* Card 3: Net Profit / Loss */}
            <div className="p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div
                  className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                    data.companyProfitLoss.isProfitable
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {data.companyProfitLoss.isProfitable ? (
                    <TrendingUp className="w-4 h-4" />
                  ) : (
                    <TrendingDown className="w-4 h-4" />
                  )}
                </div>
                <span className="text-[11px] font-semibold text-slate-400">Net Profit</span>
              </div>
              <div className="flex items-end justify-between gap-2 mt-4">
                <div>
                  <div
                    className={`text-2xl sm:text-[26px] font-black tracking-tight font-mono leading-none ${
                      data.companyProfitLoss.isProfitable
                        ? 'text-navy-900 dark:text-white'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {data.companyProfitLoss.netProfit >= 0 ? '+' : '-'}
                    {formatTaka(Math.abs(data.companyProfitLoss.netProfit))}
                  </div>
                  <div className="mt-1.5">
                    <span
                      className={`text-[11px] font-bold ${
                        data.companyProfitLoss.isProfitable
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {data.companyProfitLoss.netMarginPercentage >= 0 ? '↑ +' : '↓ '}
                      {data.companyProfitLoss.netMarginPercentage.toFixed(1)}% margin
                    </span>
                  </div>
                </div>
                <MiniSparkline
                  values={sparklines.profit}
                  color={data.companyProfitLoss.isProfitable ? '#10b981' : '#f43f5e'}
                  id="hero-profit"
                />
              </div>
            </div>

            {/* Card 4: Unpaid Merchant Due */}
            <div className="p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <Wallet className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-semibold text-slate-400">Unpaid Due</span>
              </div>
              <div className="mt-4">
                <div className="text-2xl sm:text-[26px] font-black tracking-tight text-navy-900 dark:text-white font-mono leading-none">
                  {formatTaka(data.codSettlement.totalUnpaidMerchantLiability)}
                </div>
                <div className="text-[10px] text-slate-400 mt-2 font-mono flex items-center gap-1.5 flex-wrap">
                  <span>Hold {formatTaka(data.codSettlement.pendingReturnWindowHold)}</span>
                  <span>·</span>
                  <span>Wallet {formatTaka(data.codSettlement.readyToClaimAndWalletBalance)}</span>
                  <span>·</span>
                  <span className="text-amber-600 dark:text-amber-400 font-bold">
                    Req {formatTaka(data.codSettlement.pendingPayoutRequestsAmount)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Row 2: Main Charts Bento Grid (8 + 4 cols like Quantro) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <div className="xl:col-span-8">
              <PerformanceTrendChart
                orderVolume={data.orderVolume}
                periodLabel={data.filter.label}
              />
            </div>
            <div className="xl:col-span-4">
              <CodSettlementSection
                codSettlement={data.codSettlement}
                periodLabel={data.filter.label}
                selectedMerchantId={selectedMerchantId}
              />
            </div>
          </div>

          {/* Row 3: 2-Column Earnings & Expenses Progress Cards */}
          <RevenueExpenseBreakdown
            companyProfitLoss={data.companyProfitLoss}
            onOpenNewEntry={handleOpenNewEntry}
          />

          {/* Row 4: Clean Tabbed Bento Table (Merchants | Ledger) */}
          <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-white/10 pb-3">
              <button
                type="button"
                onClick={() => setActiveTableTab('merchants')}
                className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  activeTableTab === 'merchants'
                    ? 'bg-navy-900 dark:bg-orange-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-navy-950 text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
                }`}
              >
                Merchants ({data.merchantBreakdown.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTableTab('ledger')}
                className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  activeTableTab === 'ledger'
                    ? 'bg-navy-900 dark:bg-orange-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-navy-950 text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
                }`}
              >
                Ledger ({data.ledgerEntries.length})
              </button>
            </div>

            {activeTableTab === 'merchants' ? (
              <MerchantBreakdownTable
                merchantBreakdown={data.merchantBreakdown}
                selectedMerchantId={selectedMerchantId}
                onSelectMerchant={setSelectedMerchantId}
              />
            ) : (
              <FinanceLedgerTable
                ledgerEntries={data.ledgerEntries}
                onOpenNewEntry={handleOpenNewEntry}
                onEditEntry={handleEditEntry}
              />
            )}
          </div>
        </>
      )}

      {/* Add / Edit Finance Entry Modal */}
      <FinanceEntryModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingEntry(null);
        }}
        entry={editingEntry}
        defaultType={modalDefaultType}
        merchantsList={data?.merchantsList || []}
        defaultMerchantId={selectedMerchantId}
      />
    </div>
  );
}
