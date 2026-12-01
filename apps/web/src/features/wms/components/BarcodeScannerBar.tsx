'use client';

import React, { useState, useRef, useEffect } from 'react';
import { ScanBarcode, CornerDownLeft } from 'lucide-react';

interface BarcodeScannerBarProps {
  placeholder?: string;
  onScan: (scannedCode: string) => void;
  autoFocus?: boolean;
}

export function BarcodeScannerBar({
  placeholder = 'Scan item SKU barcode or Order ID (e.g. ORD-9824)...',
  onScan,
  autoFocus = true,
}: BarcodeScannerBarProps) {
  const [code, setCode] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus && inputRef.current && typeof window !== 'undefined' && window.innerWidth >= 768) {
      inputRef.current.focus();
    }
  }, [autoFocus]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) return;
    onScan(trimmed);
    setCode('');
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="relative flex items-center w-full bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-500/20 rounded-2xl shadow-sm transition-all overflow-hidden"
    >
      <div className="pl-3.5 pr-2 text-orange-600 dark:text-orange-400 flex items-center gap-1.5 shrink-0">
        <ScanBarcode className="h-4 w-4" />
        <span className="text-[10px] uppercase font-extrabold tracking-wider hidden sm:inline text-slate-500 dark:text-slate-400">
          Scanner
        </span>
      </div>

      <input
        ref={inputRef}
        type="text"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder={placeholder}
        className="w-full py-3 bg-transparent text-xs sm:text-sm text-navy-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none font-mono"
      />

      <button
        type="submit"
        className="mr-2 px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-[11px] font-bold flex items-center gap-1 shadow-xs transition-all active:scale-95 shrink-0 cursor-pointer"
        title="Execute scan"
      >
        <span className="hidden sm:inline">SCAN</span>
        <CornerDownLeft className="h-3.5 w-3.5" />
      </button>
    </form>
  );
}
