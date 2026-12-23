'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2, ShieldAlert, Feather } from 'lucide-react';
import {
  UnifiedThermalSticker,
  ThermalStickerItem,
} from '@/features/shared/thermal-print/UnifiedThermalSticker';
import { MemoFormatSelector } from '@/features/shared/thermal-print/MemoFormatSelector';
import {
  MemoPrintFormat,
  getSavedMemoPrintFormat,
  saveMemoPrintFormat,
} from '@/lib/printUtils';
import { CustomerNoteCard } from '@/features/shared/thermal-print/CustomerNoteCard';
import { useCustomerNoteDesigns } from '@/features/shared/thermal-print/customerNoteDesigns';
import { WarehousePipelineOrder } from '@/features/admin/orders/types';
import { STORAGE_KEY_ORDERS } from '@/features/admin/orders/mockData';
import {
  authorizedPortalFetch,
  ensurePortalSessionFresh,
  fetchOrderByIdFromDatabase,
  getActiveMerchantSession,
  getPortalAuthToken,
  isAdminLoggedIn,
  isMerchantLoggedIn,
  isWorkerLoggedIn,
  resolveActivePortal,
  getStoredMerchantOrdersForCode,
  getStoredMerchantProductsForCode,
  getStoredMerchantProfileForCode,
  getStoredMerchantMemosForCode,
  convertMerchantOrderToWarehouse,
} from '@/lib/warehouseSync';
import { getApiBaseUrl } from '@/lib/api/baseUrl';

const API_BASE = getApiBaseUrl();

function buildStickerItemsFromOrder(order: WarehousePipelineOrder): ThermalStickerItem[] {
  if (order.items && order.items.length > 0) {
    return order.items.map((it) => ({
      sku: it.sku || order.sku || 'SKU',
      title: (it.title || 'Ordered Product')
        .replace(/\s*\(\+\d+\s*more\)/gi, '')
        .replace(/\s*\+\s*\d+\s*more/gi, '')
        .trim(),
      color: it.color,
      size: it.size,
      qty: it.qty || 1,
      price: Number(it.unitPrice) || 0,
    }));
  }

  const qty = order.qty || 1;
  const fallbackUnitPrice =
    order.subtotal && order.subtotal > 0
      ? Math.round(order.subtotal / qty)
      : Math.round((order.totalAmount ?? order.codAmount) / qty);

  return [
    {
      sku: order.sku || 'SKU',
      title: order.productTitle || 'Ordered Product',
      color: order.color,
      size: order.size,
      qty,
      price: fallbackUnitPrice,
    },
  ];
}

export default function DedicatedThermalMemoPrintPage() {
  const params = useParams();
  const router = useRouter();
  const rawOrderId = decodeURIComponent((params?.orderId as string) || '');
  const cleanOrderId = rawOrderId.replace(/^#/, '').trim();

  const [order, setOrder] = useState<WarehousePipelineOrder | null>(null);
  const [footerTerms, setFooterTerms] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [printTarget, setPrintTarget] = useState<'MEMO' | 'NOTE'>('MEMO');
  const [memoFormat, setMemoFormat] = useState<MemoPrintFormat>('THERMAL_4X6');
  const { activeDesign } = useCustomerNoteDesigns();

  useEffect(() => {
    setMemoFormat(getSavedMemoPrintFormat());
  }, []);

  const handleFormatChange = (next: MemoPrintFormat) => {
    setMemoFormat(next);
    saveMemoPrintFormat(next);
  };

  useEffect(() => {
    let cancelled = false;

    const loadOrder = async () => {
      try {
        if (typeof window !== 'undefined') {
          const activePortal = resolveActivePortal();
          const hasAnySession =
            Boolean(getPortalAuthToken()) ||
            isAdminLoggedIn() ||
            isWorkerLoggedIn() ||
            isMerchantLoggedIn();
          if (!hasAnySession) {
            if (!cancelled) {
              setAuthRequired(true);
              setIsLoading(false);
            }
            return;
          }
          if (!getPortalAuthToken()) {
            const refreshed = await ensurePortalSessionFresh(activePortal);
            if (!refreshed && !cancelled) {
              setAuthRequired(true);
              setIsLoading(false);
              return;
            }
          }
        }

        // 1. Primary source: PostgreSQL backend via authenticated /api/orders/:id
        let resolved: WarehousePipelineOrder | null = await fetchOrderByIdFromDatabase(rawOrderId);

        // 2. Fallback: Active merchant's own cached orders only (no cross-tenant scan)
        if (!resolved && typeof window !== 'undefined') {
          const session = getActiveMerchantSession();
          if (session?.merchantCode) {
            const code = session.merchantCode;
            const merchantOrders = getStoredMerchantOrdersForCode(code);
            const match = merchantOrders.find(
              (mo) =>
                mo.id.toLowerCase() === cleanOrderId.toLowerCase() ||
                (mo.orderNumber &&
                  mo.orderNumber.replace(/^#/, '').toLowerCase() === cleanOrderId.toLowerCase()),
            );
            if (match) {
              const mProds = getStoredMerchantProductsForCode(code);
              const mProf = getStoredMerchantProfileForCode(code);
              const mMemos = getStoredMerchantMemosForCode(code, mProf);
              resolved = convertMerchantOrderToWarehouse(match, mProds, mMemos, mProf);
              const matchedMemo = mMemos.find(
                (m) => m.code.toUpperCase() === (match.memoCode || '').toUpperCase(),
              );
              if (matchedMemo?.note && !cancelled) {
                setFooterTerms(matchedMemo.note);
              }
            }
          }
        }

        // 3. Fallback: Admin / WMS cached orders (only if admin or warehouse worker is logged in)
        if (!resolved && typeof window !== 'undefined' && (isAdminLoggedIn() || isWorkerLoggedIn())) {
          const stored = localStorage.getItem(STORAGE_KEY_ORDERS);
          if (stored) {
            const list: WarehousePipelineOrder[] = JSON.parse(stored);
            if (Array.isArray(list)) {
              const found = list.find(
                (o) =>
                  o.id.toLowerCase() === cleanOrderId.toLowerCase() ||
                  o.id.replace(/^#/, '').toLowerCase() === cleanOrderId.toLowerCase(),
              );
              if (found) resolved = found;
            }
          }
        }

        // Enrich reseller memo branding directly from PostgreSQL (/api/memos/preview/:orderId),
        // with localStorage cache fallback only if backend template lookup is unavailable
        if (resolved?.memoNote && !cancelled) {
          setFooterTerms(resolved.memoNote);
        }

        if (resolved && typeof window !== 'undefined') {
          let enrichedFromDb = false;
          try {
            const targetId = resolved.dbId || resolved.id || cleanOrderId;
            const previewRes = await authorizedPortalFetch(
              `${API_BASE}/memos/preview/${encodeURIComponent(targetId)}`,
            );
            if (previewRes.ok) {
              const compiled = await previewRes.json();
              const tpl = compiled?.template || {};
              const hdr = tpl?.header || {};
              const ftr = tpl?.footer || {};
              const compiledEmail =
                tpl.email || hdr.email || compiled?.merchant?.email || resolved.resellerEmail;
              const compiledLogo =
                tpl.logoUrl || hdr.logoUrl || compiled?.merchant?.logoUrl || resolved.resellerLogo;
              const dbTerms = String(
                compiled?.footerNote || tpl.note || ftr.note || ftr.terms || ftr.thankYouMessage || '',
              ).trim();
              if (compiled?.memoCode && compiled.memoCode !== 'MEMO-SYSTEM-DEFAULT') {
                resolved = {
                  ...resolved,
                  memoCode: compiled.memoCode || resolved.memoCode,
                  memoNote: dbTerms || undefined,
                  courierNote: compiled.courierNote || resolved.courierNote,
                  resellerName:
                    tpl.resellerName || hdr.storeName || resolved.resellerName,
                  resellerPhone:
                    tpl.phone || hdr.phone || compiled?.merchant?.phone || resolved.resellerPhone,
                  resellerEmail: compiledEmail,
                  resellerAddress:
                    tpl.address || hdr.address || resolved.resellerAddress,
                  resellerLogo: compiledLogo,
                };
                if (!cancelled) {
                  setFooterTerms(dbTerms || undefined);
                }
                enrichedFromDb = true;
              } else {
                resolved = {
                  ...resolved,
                  resellerEmail: compiledEmail,
                  resellerLogo: compiledLogo,
                };
              }
            }
          } catch {
            // Fall through to local memo cache fallback
          }

          if (!enrichedFromDb && resolved.merchantCode) {
            const mProf = getStoredMerchantProfileForCode(resolved.merchantCode);
            const mMemos = getStoredMerchantMemosForCode(resolved.merchantCode, mProf);
            const matchedMemo =
              mMemos.find(
                (m) => m.code.toUpperCase() === (resolved?.memoCode || '').toUpperCase(),
              ) || mMemos.find((m) => m.isDefault);

            if (matchedMemo) {
              resolved = {
                ...resolved,
                resellerName: matchedMemo.resellerName || resolved.resellerName,
                resellerPhone: matchedMemo.phone || resolved.resellerPhone,
                resellerEmail:
                  (matchedMemo as { email?: string }).email ||
                  mProf?.email ||
                  resolved.resellerEmail,
                resellerAddress: matchedMemo.address || resolved.resellerAddress,
                resellerLogo: matchedMemo.logoUrl || resolved.resellerLogo,
              };
              if (matchedMemo.note && !cancelled) {
                setFooterTerms(matchedMemo.note);
              }
            } else if (mProf?.email && !resolved.resellerEmail) {
              resolved = {
                ...resolved,
                resellerEmail: mProf.email,
              };
            }
          }
        }

        if (!cancelled) {
          setOrder(resolved);
        }
      } catch (err) {
        console.error('Failed to load invoice order:', err);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    if (rawOrderId) {
      loadOrder();
    } else {
      setIsLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [rawOrderId, cleanOrderId]);

  const courierLabel = (order?.courier || 'STANDARD').toUpperCase();
  const displayOrderId = order?.id || cleanOrderId || 'ORD';
  const hasPersonalNote = Boolean(order?.personalNote && order.personalNote.trim());

  const handlePrintTarget = (target: 'MEMO' | 'NOTE') => {
    setPrintTarget(target);
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          window.print();
        });
      });
    }
  };

  const handleClose = () => {
    if (typeof window !== 'undefined' && window.opener) {
      window.close();
      return;
    }
    router.back();
  };

  const controlWidthClass =
    memoFormat === 'POS_80MM' ? 'max-w-[302px]' : 'max-w-[384px]';

  return (
    <div className="min-h-screen bg-neutral-100 text-neutral-900 py-6 px-4 print:bg-white print:p-0 print:m-0">
      <style>{`
        @media print {
          @page {
            size: ${memoFormat === 'POS_80MM' ? '80mm auto' : '4in 6in'};
            margin: 0mm;
          }
          body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
          }
        }
      `}</style>

      {/* Top Controls (Hidden when printing) */}
      <div className={`${controlWidthClass} mx-auto mb-4 space-y-2 print:hidden`}>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handlePrintTarget('MEMO')}
            disabled={isLoading || !order}
            className="w-full py-2 px-3 rounded-sm border border-neutral-400 bg-white hover:bg-neutral-50 disabled:opacity-50 text-xs font-medium text-neutral-900 transition-colors cursor-pointer"
          >
            Print
          </button>
          <button
            type="button"
            onClick={handleClose}
            className="w-full py-2 px-3 rounded-sm border border-neutral-400 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-900 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <MemoFormatSelector
            value={memoFormat}
            onChange={handleFormatChange}
            size="sm"
          />
          {hasPersonalNote && (
            <button
              type="button"
              onClick={() => handlePrintTarget('NOTE')}
              disabled={isLoading || !order}
              className="inline-flex items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 hover:bg-orange-100 disabled:opacity-50 px-2.5 py-1.5 text-[11px] font-semibold text-orange-700 cursor-pointer"
            >
              <Feather className="w-3 h-3" /> Print Personal Note
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="max-w-sm mx-auto py-16 flex flex-col items-center justify-center gap-3 text-neutral-600 text-xs">
          <Loader2 className="w-6 h-6 animate-spin text-neutral-500" />
          <span>Loading order items &amp; invoice breakdown...</span>
        </div>
      ) : authRequired ? (
        <div className="max-w-sm mx-auto py-10 px-6 bg-white border border-neutral-200 rounded-xl text-center space-y-3 shadow-sm">
          <ShieldAlert className="w-8 h-8 text-amber-500 mx-auto" />
          <h2 className="text-sm font-bold text-neutral-900">Authentication Required</h2>
          <p className="text-xs text-neutral-600">
            Please sign in to your Merchant, Staff, or Admin portal to view and print order invoices.
          </p>
          <button
            type="button"
            onClick={() => router.replace('/login')}
            className="px-4 py-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-xs font-semibold text-white cursor-pointer"
          >
            Go to Sign In
          </button>
        </div>
      ) : order ? (
        <div className="space-y-6 print:space-y-0">
          <div className={printTarget === 'MEMO' ? 'fulfillio-thermal-page-break' : 'print:hidden'}>
            <UnifiedThermalSticker
              orderId={displayOrderId}
              memoCode={order.memoCode || 'MEMO-DEFAULT'}
              resellerName={order.resellerName || order.merchantName || 'Merchant Store'}
              resellerPhone={order.resellerPhone || ''}
              resellerEmail={order.resellerEmail}
              resellerAddress={order.resellerAddress || ''}
              logoUrl={order.resellerLogo}
              customerName={order.customerName}
              customerPhone={order.customerPhone}
              customerAddress={order.customerAddress}
              city={order.city || 'Dhaka'}
              codAmount={order.codAmount}
              subtotal={order.subtotal}
              deliveryFee={order.deliveryFee}
              discount={order.discount}
              totalAmount={order.totalAmount}
              advancePayment={order.advancePayment}
              advancePaymentMethod={order.advancePaymentMethod}
              paymentStatus={order.paymentStatus}
              orderDate={order.createdAtIso}
              courierProvider={courierLabel}
              consignmentId={order.consignmentId || 'PENDING'}
              trackingCode={order.trackingCode || 'PENDING'}
              packagingType="POLY_SMALL"
              items={buildStickerItemsFromOrder(order)}
              courierNote={order.courierNote}
              footerTerms={footerTerms ?? order.memoNote}
              paperFormat={memoFormat}
            />
          </div>

          {hasPersonalNote && (
            <div className={printTarget === 'NOTE' ? 'fulfillio-thermal-page-break' : 'print:hidden'}>
              <div className="max-w-sm mx-auto mb-2 text-center text-[11px] font-semibold text-orange-700 print:hidden">
                Separate Personal Note Card (Inside Parcel — Prints Only via &quot;Print Personal Note&quot;)
              </div>
              <CustomerNoteCard
                orderId={displayOrderId}
                noteText={order.personalNote!.trim()}
                recipientName={order.customerName}
                showRecipient={activeDesign.showRecipient && Boolean(order.customerName)}
                senderName={order.resellerName || order.merchantName}
                showSender={activeDesign.showSender}
                storeName={order.resellerName || order.merchantName}
                logoUrl={order.resellerLogo}
                showOrderRef={activeDesign.showOrderRef}
                orderDate={
                  order.createdAtIso
                    ? new Date(order.createdAtIso).toLocaleDateString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })
                    : undefined
                }
                design={activeDesign}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="max-w-sm mx-auto py-10 px-6 bg-white border border-neutral-200 rounded-xl text-center space-y-2 shadow-sm">
          <ShieldAlert className="w-8 h-8 text-rose-500 mx-auto" />
          <h2 className="text-sm font-bold text-neutral-900">Order Invoice Not Found</h2>
          <p className="text-xs text-neutral-600">
            Could not load verified order <span className="font-mono text-neutral-900">{displayOrderId}</span> from the database.
          </p>
        </div>
      )}
    </div>
  );
}
