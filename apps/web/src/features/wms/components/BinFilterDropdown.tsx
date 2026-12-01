'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Filter, ChevronDown, Check, MapPin } from 'lucide-react';

export interface BinOption {
  value: string;
  label: string;
  count: number;
  isMyBins?: boolean;
}

interface BinFilterDropdownProps {
  value: string;
  onChange: (value: string) => void;
  totalCount: number;
  myAssignedBins: string[];
  myAssignedCount: number;
  bins: Array<{ bin: string; count: number }>;
}

export function BinFilterDropdown({
  value,
  onChange,
  totalCount,
  myAssignedBins,
  myAssignedCount,
  bins,
}: BinFilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const options: BinOption[] = [];

  if (myAssignedBins.length > 0) {
    options.push({
      value: 'MY_BINS',
      label: `My Bins (${myAssignedBins.join(', ')})`,
      count: myAssignedCount,
      isMyBins: true,
    });
  }

  options.push({
    value: 'ALL',
    label: 'All Bins',
    count: totalCount,
  });

  for (const item of bins) {
    options.push({
      value: item.bin,
      label: item.bin,
      count: item.count,
    });
  }

  const selectedOption =
    options.find((opt) => opt.value === value) ||
    options.find((opt) => opt.value === 'ALL') ||
    options[0];

  const isFiltered = value !== 'ALL';

  return (
    <div ref={containerRef} className="relative w-full sm:w-auto sm:min-w-[200px]">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full h-11 px-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 transition-all cursor-pointer shadow-xs ${
          isFiltered
            ? 'bg-orange-500/10 border-orange-500/40 text-orange-700 dark:text-orange-300'
            : 'bg-white dark:bg-navy-900 border-slate-200 dark:border-white/10 text-navy-900 dark:text-white hover:border-orange-500/40'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {selectedOption?.isMyBins ? (
            <MapPin className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
          ) : (
            <Filter className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
          )}
          <span className="truncate font-mono">{selectedOption?.label}</span>
          <span
            className={`font-mono text-[11px] px-1.5 py-0.5 rounded-md shrink-0 ${
              isFiltered
                ? 'bg-orange-600 text-white'
                : 'bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {selectedOption?.count ?? 0}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 sm:left-auto sm:right-0 sm:min-w-[240px] mt-1.5 z-40 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-xl py-1.5 max-h-64 overflow-y-auto"
        >
          {options.map((option) => {
            const isSelected = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={`w-full px-3.5 py-2.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-orange-500/10 text-orange-700 dark:text-orange-300 font-bold'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 font-semibold'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {option.isMyBins && (
                    <MapPin className="h-3.5 w-3.5 text-orange-500 shrink-0" />
                  )}
                  <span className="truncate font-mono">{option.label}</span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span
                    className={`font-mono text-[11px] px-1.5 py-0.5 rounded-md ${
                      isSelected
                        ? 'bg-orange-600 text-white'
                        : 'bg-slate-100 dark:bg-navy-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {option.count}
                  </span>
                  {isSelected && <Check className="h-3.5 w-3.5 text-orange-500" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
