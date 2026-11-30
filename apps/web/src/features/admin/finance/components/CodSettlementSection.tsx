'use client';

import React, { useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowUpRight, PieChart as PieChartIcon } from 'lucide-react';
import { AdminFinanceAnalyticsDto } from '@fulfillio/contracts';

const MuiCodSplitChart = dynamic(
  () => import('./MuiFinanceCharts').then((m) => m.MuiCodSplitChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-[210px] w-[210px] mx-auto flex items-center justify-center">
        <div className="w-44 h-44 rounded-full border-[22px] border-slate-100 dark:border-navy-800 animate-pulse" />
      </div>
    ),
  },
);

interface CodSettlementSectionProps {
  codSettlement: AdminFinanceAnalyticsDto['codSettlement'];
  periodLabel: string;
  selectedMerchantId?: string;
}

function formatTaka(val: number): string {
  return `৳${Math.round(val || 0).toLocaleString('en-US')}`;
}

export function CodSettlementSection({
  codSettlement,
  periodLabel,
  selectedMerchantId,
}: CodSettlementSectionProps) {
  const slices = useMemo(
    () => [
      {
        id: 'merchant-net',
        label: 'Merchant Net',
        amount: Math.max(0, codSettlement.merchantNetPayable),
        dotClass: 'bg-orange-500',
      },
      {
        id: 'delivery-fee',
        label: 'Delivery Fee',
        amount: Math.max(0, codSettlement.deliveryFeesDeducted),
        dotClass: 'bg-amber-400',
      },
      {
        id: 'handling-packing',
        label: 'Handling & Pack',
        amount: Math.max(0, codSettlement.handlingAndPackagingDeducted),
        dotClass: 'bg-slate-800 dark:bg-slate-500',
      },
    ],
    [codSettlement],
  );

  const totalPieAmount = useMemo(
    () => slices.reduce((sum, s) => sum + s.amount, 0),
    [slices],
  );

  return (
    <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-navy-800 flex items-center justify-center text-navy-900 dark:text-white">
            <PieChartIcon className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-navy-900 dark:text-white">
              COD Breakdown
            </h2>
            <p className="text-[11px] text-slate-400">{periodLabel}</p>
          </div>
        </div>

        <Link
          href={
            selectedMerchantId && selectedMerchantId !== 'ALL'
              ? `/admin/payouts?merchantId=${encodeURIComponent(selectedMerchantId)}`
              : '/admin/payouts'
          }
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-navy-800 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 text-[11px] font-bold text-slate-600 dark:text-slate-300 transition-colors"
        >
          <span>Payouts ({codSettlement.pendingPayoutRequestsCount})</span>
          <ArrowUpRight className="w-3 h-3" />
        </Link>
      </div>

      {/* Center Ring Chart */}
      <div className="py-3">
        <MuiCodSplitChart
          merchantNet={codSettlement.merchantNetPayable}
          deliveryFees={codSettlement.deliveryFeesDeducted}
          handlingAndPack={codSettlement.handlingAndPackagingDeducted}
          totalCod={codSettlement.totalOrderBillCollected}
        />
      </div>

      {/* Minimal Clean Legend Rows (Quantro style) */}
      <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-white/10">
        {slices.map((slice) => {
          const pct = totalPieAmount > 0 ? (slice.amount / totalPieAmount) * 100 : 0;
          return (
            <div
              key={slice.id}
              className="flex items-center justify-between text-xs"
            >
              <span className="flex items-center gap-2.5 font-medium text-slate-600 dark:text-slate-300">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${slice.dotClass}`} />
                <span>{slice.label}</span>
              </span>
              <span className="flex items-center gap-3 font-mono">
                <span className="text-navy-900 dark:text-white font-bold">
                  {formatTaka(slice.amount)}
                </span>
                <span className="text-[11px] text-slate-400 w-9 text-right">
                  {pct.toFixed(0)}%
                </span>
              </span>
            </div>
          );
        })}

        <div className="pt-2 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-[11px]">
          <span className="text-slate-400">
            Paid in period:{' '}
            <strong className="font-mono text-navy-900 dark:text-white">
              {formatTaka(codSettlement.totalPaidToMerchants)}
            </strong>
          </span>
          <Link
            href={
              selectedMerchantId && selectedMerchantId !== 'ALL'
                ? `/admin/billing?merchantId=${encodeURIComponent(selectedMerchantId)}`
                : '/admin/billing'
            }
            className="font-bold text-orange-600 dark:text-orange-400 hover:underline inline-flex items-center gap-0.5"
          >
            <span>Billing</span>
            <ArrowUpRight className="w-3 h-3" />
          </Link>
        </div>
      </div>
    </div>
  );
}
