'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Printer, RefreshCw, Loader2 } from 'lucide-react';
import { UnifiedThermalSticker } from '@/features/shared/thermal-print/UnifiedThermalSticker';
import { MemoFormatSelector } from '@/features/shared/thermal-print/MemoFormatSelector';
import {
  MemoPrintFormat,
  getSavedMemoPrintFormat,
  saveMemoPrintFormat,
  runIsolatedInvoicePrint,
} from '@/lib/printUtils';
import { authorizedPortalFetch, SyncedAdminMemoItem } from '@/lib/warehouseSync';
import { sanitizeSafeMediaSrc } from '@/lib/urlSafety';
import { getApiBaseUrl } from '@/lib/api/baseUrl';

const API_BASE = getApiBaseUrl();

function formatPaperSizeLabel(raw?: string): string {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'POS_80MM') return '80mm POS Slip';
  if (upper === 'A5') return 'A5 Invoice';
  if (upper === 'A4') return 'A4 Invoice';
  return '4x6 Thermal Sticker';
}

type AdminMemoItemWithEmail = SyncedAdminMemoItem & { email?: string };

function mapApiMemoToAdminItem(m: any): AdminMemoItemWithEmail {
  const cfg = m?.layout || m?.designConfig || {};
  const header = cfg?.header || {};
  const footer = cfg?.footer || {};
  const merchantCode = String(m?.merchant?.merchantCode || m?.merchantCode || 'MC-000').toUpperCase();
  const merchantName = m?.merchant?.businessName || m?.merchantName || merchantCode;
  const created = m?.createdAt
    ? new Date(m.createdAt).toISOString().split('T')[0]
    : new Date().toISOString().split('T')[0];

  return {
    id: m.id,
    code: m.memoCode || m.code || 'MEMO-DEFAULT',
    resellerName: cfg.resellerName || header.storeName || m.name || merchantName,
    merchantName,
    merchantCode,
    phone: cfg.phone || header.phone || m?.merchant?.phone || '',
    email: cfg.email || header.email || m?.merchant?.email || '',
    address: cfg.address || header.address || m?.merchant?.location || '',
    logoUrl: cfg.logoUrl || header.logoUrl || undefined,
    paperSize: formatPaperSizeLabel(cfg.paperSize),
    isDefault: Boolean(m.isDefault),
    color: cfg.accentColor || header.brandColor || '#4f46e5',
    note: String(cfg.note || footer.note || footer.terms || footer.thankYouMessage || '').trim(),
    sampleItems: [{ name: 'Sample Warehouse Item (XL)', qty: 1, price: '৳ 1,500' }],
    created,
  };
}

export default function AdminMemosPage() {
  const [memos, setMemos] = useState<AdminMemoItemWithEmail[]>([]);
  const [merchantsList, setMerchantsList] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [memoFilter, setMemoFilter] = useState<string>('ALL');
  const [printingMemo, setPrintingMemo] = useState<any | null>(null);
  const [memoFormat, setMemoFormat] = useState<MemoPrintFormat>('THERMAL_4X6');
  const cancelPrintRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setMemoFormat(getSavedMemoPrintFormat());
    return () => {
      cancelPrintRef.current?.();
    };
  }, []);

  const handleFormatChange = (next: MemoPrintFormat) => {
    setMemoFormat(next);
    saveMemoPrintFormat(next);
  };

  // Load canonical memos & merchants directly from PostgreSQL API
  const syncMemosFromDatabase = useCallback(async () => {
    setIsLoading(true);
    try {
      const [memosRes, merchantsRes] = await Promise.all([
        authorizedPortalFetch(`${API_BASE}/memos`, { portal: 'admin' }).catch(() => null),
        authorizedPortalFetch(`${API_BASE}/merchants/public-directory`, { portal: 'admin' }).catch(() => null),
      ]);

      if (memosRes?.ok) {
        const data = await memosRes.json();
        if (Array.isArray(data)) {
          setMemos(data.map(mapApiMemoToAdminItem));
        }
      }

      if (merchantsRes?.ok) {
        const data = await merchantsRes.json();
        const items = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [];
        setMerchantsList(items);
      }
    } catch (err) {
      console.warn('Error loading admin memos from database:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void syncMemosFromDatabase();
    const onSync = () => {
      void syncMemosFromDatabase();
    };
    window.addEventListener('fulfillio-warehouse-sync', onSync);
    return () => {
      window.removeEventListener('fulfillio-warehouse-sync', onSync);
    };
  }, [syncMemosFromDatabase]);

  const handlePrintSingleMemo = (memo: any) => {
    cancelPrintRef.current?.();
    setPrintingMemo(memo);
    cancelPrintRef.current = runIsolatedInvoicePrint(
      () => {
        cancelPrintRef.current = null;
        setPrintingMemo(null);
      },
      { memoFormat },
    );
  };

  // Dynamically extract all available merchants from merchant directory and current memos
  const merchantOptions = useMemo(() => {
    const map = new Map<string, string>();
    merchantsList.forEach((m) => {
      if (m.merchantCode) {
        map.set(m.merchantCode, m.storeName || m.businessName || m.merchantCode);
      }
    });
    memos.forEach((m) => {
      if (m.merchantCode && !map.has(m.merchantCode)) {
        map.set(m.merchantCode, m.merchantName || m.merchantCode);
      }
    });
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [merchantsList, memos]);

  const filteredMemos =
    memoFilter === 'ALL'
      ? memos
      : memos.filter((m) => m.merchantCode === memoFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900 dark:text-white">Memo &amp; Invoice Templates</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            All custom branded 4x6&quot; invoice &amp; memo slips designed by merchants. Click Print Test to print only the selected 4x6&quot; invoice.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MemoFormatSelector
            value={memoFormat}
            onChange={handleFormatChange}
            size="sm"
          />
          <button
            type="button"
            onClick={() => void syncMemosFromDatabase()}
            disabled={isLoading}
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-200 hover:border-orange-500/40 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Refresh memos from database"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
          <span className="text-xs text-slate-600 dark:text-slate-300">Filter Merchant:</span>
          <select
            value={memoFilter}
            onChange={(e) => setMemoFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-xs text-navy-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
          >
            <option value="ALL">All Merchants ({memos.length})</option>
            {merchantOptions.map((opt) => {
              const count = memos.filter((m) => m.merchantCode === opt.code).length;
              return (
                <option key={opt.code} value={opt.code}>
                  {opt.name} ({opt.code}){count > 0 ? ` [${count}]` : ''}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* Memo Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {isLoading && memos.length === 0 ? (
          <div className="col-span-full rounded-2xl border border-slate-200 dark:border-white/10 p-12 text-center bg-white/50 dark:bg-navy-900/50 flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-6 h-6 text-orange-500 animate-spin" />
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Loading merchant memos from PostgreSQL database...
            </p>
          </div>
        ) : filteredMemos.length === 0 ? (
          <div className="col-span-full rounded-2xl border-2 border-dashed border-slate-200 dark:border-white/10 p-12 text-center bg-white/50 dark:bg-navy-900/50">
            <div className="w-12 h-12 mx-auto rounded-full bg-slate-100 dark:bg-navy-800 flex items-center justify-center text-slate-400 mb-3">
              <Printer className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-navy-900 dark:text-white">No Memos Found</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
              No invoice or memo templates found for {memoFilter === 'ALL' ? 'any merchant' : `merchant ${memoFilter}`}. New memos designed in the Merchant Portal will appear here automatically.
            </p>
          </div>
        ) : (
          filteredMemos.map((memo) => (
            <div
              key={memo.id}
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/90 dark:bg-navy-900/90 overflow-hidden flex flex-col justify-between hover:border-slate-300 dark:hover:border-white/15 transition-all shadow-lg"
            >
            {/* Card Header */}
            <div className="p-4 border-b border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 tabular-nums text-xs font-bold border border-indigo-200 dark:border-indigo-800">
                    {memo.code}
                  </span>
                  {memo.isDefault && (
                    <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold border border-emerald-800">
                      Default
                    </span>
                  )}
                </div>
                <span className="text-xs text-slate-600 dark:text-slate-300 block mt-1">
                  Owner: <span className="text-navy-800 dark:text-slate-100 font-semibold">{memo.merchantName}</span> ({memo.merchantCode})
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-navy-800 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-white/15">
                {memo.paperSize}
              </span>
            </div>

            {/* Card Body — Minimalist Receipt Preview */}
            <div className="p-4 flex-1 bg-neutral-50/70 dark:bg-navy-950/30">
              <div className="rounded-lg border border-neutral-200 bg-white text-neutral-900 p-4 font-sans text-[10.5px] leading-[1.4]">
                {/* Centered Store Header */}
                <div className="text-center space-y-0.5">
                  {(() => {
                    const safeLogoSrc = sanitizeSafeMediaSrc(memo.logoUrl);
                    if (!safeLogoSrc) return null;
                    return (
                      <div className="flex justify-center mb-1.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={safeLogoSrc}
                          alt={memo.resellerName}
                          className="max-h-9 max-w-[140px] object-contain"
                        />
                      </div>
                    );
                  })()}
                  <div className="font-bold text-[13.5px] text-black leading-tight">
                    {memo.resellerName}
                  </div>
                  {memo.address ? (
                    <div className="text-neutral-800 leading-snug break-words">{memo.address}</div>
                  ) : null}
                  {memo.phone ? (
                    <div className="text-neutral-800 tabular-nums">{memo.phone}</div>
                  ) : null}
                  {memo.email ? (
                    <div className="text-neutral-700 break-all">{memo.email}</div>
                  ) : null}
                </div>

                <div className="border-t border-dashed border-neutral-500 my-2" />

                {/* Metadata */}
                <div className="space-y-0.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-700">Invoice</span>
                    <span className="font-bold text-black tabular-nums">ORD-9824</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-700">Customer</span>
                    <span className="text-neutral-900 text-right">Tariqul Islam</span>
                  </div>
                </div>

                <div className="border-t border-dashed border-neutral-500 my-2" />

                {/* Stacked Line Items */}
                <div className="space-y-2">
                  {memo.sampleItems.map((item, idx) => {
                    const numericPrice = Number(String(item.price).replace(/[^\d.]/g, '')) || 1500;
                    const formattedUnit = numericPrice.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    });
                    const formattedTotal = (numericPrice * (item.qty || 1)).toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    });
                    return (
                      <div key={idx} className="space-y-0.5">
                        <div className="font-bold text-black leading-snug">{item.name}</div>
                        <div className="text-neutral-700">
                          {memo.merchantCode}-ITEM-0{idx + 1}
                        </div>
                        <div className="flex justify-between gap-2 tabular-nums">
                          <span className="text-neutral-800">
                            {item.qty} pcs × {formattedUnit}
                          </span>
                          <span className="font-bold text-black">{formattedTotal}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="border-t border-dashed border-neutral-500 my-2" />

                {/* Totals */}
                <div className="space-y-0.5 tabular-nums">
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-800">Subtotal</span>
                    <span>1,500.00</span>
                  </div>
                  <div className="flex justify-between gap-2 pt-0.5 font-bold text-[12px] text-black">
                    <span>TOTAL (BDT)</span>
                    <span>1,500.00</span>
                  </div>
                </div>

                <div className="border-t border-dashed border-neutral-500 my-2" />

                {/* Payment */}
                <div className="space-y-0.5 tabular-nums">
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-800">Cash on Delivery</span>
                    <span>1,500.00</span>
                  </div>
                  <div className="flex justify-between gap-2 font-bold text-black">
                    <span>COD Payable</span>
                    <span>1,500.00</span>
                  </div>
                </div>

                <div className="border-t border-dashed border-neutral-500 my-2" />

                {/* Footer */}
                <div className="text-center space-y-1 text-neutral-800">
                  {memo.note ? (
                    <div className="leading-snug break-words">{memo.note}</div>
                  ) : null}
                  <div className="text-neutral-700 tabular-nums">
                    {memo.sampleItems.length} line(s)
                  </div>
                </div>
              </div>
            </div>

            {/* Card Footer Actions */}
            <div className="p-3 border-t border-slate-200 dark:border-white/10 bg-white/60 dark:bg-navy-900/60 flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">Created: {memo.created}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(memo.code);
                    alert(`Copied Memo Code: ${memo.code}`);
                  }}
                  className="px-2.5 py-1 rounded bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-xs text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-white/15 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Copy className="h-3 w-3" />
                  Copy Code
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintSingleMemo(memo)}
                  className="px-2.5 py-1 rounded bg-orange-600 hover:bg-orange-700 text-xs font-semibold text-white flex items-center gap-1 transition-colors shadow-sm cursor-pointer"
                >
                  <Printer className="h-3 w-3" />
                  Print Test
                </button>
              </div>
            </div>
          </div>
        )))}
      </div>

      {/* Isolated Thermal Print Portal for Memo Section */}
      {printingMemo &&
        typeof document !== 'undefined' &&
        createPortal(
          <div id="fulfillio-print-invoice-root" className="hidden print:block bg-white text-black">
            <div className="fulfillio-thermal-page-break">
              <UnifiedThermalSticker
                orderId="ORD-9824"
                memoCode={printingMemo.code}
                resellerName={printingMemo.resellerName}
                resellerPhone={printingMemo.phone}
                resellerEmail={
                  printingMemo.email ||
                  merchantsList.find((mc) => mc.merchantCode === printingMemo.merchantCode)?.email
                }
                resellerAddress={printingMemo.address}
                brandColor={printingMemo.color}
                logoUrl={printingMemo.logoUrl}
                footerTerms={printingMemo.note}
                paperFormat={memoFormat}
                customerName="Tariqul Islam"
                customerPhone="01711-234567"
                customerAddress="Banani Block-D, Dhaka"
                city="Dhaka"
                codAmount={3450}
                courierProvider="STEADFAST"
                consignmentId="CN-982401"
                trackingCode="TRK-STE-982401"
                packagingType="POLY_SMALL"
                items={printingMemo.sampleItems.map((it: any, idx: number) => ({
                  sku: `${printingMemo.merchantCode}-ITEM-0${idx + 1}`,
                  title: it.name,
                  color: 'STD',
                  size: 'XL',
                  qty: it.qty,
                  price: Number(String(it.price).replace(/[^\d]/g, '')) || 1800,
                }))}
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
