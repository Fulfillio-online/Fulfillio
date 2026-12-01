'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Layers,
  PackageCheck,
  Printer,
  BookmarkCheck,
  Truck,
} from 'lucide-react';
import { useWms } from '../WmsContext';

export function WmsPipelineNav() {
  const pathname = usePathname();
  const { counts } = useWms();

  const navItems = [
    {
      id: 'orders',
      label: 'Order Pipeline',
      sublabel: 'Pick · Pack · Dispatch',
      href: '/wms/orders',
      count: counts.readyToPick + counts.picked + counts.packed,
      icon: Layers,
      primary: true,
    },
    {
      id: 'dashboard',
      label: 'Floor Overview',
      sublabel: 'Shift Summary',
      href: '/wms',
      count: 0,
      icon: LayoutDashboard,
    },
    {
      id: 'pick',
      label: 'Pick Station',
      sublabel: 'Scanner Pick',
      href: '/wms/pick',
      count: counts.readyToPick,
      icon: PackageCheck,
    },
    {
      id: 'pack',
      label: 'Pack Desk',
      sublabel: '4x6 Thermal Slip',
      href: '/wms/pack',
      count: counts.picked,
      icon: Printer,
    },
    {
      id: 'book',
      label: 'Courier Book',
      sublabel: 'API Consignment',
      href: '/wms/book',
      count: counts.packed,
      icon: BookmarkCheck,
    },
    {
      id: 'handover',
      label: 'Handover',
      sublabel: 'Rider Manifest',
      href: '/wms/handover',
      count: counts.booked,
      icon: Truck,
    },
  ];

  return (
    <nav className="hidden md:block bg-white/90 dark:bg-navy-950/90 border-b border-slate-200/80 dark:border-white/10 sticky top-16 z-30 backdrop-blur-md px-5 py-2.5 transition-colors">
      <div className="max-w-7xl mx-auto flex items-center justify-between overflow-x-auto gap-2 no-scrollbar py-0.5">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-max">
          {navItems.map((item) => {
            const isActive =
              item.href === '/wms'
                ? pathname === '/wms'
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;

            return (
              <Link
                key={item.id}
                href={item.href}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 border ${
                  isActive
                    ? 'bg-orange-600 text-white border-orange-600 shadow-sm shadow-orange-600/25'
                    : item.primary
                    ? 'bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/30 hover:bg-orange-500/20'
                    : 'bg-slate-50 dark:bg-navy-900/70 text-slate-600 dark:text-slate-300 hover:text-navy-900 dark:hover:text-white border-slate-200 dark:border-white/10 hover:border-orange-500/40'
                }`}
              >
                <div
                  className={`h-6 w-6 rounded-lg flex items-center justify-center shrink-0 ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : item.primary
                      ? 'bg-orange-500/20 text-orange-600 dark:text-orange-400'
                      : 'bg-slate-200/80 dark:bg-navy-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>

                <div className="text-left">
                  <span className="font-bold block leading-tight">{item.label}</span>
                  <span
                    className={`text-[10px] hidden lg:block leading-tight ${
                      isActive ? 'text-orange-100' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {item.sublabel}
                  </span>
                </div>

                {item.count > 0 && (
                  <span
                    className={`ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                      isActive
                        ? 'bg-black/20 text-white'
                        : 'bg-slate-200 dark:bg-navy-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </Link>
            );
          })}
        </div>

        {/* Live Dispatched count pill */}
        <div className="hidden xl:flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono pl-3 shrink-0">
          <span>Dispatched:</span>
          <span className="font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-lg border border-emerald-500/30">
            {counts.dispatched} parcels
          </span>
        </div>
      </div>
    </nav>
  );
}
