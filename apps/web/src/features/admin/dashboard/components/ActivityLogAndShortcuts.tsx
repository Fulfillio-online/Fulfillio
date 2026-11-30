'use client';

import React from 'react';
import Link from 'next/link';
import {
  ExternalLink,
  ArrowUpRight,
  PackageCheck,
  Users,
  Truck,
  Activity,
  CheckCircle2,
  Layers,
  Boxes,
  BarChart3,
  HandCoins,
  CreditCard,
  Zap,
} from 'lucide-react';
import { AdminOperationsActivityDto } from '@fulfillio/contracts';

interface ActivityLogAndShortcutsProps {
  recentActivity: AdminOperationsActivityDto[];
}

function formatTimeAgo(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffMin = Math.max(0, Math.floor((Date.now() - d.getTime()) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  return `${diffDays}d ago`;
}

export function ActivityLogAndShortcuts({
  recentActivity,
}: ActivityLogAndShortcutsProps) {
  const getFeedIcon = (type: AdminOperationsActivityDto['type']) => {
    switch (type) {
      case 'order':
        return PackageCheck;
      case 'inbound':
        return Boxes;
      case 'payout':
        return HandCoins;
      case 'merchant':
        return Users;
      case 'inventory':
        return Layers;
      default:
        return Activity;
    }
  };

  const shortcuts = [
    {
      label: 'Packing Station',
      sub: 'Scan & print memos',
      href: '/wms/packing',
      icon: PackageCheck,
      external: true,
      accent: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
    },
    {
      label: 'Order Pipeline',
      sub: 'Wave pick & dispatch',
      href: '/admin/orders',
      icon: Layers,
      accent: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
    },
    {
      label: 'Payout Requests',
      sub: 'Approve & pay proof',
      href: '/admin/payouts',
      icon: HandCoins,
      accent: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    },
    {
      label: 'Billing Ledger',
      sub: 'COD settlements',
      href: '/admin/billing',
      icon: CreditCard,
      accent: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Courier Manifests',
      sub: 'Steadfast · Pathao · RedX',
      href: '/admin/couriers',
      icon: Truck,
      accent: 'bg-slate-200/70 dark:bg-navy-800 text-navy-900 dark:text-slate-200',
    },
    {
      label: 'Finance & P&L',
      sub: 'Revenue & expenses',
      href: '/admin/finance',
      icon: BarChart3,
      accent: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
    },
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
      {/* Live Warehouse Operational Feed (8 cols) */}
      <div className="xl:col-span-8 p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-navy-900 dark:text-white">
                Live Operational Feed
              </h2>
              <p className="text-[11px] text-slate-400">
                Real-time orders, stock movements, and payouts
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-500/10 px-2.5 py-1 rounded-full">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>Live</span>
            </span>
            <Link
              href="/admin/orders"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-navy-800 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 text-[11px] font-bold text-slate-600 dark:text-slate-300 transition-colors"
            >
              <span>All Orders</span>
              <ArrowUpRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-white/10 flex-1">
          {recentActivity.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No operational events recorded yet.
            </div>
          ) : (
            recentActivity.slice(0, 6).map((item) => {
              const Icon = getFeedIcon(item.type);
              return (
                <div
                  key={item.id}
                  className="py-3 first:pt-1 last:pb-1 flex items-start gap-3"
                >
                  <div className="h-8 w-8 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200/70 dark:border-white/10 flex items-center justify-center text-orange-600 dark:text-orange-400 shrink-0 mt-0.5">
                    <Icon className="h-3.5 w-3.5" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-navy-900 dark:text-white truncate">
                        {item.title}
                      </span>
                      <span className="text-[10px] text-slate-400 shrink-0 tabular-nums font-mono">
                        {formatTimeAgo(item.createdAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                      {item.details}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Quick Launchpad (4 cols) */}
      <div className="xl:col-span-4 p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200/70 dark:border-white/10 shadow-xs flex flex-col justify-between space-y-4">
        <div className="space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-navy-800 text-navy-900 dark:text-white flex items-center justify-center">
              <Zap className="w-4 h-4 text-orange-500" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-navy-900 dark:text-white">
                Quick Launchpad
              </h2>
              <p className="text-[11px] text-slate-400">Direct operator shortcuts</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {shortcuts.map((s) => {
              const Icon = s.icon;
              return (
                <Link
                  key={s.href}
                  href={s.href}
                  target={s.external ? '_blank' : undefined}
                  className="p-3 rounded-2xl bg-slate-50/80 dark:bg-navy-950/60 border border-slate-200/60 dark:border-white/10 hover:border-orange-500/40 hover:bg-orange-500/[0.03] transition-all group flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center ${s.accent}`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    {s.external ? (
                      <ExternalLink className="w-3 h-3 text-slate-400 group-hover:text-orange-500 transition-colors" />
                    ) : (
                      <ArrowUpRight className="w-3 h-3 text-slate-400 group-hover:text-orange-500 transition-colors" />
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-navy-900 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
                      {s.label}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">
                      {s.sub}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-[11px] text-slate-400">
          <span>Fulfillio 3PL WMS</span>
          <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Systems Healthy</span>
          </span>
        </div>
      </div>
    </div>
  );
}
