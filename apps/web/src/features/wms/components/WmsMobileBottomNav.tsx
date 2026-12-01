'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Layers,
  PackageCheck,
  Printer,
  Truck,
} from 'lucide-react';
import { useWms } from '../WmsContext';

export function WmsMobileBottomNav() {
  const pathname = usePathname();
  const { counts } = useWms();

  const items = [
    {
      id: 'home',
      label: 'Home',
      href: '/wms',
      icon: LayoutDashboard,
      count: 0,
      exact: true,
    },
    {
      id: 'orders',
      label: 'Pipeline',
      href: '/wms/orders',
      icon: Layers,
      count: counts.readyToPick + counts.picked + counts.packed,
      exact: false,
    },
    {
      id: 'pick',
      label: 'Pick',
      href: '/wms/pick',
      icon: PackageCheck,
      count: counts.readyToPick,
      exact: false,
    },
    {
      id: 'pack',
      label: 'Pack',
      href: '/wms/pack',
      icon: Printer,
      count: counts.picked,
      exact: false,
    },
    {
      id: 'handover',
      label: 'Handover',
      href: '/wms/handover',
      icon: Truck,
      count: counts.booked,
      exact: false,
    },
  ];

  return (
    <nav
      aria-label="Staff Portal Mobile Navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-navy-950/95 backdrop-blur-xl border-t border-slate-200/90 dark:border-white/10 shadow-[0_-8px_30px_rgba(15,23,42,0.08)] dark:shadow-[0_-8px_30px_rgba(0,0,0,0.4)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-16 max-w-lg mx-auto px-1.5">
        {items.map((item) => {
          const isActive = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;

          return (
            <Link
              key={item.id}
              href={item.href}
              className="relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-all active:scale-95"
            >
              {/* Active top accent bar */}
              {isActive && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-orange-600 dark:bg-orange-500" />
              )}

              <div
                className={`relative flex items-center justify-center w-10 h-7 rounded-full transition-colors ${
                  isActive
                    ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={isActive ? 2.4 : 2} />
                {item.count > 0 && (
                  <span
                    className={`absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono font-extrabold flex items-center justify-center leading-none border-2 border-white dark:border-navy-950 ${
                      isActive
                        ? 'bg-orange-600 text-white'
                        : 'bg-navy-900 dark:bg-orange-500 text-white'
                    }`}
                  >
                    {item.count > 99 ? '99+' : item.count}
                  </span>
                )}
              </div>

              <span
                className={`text-[10px] leading-none tracking-tight transition-colors ${
                  isActive
                    ? 'font-extrabold text-orange-600 dark:text-orange-400'
                    : 'font-semibold text-slate-500 dark:text-slate-400'
                }`}
              >
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
