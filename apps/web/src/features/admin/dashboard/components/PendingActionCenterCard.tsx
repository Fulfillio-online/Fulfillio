'use client';

import React from 'react';
import Link from 'next/link';
import {
  Users,
  Package,
  Truck,
  HandCoins,
  RotateCcw,
  ChevronRight,
  BellRing,
} from 'lucide-react';
import { AdminOperationsDashboardDto } from '@fulfillio/contracts';

interface PendingActionCenterCardProps {
  actionCenter: AdminOperationsDashboardDto['actionCenter'];
}

export function PendingActionCenterCard({
  actionCenter,
}: PendingActionCenterCardProps) {
  const items = [
    {
      id: 'payouts',
      label: 'Payout Requests',
      count: actionCenter.pendingPayoutRequestsCount,
      subtitle: `৳${Math.round(actionCenter.pendingPayoutRequestsAmount).toLocaleString('en-US')} queued`,
      href: '/admin/payouts',
      icon: HandCoins,
    },
    {
      id: 'merchants',
      label: 'Merchant Approvals',
      count: actionCenter.pendingMerchantsCount,
      subtitle: 'KYC & store onboarding',
      href: '/admin/merchants',
      icon: Users,
    },
    {
      id: 'products',
      label: 'Product Approvals',
      count: actionCenter.pendingProductApprovalsCount,
      subtitle: 'Catalog review queue',
      href: '/admin/products',
      icon: Package,
    },
    {
      id: 'inbound',
      label: 'Restock Requests',
      count: actionCenter.pendingRestockRequestsCount,
      subtitle: 'Inbound ASN stock',
      href: '/admin/inbound',
      icon: Truck,
    },
    {
      id: 'returns',
      label: 'Return Requests',
      count: actionCenter.pendingReturnRequestsCount,
      subtitle: 'Reverse dispatch queue',
      href: '/admin/returns',
      icon: RotateCcw,
    },
  ];

  return (
    <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between h-full space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center">
            <BellRing className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-navy-900 dark:text-white">
              Action Center
            </h2>
            <p className="text-[11px] text-slate-400">Live admin approval queues</p>
          </div>
        </div>

        <span
          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border select-none ${
            actionCenter.totalActionItems > 0
              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
          }`}
        >
          {actionCenter.totalActionItems > 0
            ? `${actionCenter.totalActionItems} Waiting`
            : 'All Clear'}
        </span>
      </div>

      {/* Compact Action Rows */}
      <div className="space-y-2 flex-1">
        {items.map((item) => {
          const Icon = item.icon;
          const hasPending = item.count > 0;
          return (
            <Link
              key={item.id}
              href={item.href}
              className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border transition-all group ${
                hasPending
                  ? 'bg-amber-500/5 border-amber-500/25 hover:border-orange-500/40'
                  : 'bg-slate-50/80 dark:bg-navy-950/60 border-slate-200/60 dark:border-white/10 hover:border-orange-500/30'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    hasPending
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'bg-white dark:bg-navy-900 text-slate-500 dark:text-slate-400 border border-slate-200/70 dark:border-white/10'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-navy-900 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors truncate">
                    {item.label}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {item.subtitle}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`min-w-[26px] text-center px-2 py-0.5 rounded-full text-xs font-mono font-extrabold ${
                    hasPending
                      ? 'bg-orange-600 text-white'
                      : 'bg-slate-200/70 dark:bg-navy-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.count}
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-orange-600 dark:group-hover:text-orange-400 group-hover:translate-x-0.5 transition-all" />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
