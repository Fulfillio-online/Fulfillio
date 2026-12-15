'use client';

import React from 'react';
import { StickyNote, Receipt } from 'lucide-react';
import { MemoPrintFormat } from '@/lib/printUtils';

export interface MemoFormatSelectorProps {
  value: MemoPrintFormat;
  onChange: (format: MemoPrintFormat) => void;
  size?: 'sm' | 'md';
  darkSurface?: boolean;
  className?: string;
}

const FORMAT_OPTIONS: Array<{
  id: MemoPrintFormat;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'THERMAL_4X6', label: '4×6" Thermal', Icon: StickyNote },
  { id: 'POS_80MM', label: '80mm POS', Icon: Receipt },
];

export function MemoFormatSelector({
  value,
  onChange,
  size = 'sm',
  darkSurface = false,
  className = '',
}: MemoFormatSelectorProps) {
  const isSm = size === 'sm';

  const containerCls = darkSurface
    ? 'bg-slate-800/90 border-slate-700'
    : 'bg-slate-100 dark:bg-navy-950 border-slate-200 dark:border-white/10';

  return (
    <div
      role="group"
      aria-label="Memo print paper format"
      className={`inline-flex items-center rounded-xl border p-0.5 gap-0.5 ${containerCls} ${className}`}
    >
      {FORMAT_OPTIONS.map(({ id, label, Icon }) => {
        const isActive = value === id;
        const activeCls = darkSurface
          ? 'bg-orange-600 text-white shadow-sm'
          : 'bg-white dark:bg-navy-800 text-orange-600 dark:text-orange-400 shadow-sm ring-1 ring-slate-200/80 dark:ring-white/10';
        const inactiveCls = darkSurface
          ? 'text-slate-300 hover:text-white hover:bg-slate-700/60'
          : 'text-slate-600 dark:text-slate-300 hover:text-navy-900 dark:hover:text-white';

        return (
          <button
            key={id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
              isSm ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
            } ${isActive ? activeCls : inactiveCls}`}
          >
            <Icon className={isSm ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
