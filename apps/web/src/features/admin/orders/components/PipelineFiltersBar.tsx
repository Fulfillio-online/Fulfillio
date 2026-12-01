'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Printer,
  FileText,
  RotateCcw,
  Filter,
  ChevronDown,
  Check,
  MapPin,
} from 'lucide-react';
import { SearchInput } from '@/components/ui';
import { PipelineMainTab, WarehousePipelineOrder } from '../types';
import type { StaffProfileDto } from '@fulfillio/contracts';

interface PipelineFiltersBarProps {
  portalMode?: 'admin' | 'worker';
  activeTab: PipelineMainTab;
  pickSubFilter: 'READY' | 'WAITING';
  searchQuery: string;
  onSearchChange: (query: string) => void;
  merchantFilter: string;
  onMerchantFilterChange: (code: string) => void;
  merchants: Array<{ code: string; name: string }>;
  courierFilter: string;
  onCourierFilterChange: (courier: string) => void;
  binFilter?: string;
  onBinFilterChange?: (bin: string) => void;
  binOptions?: string[];
  myAssignedBins?: string[];
  staffFilter?: string;
  onStaffFilterChange?: (staffId: string) => void;
  staffOptions?: StaffProfileDto[];
  onResetFilters: () => void;
  selectedOrders: WarehousePipelineOrder[];
  onPrintPickSheet: () => void;
  onMarkWaiting: () => void;
  onMarkPicked: () => void;
  onResumePick: () => void;
  onPrintAndPack: () => void;
  onPrintManifest: () => void;
  onBookCourier: () => void;
  onConfirmHandover: () => void;
  onPrintMemos: () => void;
  onCancelSelected: () => void;
  onAssignStaffSelected?: () => void;
  onClaimSelected?: () => void;
  onUnassignSelected?: () => void;
}

export function PipelineFiltersBar({
  portalMode = 'admin',
  activeTab,
  pickSubFilter,
  searchQuery,
  onSearchChange,
  merchantFilter,
  onMerchantFilterChange,
  merchants,
  courierFilter,
  onCourierFilterChange,
  binFilter = 'ALL',
  onBinFilterChange,
  binOptions = [],
  myAssignedBins = [],
  staffFilter = 'ALL',
  onStaffFilterChange,
  staffOptions = [],
  onResetFilters,
  selectedOrders,
  onPrintPickSheet,
  onMarkWaiting,
  onMarkPicked,
  onResumePick,
  onPrintAndPack,
  onPrintManifest,
  onBookCourier,
  onConfirmHandover,
  onPrintMemos,
  onCancelSelected,
  onAssignStaffSelected,
  onClaimSelected,
  onUnassignSelected,
}: PipelineFiltersBarProps) {
  const [bulkAction, setBulkAction] = useState<string>('');
  const [binMenuOpen, setBinMenuOpen] = useState(false);
  const binMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setBulkAction('');
  }, [activeTab, pickSubFilter]);

  useEffect(() => {
    if (!binMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (binMenuRef.current && !binMenuRef.current.contains(e.target as Node)) {
        setBinMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBinMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [binMenuOpen]);

  const isWorker = portalMode === 'worker';
  const showMerchantFilter = !isWorker;
  const showCourierFilter = !isWorker || activeTab === 'dispatch';

  const hasActiveFilters = Boolean(
    searchQuery ||
      (showMerchantFilter && merchantFilter !== 'ALL') ||
      (showCourierFilter && courierFilter !== 'ALL') ||
      (binFilter && binFilter !== 'ALL') ||
      (!isWorker && staffFilter && staffFilter !== 'ALL')
  );

  const stageBulkOptions = useMemo(() => {
    const staffBulkItems =
      portalMode === 'worker'
        ? [
            { value: 'CLAIM_TO_ME', label: 'Claim / Assign to Me' },
            { value: 'UNASSIGN_STAFF', label: 'Release Assignment' },
          ]
        : [
            { value: 'ASSIGN_STAFF', label: 'Assign to Staff...' },
            { value: 'UNASSIGN_STAFF', label: 'Unassign Staff' },
          ];

    if (activeTab === 'pick') {
      if (pickSubFilter === 'WAITING') {
        return [
          { value: 'RESUME_PICK', label: 'Resume to Pick List' },
          ...staffBulkItems,
          { value: 'CANCEL', label: 'Cancel Orders' },
        ];
      }
      return [
        { value: 'MARK_PICKED', label: 'Mark Picked → Move to Pack' },
        { value: 'MARK_WAITING', label: 'Put on Hold / Not in Bin' },
        ...staffBulkItems,
        { value: 'PRINT_PICK_SHEET', label: 'Print Pick Sheet' },
        { value: 'CANCEL', label: 'Cancel Orders' },
      ];
    }

    if (activeTab === 'pack') {
      return [
        { value: 'PRINT_AND_PACK', label: 'Print 4x6" & Move to Dispatch' },
        { value: 'PRINT_MEMOS', label: 'Print 4x6" Memos Only' },
        ...staffBulkItems,
        { value: 'MARK_WAITING', label: 'Put on Hold' },
        { value: 'CANCEL', label: 'Cancel Orders' },
      ];
    }

    return [
      { value: 'BOOK_COURIER', label: 'Book Courier API' },
      { value: 'PRINT_MANIFEST', label: 'Print Handover Sheet' },
      { value: 'CONFIRM_HANDOVER', label: 'Confirm Handover to Driver' },
      ...staffBulkItems,
      { value: 'CANCEL', label: 'Cancel Orders' },
    ];
  }, [activeTab, pickSubFilter, portalMode]);

  const handleApplyBulkAction = () => {
    if (!bulkAction || selectedOrders.length === 0) return;

    switch (bulkAction) {
      case 'MARK_PICKED':
        onMarkPicked();
        break;
      case 'MARK_WAITING':
        onMarkWaiting();
        break;
      case 'RESUME_PICK':
        onResumePick();
        break;
      case 'PRINT_PICK_SHEET':
        onPrintPickSheet();
        break;
      case 'PRINT_AND_PACK':
        onPrintAndPack();
        break;
      case 'PRINT_MEMOS':
        onPrintMemos();
        break;
      case 'PRINT_MANIFEST':
        onPrintManifest();
        break;
      case 'BOOK_COURIER':
        onBookCourier();
        break;
      case 'CONFIRM_HANDOVER':
        onConfirmHandover();
        break;
      case 'CANCEL':
        onCancelSelected();
        break;
      case 'ASSIGN_STAFF':
        onAssignStaffSelected?.();
        break;
      case 'CLAIM_TO_ME':
        onClaimSelected?.();
        break;
      case 'UNASSIGN_STAFF':
        onUnassignSelected?.();
        break;
    }
    setBulkAction('');
  };

  const selectedBinLabel =
    binFilter === 'ALL'
      ? 'All Bins'
      : binFilter === 'MY_BINS'
      ? 'My Bins'
      : binFilter;

  if (isWorker) {
    return (
      <div className="space-y-2">
        {/* Compact Search + Bin Filter Dropdown Row */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="flex-1 min-w-0">
            <SearchInput
              value={searchQuery}
              onChange={onSearchChange}
              onClear={() => onSearchChange('')}
              placeholder="Search Order ID, Bin, SKU..."
              className="w-full text-xs"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onBinFilterChange && (
              <div ref={binMenuRef} className="relative flex-1 sm:flex-initial sm:min-w-[165px]">
                <button
                  type="button"
                  onClick={() => setBinMenuOpen((prev) => !prev)}
                  aria-haspopup="listbox"
                  aria-expanded={binMenuOpen}
                  aria-label="Filter by Bin Location"
                  className={`w-full h-10 px-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition-all cursor-pointer shadow-2xs ${
                    binFilter !== 'ALL'
                      ? 'bg-orange-500/10 dark:bg-orange-500/15 border-orange-500/40 text-orange-700 dark:text-orange-300'
                      : 'bg-white dark:bg-navy-900 border-slate-200 dark:border-white/10 text-navy-900 dark:text-slate-100 hover:border-orange-500/40'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {binFilter === 'MY_BINS' ? (
                      <MapPin className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                    ) : (
                      <Filter className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                    )}
                    <span className="truncate font-mono">{selectedBinLabel}</span>
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
                      binMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {binMenuOpen && (
                  <div
                    role="listbox"
                    className="absolute left-0 right-0 sm:left-auto sm:right-0 sm:min-w-[210px] mt-1.5 z-40 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-xl py-1.5 max-h-64 overflow-y-auto"
                  >
                    <button
                      type="button"
                      role="option"
                      aria-selected={binFilter === 'ALL'}
                      onClick={() => {
                        onBinFilterChange('ALL');
                        setBinMenuOpen(false);
                      }}
                      className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        binFilter === 'ALL'
                          ? 'bg-orange-500/10 text-orange-700 dark:text-orange-300 font-bold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 font-semibold'
                      }`}
                    >
                      <span className="font-mono">All Bins</span>
                      {binFilter === 'ALL' && <Check className="w-3.5 h-3.5 text-orange-500" />}
                    </button>

                    {myAssignedBins.length > 0 && (
                      <button
                        type="button"
                        role="option"
                        aria-selected={binFilter === 'MY_BINS'}
                        onClick={() => {
                          onBinFilterChange('MY_BINS');
                          setBinMenuOpen(false);
                        }}
                        title={myAssignedBins.join(', ')}
                        className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          binFilter === 'MY_BINS'
                            ? 'bg-orange-500/10 text-orange-700 dark:text-orange-300 font-bold'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 font-semibold'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <MapPin className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                          <span className="truncate font-mono">My Bins</span>
                        </span>
                        {binFilter === 'MY_BINS' && (
                          <Check className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                        )}
                      </button>
                    )}

                    {binOptions.length > 0 && (
                      <div className="my-1 border-t border-slate-100 dark:border-white/5" />
                    )}

                    {binOptions.map((bin) => (
                      <button
                        key={bin}
                        type="button"
                        role="option"
                        aria-selected={binFilter === bin}
                        onClick={() => {
                          onBinFilterChange(bin);
                          setBinMenuOpen(false);
                        }}
                        className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          binFilter === bin
                            ? 'bg-orange-500/10 text-orange-700 dark:text-orange-300 font-bold'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 font-semibold'
                        }`}
                      >
                        <span className="truncate font-mono">{bin}</span>
                        {binFilter === bin && (
                          <Check className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {showCourierFilter && (
              <select
                value={courierFilter}
                onChange={(e) => onCourierFilterChange(e.target.value)}
                aria-label="Filter by Courier Partner"
                className="h-10 px-3 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 focus:outline-none focus:border-orange-500 cursor-pointer shadow-2xs"
              >
                <option value="ALL">All Couriers</option>
                <option value="Steadfast">Steadfast</option>
                <option value="Pathao">Pathao</option>
                <option value="RedX">RedX</option>
              </select>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                title="Reset active filters"
                className="h-10 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 shadow-2xs active:scale-95 shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Contextual Bulk Actions Bar — only shown when orders are selected */}
        {selectedOrders.length > 0 && (
          <div className="flex items-center gap-2 p-2 rounded-xl bg-orange-500/10 border border-orange-500/30 animate-in fade-in">
            <span className="px-2 py-1 rounded-lg bg-orange-600 text-white font-mono text-[11px] font-bold shrink-0">
              {selectedOrders.length}
            </span>
            <select
              value={bulkAction}
              onChange={(e) => setBulkAction(e.target.value)}
              aria-label="Bulk Actions"
              className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-white dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 focus:outline-none focus:border-orange-500 cursor-pointer"
            >
              <option value="">Select Action...</option>
              {stageBulkOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleApplyBulkAction}
              disabled={!bulkAction}
              className={`h-9 px-3.5 rounded-lg text-xs font-bold transition-all border shrink-0 ${
                bulkAction
                  ? 'bg-orange-600 hover:bg-orange-500 text-white border-orange-600 shadow-xs cursor-pointer active:scale-95'
                  : 'bg-slate-100 dark:bg-navy-800 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-white/10 cursor-not-allowed opacity-60'
              }`}
            >
              Apply
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/90 dark:bg-navy-900/90 p-3 sm:p-4 shadow-sm space-y-3">
      {/* Row 1: Dedicated Search Bar & Stage-Specific Print Utility */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <div className="flex-1 w-full min-w-0">
          <SearchInput
            value={searchQuery}
            onChange={onSearchChange}
            onClear={() => onSearchChange('')}
            placeholder="Search Order ID, Bin Location, SKU, Product Title, Staff Name, Customer Name or Phone..."
            className="w-full text-xs"
          />
        </div>

        {((activeTab === 'pick' && pickSubFilter === 'READY') || activeTab === 'dispatch') && (
          <div className="flex items-center gap-2 shrink-0">
            {activeTab === 'pick' && pickSubFilter === 'READY' && (
              <button
                type="button"
                onClick={onPrintPickSheet}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors shrink-0"
              >
                <Printer className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                <span>Print Pick Sheet</span>
              </button>
            )}

            {activeTab === 'dispatch' && (
              <button
                type="button"
                onClick={onPrintManifest}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors shrink-0"
              >
                <FileText className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                <span>Print Handover Sheet</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Row 2: Stage-Scoped Bulk Actions -> Apply -> Merchant Filter -> Courier Filter -> Bin Filter -> Staff Filter -> Reset */}
      <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-white/5">
        <select
          value={bulkAction}
          onChange={(e) => setBulkAction(e.target.value)}
          aria-label="Bulk Actions"
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 focus:outline-none focus:border-orange-500 cursor-pointer shadow-2xs"
        >
          <option value="">Bulk Actions</option>
          {stageBulkOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleApplyBulkAction}
          disabled={!bulkAction || selectedOrders.length === 0}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
            bulkAction && selectedOrders.length > 0
              ? 'bg-orange-600 hover:bg-orange-500 text-white border-orange-600 shadow-sm cursor-pointer active:scale-95'
              : 'bg-slate-100 dark:bg-navy-800 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-white/10 cursor-not-allowed opacity-60'
          }`}
        >
          Apply
        </button>

        <select
          value={merchantFilter}
          onChange={(e) => onMerchantFilterChange(e.target.value)}
          aria-label="Filter by Merchant"
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 focus:outline-none focus:border-orange-500 cursor-pointer shadow-2xs"
        >
          <option value="ALL">All Merchants</option>
          {merchants.map((m) => (
            <option key={m.code} value={m.code}>
              {m.code} — {m.name}
            </option>
          ))}
          {merchantFilter !== 'ALL' && !merchants.some((m) => m.code === merchantFilter) && (
            <option value={merchantFilter}>{merchantFilter}</option>
          )}
        </select>

        <select
          value={courierFilter}
          onChange={(e) => onCourierFilterChange(e.target.value)}
          aria-label="Filter by Courier Partner"
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 focus:outline-none focus:border-orange-500 cursor-pointer shadow-2xs"
        >
          <option value="ALL">All Couriers</option>
          <option value="Steadfast">Steadfast</option>
          <option value="Pathao">Pathao</option>
          <option value="RedX">RedX</option>
        </select>

        {onBinFilterChange && (
          <select
            value={binFilter}
            onChange={(e) => onBinFilterChange(e.target.value)}
            aria-label="Filter by Bin Location"
            className={`max-w-full px-3 py-2 rounded-xl border text-xs font-semibold focus:outline-none focus:border-orange-500 cursor-pointer shadow-2xs ${
              binFilter !== 'ALL'
                ? 'bg-orange-500/10 dark:bg-orange-500/15 border-orange-500/35 text-orange-700 dark:text-orange-300'
                : 'bg-slate-50 dark:bg-navy-950 border-slate-200 dark:border-white/10 text-navy-800 dark:text-slate-100'
            }`}
          >
            <option value="ALL">All Bins</option>
            {myAssignedBins.length > 0 && (
              <option value="MY_BINS">My Assigned Bins</option>
            )}
            {binOptions.map((bin) => (
              <option key={bin} value={bin}>
                Bin: {bin}
              </option>
            ))}
          </select>
        )}

        {portalMode === 'admin' && onStaffFilterChange && (
          <select
            value={staffFilter}
            onChange={(e) => onStaffFilterChange(e.target.value)}
            aria-label="Filter by Assigned Staff"
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 focus:outline-none focus:border-orange-500 cursor-pointer shadow-2xs"
          >
            <option value="ALL">All Staff</option>
            <option value="UNASSIGNED">Unassigned Only</option>
            {staffOptions.map((stf) => (
              <option key={stf.id} value={stf.id}>
                {stf.staffCode} — {stf.name}
              </option>
            ))}
          </select>
        )}

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            title="Reset active filters"
            className="px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 shadow-2xs active:scale-95 animate-in fade-in"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>
    </div>
  );
}
