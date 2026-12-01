'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Volume2,
  VolumeX,
  LogOut,
  ArrowRightLeft,
  RefreshCw,
  Sun,
  Moon,
  ChevronDown,
} from 'lucide-react';
import { useWms } from '../WmsContext';
import { StationSwitchModal } from './StationSwitchModal';
import { useTheme } from '@/lib/hooks/useTheme';
import { clearActiveWorkerSession } from '@/lib/warehouseSync';

export function WmsHeader() {
  const { station, activeWorker, audioEnabled, toggleAudio, refreshOrders, loading } = useWms();
  const [isSwitchModalOpen, setIsSwitchModalOpen] = useState(false);
  const { resolvedTheme, changeTheme } = useTheme();

  const staffName = activeWorker?.name || station.operatorName;
  const staffCode = activeWorker?.staffCode || station.operatorId;
  const initials = staffName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleToggleTheme = () => {
    changeTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
  };

  const handleSignOut = () => {
    clearActiveWorkerSession();
  };

  return (
    <>
      <header className="bg-white/95 dark:bg-navy-950/95 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/10 sticky top-0 z-40 h-14 sm:h-16 px-3 sm:px-5 transition-colors">
        <div className="max-w-7xl h-full mx-auto flex items-center justify-between gap-2">
          {/* Left: Brand & Staff Identity */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <Link
              href="/wms"
              className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 flex items-center justify-center font-black text-white text-base sm:text-lg shadow-md shadow-orange-600/25 hover:scale-[1.03] active:scale-95 transition-all shrink-0"
              aria-label="Fulfillio Staff Portal Home"
            >
              F
            </Link>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Link
                  href="/wms"
                  className="font-extrabold text-sm sm:text-base tracking-tight text-navy-900 dark:text-white truncate"
                >
                  Fulfill<span className="text-orange-500">io</span>{' '}
                  <span className="text-navy-900 dark:text-white">Staff</span>
                  <span className="hidden xs:inline sm:inline"> Portal</span>
                </Link>
                <span className="hidden sm:inline-flex items-center gap-1 text-[10px] uppercase font-bold tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 px-2 py-0.5 rounded-full">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live Floor
                </span>
              </div>

              <button
                type="button"
                onClick={() => setIsSwitchModalOpen(true)}
                className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 hover:text-orange-600 dark:hover:text-orange-400 transition-colors truncate max-w-[185px] sm:max-w-none cursor-pointer"
                title="Tap to switch staff or workstation"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 sm:hidden shrink-0" />
                <span className="font-mono font-bold text-orange-600 dark:text-orange-400 shrink-0">
                  {staffCode}
                </span>
                <span className="truncate font-semibold text-navy-800 dark:text-slate-200">
                  {staffName}
                </span>
                <span className="hidden md:inline text-slate-300 dark:text-slate-600">•</span>
                <span className="hidden md:inline truncate">{station.stationName}</span>
                <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
              </button>
            </div>
          </div>

          {/* Right: Compact Touch-Friendly Action Tools */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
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
              className="h-9 w-9 sm:w-auto sm:px-3 rounded-xl bg-slate-100/90 dark:bg-navy-900 hover:bg-slate-200/80 dark:hover:bg-navy-800 text-navy-800 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-200/80 dark:border-white/10 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
              title="Sync live orders"
              aria-label="Sync live orders"
            >
              <RefreshCw className={`h-4 w-4 text-orange-600 dark:text-orange-400 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden lg:inline">Sync</span>
            </button>

            {/* Quick Shift / Station Switch */}
            <button
              type="button"
              onClick={() => setIsSwitchModalOpen(true)}
              className="hidden sm:flex h-9 px-3 rounded-xl bg-slate-100/90 dark:bg-navy-900 hover:bg-slate-200/80 dark:hover:bg-navy-800 text-navy-800 dark:text-slate-200 text-xs font-semibold items-center gap-1.5 border border-slate-200/80 dark:border-white/10 transition-all active:scale-95 cursor-pointer"
              title="Switch Station or Staff Profile"
            >
              <span className="h-5 w-5 rounded-md bg-orange-500/15 text-orange-600 dark:text-orange-400 font-black text-[10px] flex items-center justify-center">
                {initials}
              </span>
              <span className="hidden md:inline">Switch Staff</span>
              <ArrowRightLeft className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={handleToggleTheme}
              className="h-9 w-9 rounded-xl bg-slate-100/90 dark:bg-navy-900 hover:bg-slate-200/80 dark:hover:bg-navy-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-white/10 flex items-center justify-center transition-all active:scale-95 cursor-pointer"
              title="Toggle Light / Dark Theme"
              aria-label="Toggle theme"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {/* Audio Toggle */}
            <button
              type="button"
              onClick={toggleAudio}
              className={`h-9 w-9 rounded-xl border flex items-center justify-center transition-all active:scale-95 cursor-pointer ${
                audioEnabled
                  ? 'bg-orange-500/10 border-orange-500/25 text-orange-600 dark:text-orange-400'
                  : 'bg-slate-100/90 dark:bg-navy-900 border-slate-200/80 dark:border-white/10 text-slate-400'
              }`}
              title={audioEnabled ? 'Audio chime enabled' : 'Audio chime muted'}
              aria-label={audioEnabled ? 'Mute audio chime' : 'Enable audio chime'}
            >
              {audioEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            {/* Sign Out */}
            <Link
              href="/login?role=staff"
              onClick={handleSignOut}
              className="h-9 w-9 sm:w-auto sm:px-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-rose-500/20 flex items-center justify-center gap-1.5 text-xs font-bold transition-all active:scale-95"
              title="Sign Out of Staff Portal"
              aria-label="Sign Out"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden md:inline">Sign Out</span>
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
