'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Volume2,
  VolumeX,
  LogOut,
  ArrowRightLeft,
  Warehouse,
  RefreshCw,
  Sun,
  Moon,
} from 'lucide-react';
import { useWms } from '../WmsContext';
import { StationSwitchModal } from './StationSwitchModal';
import { useTheme } from '@/lib/hooks/useTheme';
import { clearActiveWorkerSession } from '@/lib/warehouseSync';

export function WmsHeader() {
  const { station, activeWorker, audioEnabled, toggleAudio, refreshOrders, loading } = useWms();
  const [isSwitchModalOpen, setIsSwitchModalOpen] = useState(false);
  const { resolvedTheme, changeTheme } = useTheme();

  const handleToggleTheme = () => {
    changeTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
  };

  const handleSignOut = () => {
    clearActiveWorkerSession();
  };

  return (
    <>
      <header className="bg-white/95 dark:bg-navy-900/95 backdrop-blur-md border-b border-slate-200 dark:border-white/10 sticky top-0 z-40 px-4 py-3 shadow-xs transition-colors">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Brand & Station Info */}
          <div className="flex items-center gap-3">
            <Link
              href="/wms/orders"
              className="h-10 w-10 rounded-xl bg-orange-600 flex items-center justify-center font-black text-white text-lg shadow-md shadow-orange-600/25 hover:bg-orange-500 transition-colors"
            >
              F
            </Link>

            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-base tracking-tight text-navy-900 dark:text-white flex items-center gap-1.5">
                  <Warehouse className="h-4 w-4 text-orange-600 dark:text-orange-400" />
                  <span>
                    Fulfill<span className="text-orange-500">io</span> Worker Portal
                  </span>
                </span>
                <span className="text-[10px] uppercase font-bold tracking-wider bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/25 px-1.5 py-0.5 rounded">
                  Floor Ops
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex-wrap">
                <span className="flex items-center gap-1 text-navy-800 dark:text-slate-200 font-semibold">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  {station.stationName}
                </span>
                <span>•</span>
                <span className="font-mono text-orange-600 dark:text-orange-400 font-bold">
                  {activeWorker?.name || station.operatorName} ({activeWorker?.staffCode || station.operatorId})
                </span>
                {activeWorker?.designation && (
                  <span className="hidden md:inline text-[11px] text-slate-500 dark:text-slate-400">
                    · {activeWorker.designation}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Action Tools */}
          <div className="flex items-center gap-2">
            {/* Sync / Refresh Queue */}
            <button
              type="button"
              onClick={() => {
                refreshOrders();
                window.dispatchEvent(
                  new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'WmsHeaderSync' } })
                );
              }}
              disabled={loading}
              className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-navy-800 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer disabled:opacity-50"
              title="Sync live orders from database"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-orange-600 dark:text-orange-400 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sync DB</span>
            </button>

            {/* Quick Shift / Station Switch */}
            <button
              type="button"
              onClick={() => setIsSwitchModalOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-navy-800 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer"
              title="Switch Station or Staff Operator"
            >
              <ArrowRightLeft className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
              <span className="hidden sm:inline">Staff / Station</span>
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={handleToggleTheme}
              className="p-2 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer"
              title="Toggle Light / Dark Theme"
              aria-label="Toggle theme"
            >
              {resolvedTheme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Audio Toggle */}
            <button
              type="button"
              onClick={toggleAudio}
              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                audioEnabled
                  ? 'bg-slate-100 dark:bg-navy-800 border-slate-200 dark:border-white/10 text-orange-600 dark:text-orange-400'
                  : 'bg-slate-100 dark:bg-navy-950 border-slate-200 dark:border-white/10 text-slate-400'
              }`}
              title={audioEnabled ? 'Audio chime enabled (Click to mute)' : 'Audio chime muted (Click to enable)'}
            >
              {audioEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            {/* Sign Out */}
            <Link
              href="/login?role=staff"
              onClick={handleSignOut}
              className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20 transition-colors flex items-center gap-1.5 text-xs font-bold"
              title="Sign Out of Worker Portal"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Switch Station Modal */}
      {isSwitchModalOpen && (
        <StationSwitchModal onClose={() => setIsSwitchModalOpen(false)} />
      )}
    </>
  );
}
