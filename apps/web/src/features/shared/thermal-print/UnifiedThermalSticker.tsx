'use client';

import React from 'react';
import { sanitizeSafeMediaSrc } from '@/lib/urlSafety';
import { MemoPrintFormat } from '@/lib/printUtils';

export interface ThermalStickerItem {
  sku: string;
  title: string;
  color?: string;
  size?: string;
  qty: number;
  /** Unit price for a single unit of this item */
  price: number;
}

export interface UnifiedThermalStickerProps {
  orderId: string;
  memoCode: string;
  resellerName: string;
  resellerPhone: string;
  resellerEmail?: string;
  resellerAddress: string;
  brandColor?: string;
  logoUrl?: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  city: string;
  codAmount: number;
  subtotal?: number;
  deliveryFee?: number;
  discount?: number;
  totalAmount?: number;
  advancePayment?: number;
  advancePaymentMethod?: string;
  paymentStatus?: string;
  orderDate?: string;
  courierProvider?: string;
  consignmentId?: string;
  trackingCode?: string;
  packagingType?: string;
  items: ThermalStickerItem[];
  courierNote?: string;
  /** @deprecated Use courierNote — kept only as optional fallback for legacy callers */
  orderNote?: string;
  footerTerms?: string;
  paperFormat?: MemoPrintFormat;
}

function formatTaka(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `৳${Math.round(safe).toLocaleString()}`;
}

export function shortenProductTitle(title: string, maxLen = 30): string {
  let clean = String(title || 'Ordered Product')
    .replace(/\s*\(\+\d+\s*more\)/gi, '')
    .replace(/\s*\+\s*\d+\s*more/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return 'Ordered Product';
  if (clean.length <= maxLen) return clean;

  // Strip trailing parenthetical or dash/pipe variant descriptors when title is verbose
  const strippedParen = clean.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (strippedParen.length >= 10 && strippedParen.length < clean.length) {
    clean = strippedParen;
  }
  if (clean.length > maxLen) {
    const dashIdx = clean.search(/\s+[-–—|]\s+/);
    if (dashIdx >= 10) {
      clean = clean.slice(0, dashIdx).trim();
    }
  }

  if (clean.length <= maxLen) return clean;

  const limit = Math.max(1, maxLen - 1);
  const sliced = clean.slice(0, limit);
  const lastSpace = sliced.lastIndexOf(' ');
  const compact =
    lastSpace >= Math.floor(limit * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${compact.replace(/[,;:\-–—/|]+$/, '').trim()}…`;
}

export function UnifiedThermalSticker({
  orderId,
  memoCode,
  resellerName,
  resellerPhone,
  resellerEmail,
  resellerAddress,
  brandColor = '#111827',
  logoUrl,
  customerName,
  customerPhone,
  customerAddress,
  city,
  codAmount,
  subtotal,
  deliveryFee,
  discount,
  totalAmount,
  advancePayment,
  advancePaymentMethod,
  paymentStatus,
  orderDate,
  courierProvider,
  trackingCode,
  packagingType = 'POLY_SMALL',
  items,
  courierNote,
  orderNote,
  footerTerms,
  paperFormat = 'THERMAL_4X6',
}: UnifiedThermalStickerProps) {
  const resolvedCourierNote = (courierNote ?? orderNote ?? '').trim();
  const resolvedFooterTerms = (footerTerms || '').trim();
  const safeItems = Array.isArray(items) ? items : [];
  const computedItemsSubtotal = safeItems.reduce(
    (sum, item) => sum + (Number(item.price) || 0) * (Number(item.qty) || 1),
    0,
  );
  const resolvedSubtotal =
    subtotal !== undefined && Number.isFinite(subtotal) && subtotal > 0
      ? subtotal
      : computedItemsSubtotal > 0
      ? computedItemsSubtotal
      : Math.max(0, (totalAmount ?? codAmount) - (deliveryFee ?? 0) + (discount ?? 0));
  const resolvedDeliveryFee = Number.isFinite(deliveryFee) ? Number(deliveryFee) : 0;
  const resolvedDiscount = Number.isFinite(discount) ? Number(discount) : 0;
  const resolvedAdvancePayment = Number.isFinite(advancePayment) ? Number(advancePayment) : 0;
  const resolvedTotal =
    totalAmount !== undefined && Number.isFinite(totalAmount) && totalAmount > 0
      ? totalAmount
      : Math.max(0, resolvedSubtotal + resolvedDeliveryFee - resolvedDiscount);
  const resolvedCod = Number.isFinite(codAmount)
    ? Math.max(0, Number(codAmount))
    : Math.max(0, resolvedTotal - resolvedAdvancePayment);
  const isFullyPaid =
    paymentStatus === 'Paid' || (resolvedCod === 0 && resolvedTotal > 0);
  const displayDate = orderDate || new Date().toLocaleDateString('en-GB');
  const safeLogoSrc = sanitizeSafeMediaSrc(logoUrl);
  const cleanEmail = (resellerEmail || '').trim();
  const cleanPhone = (resellerPhone || '').trim();
  const cleanAddress = (resellerAddress || '').trim();
  const formattedOrderId = `#${orderId.replace(/^#/, '')}`;
  const cleanCourier =
    courierProvider && courierProvider.trim().toUpperCase() !== 'STANDARD'
      ? courierProvider.trim().toUpperCase()
      : '';
  const cleanTracking =
    trackingCode && trackingCode.trim() && trackingCode.trim().toUpperCase() !== 'PENDING'
      ? trackingCode.trim()
      : '';
  const contactLine = [cleanPhone ? `Hotline: ${cleanPhone}` : '', cleanEmail]
    .filter(Boolean)
    .join(' · ');

  if (paperFormat === 'POS_80MM') {
    return (
      <div
        className="bg-white text-black mx-auto shadow-xl border border-neutral-300 overflow-hidden font-sans select-none flex flex-col print:shadow-none print:border-0 print:w-[78mm] print:max-w-full print:mx-0"
        style={{
          width: '302px',
          padding: '10px 8px',
          boxSizing: 'border-box',
          WebkitPrintColorAdjust: 'exact',
          printColorAdjust: 'exact',
        }}
      >
        <div
          className="w-full mb-2"
          style={{ height: '3px', backgroundColor: brandColor }}
        />

        {/* CENTERED STORE HEADER */}
        <div className="text-center space-y-0.5 pb-1.5">
          {safeLogoSrc ? (
            <div className="flex justify-center mb-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={safeLogoSrc}
                alt={resellerName}
                className="max-h-9 max-w-[140px] object-contain"
              />
            </div>
          ) : null}
          <h2 className="text-[13px] font-black uppercase tracking-tight leading-tight text-black">
            {resellerName}
          </h2>
          {contactLine ? (
            <p className="text-[9px] font-semibold text-neutral-700 leading-tight">
              {contactLine}
            </p>
          ) : null}
          {cleanAddress ? (
            <p className="text-[8.5px] text-neutral-600 leading-snug">{cleanAddress}</p>
          ) : null}
        </div>

        {/* COMPACT RECEIPT META BAR */}
        <div className="border-y border-dashed border-neutral-900 py-1.5 my-1.5 flex items-center justify-between gap-2 text-[9px]">
          <span className="font-mono font-bold text-black truncate">
            {formattedOrderId} · {displayDate}
          </span>
          <span className="inline-block bg-black text-white text-[8.5px] font-mono font-bold px-1.5 py-0.5 rounded shrink-0">
            {memoCode}
          </span>
        </div>

        {/* FULL-WIDTH INVERTED COD / PAID BANNER */}
        <div className="bg-black text-white rounded-md px-2.5 py-1.5 flex items-center justify-between gap-2 mb-2">
          <div className="min-w-0">
            <p className="text-[7.5px] font-bold uppercase tracking-wider text-neutral-300 leading-none">
              {isFullyPaid ? 'PAID IN FULL' : 'CASH ON DELIVERY'}
            </p>
            <span className="inline-block mt-1 bg-white/15 text-white text-[8px] font-bold px-1.5 py-0.5 rounded uppercase leading-none">
              {city || 'DHAKA'} HUB
            </span>
          </div>
          <p className="text-[16px] font-black font-mono leading-none shrink-0">
            {isFullyPaid ? 'PAID' : formatTaka(resolvedCod)}
          </p>
        </div>

        {/* SINGLE-COLUMN DELIVER TO */}
        <div className="pb-2 mb-2 border-b border-dashed border-neutral-400">
          <p className="text-[7.5px] font-bold uppercase tracking-widest text-neutral-500">
            DELIVER TO
          </p>
          <p className="text-[11px] font-black text-black leading-tight mt-0.5">
            {customerName}
          </p>
          <p className="text-[10.5px] font-extrabold font-mono text-black mt-0.5">
            {customerPhone}
          </p>
          <p className="text-[9.5px] text-neutral-800 leading-snug mt-0.5">
            {customerAddress}
          </p>
          {cleanCourier || cleanTracking ? (
            <p className="text-[8.5px] font-mono font-bold text-neutral-700 mt-1">
              {[cleanCourier, cleanTracking].filter(Boolean).join(' · ')}
            </p>
          ) : null}
        </div>

        {/* 2-LINE PER-ITEM RECEIPT LIST */}
        <div className="pb-2 mb-2 border-b border-dashed border-neutral-900">
          <div className="flex items-center justify-between text-[8px] font-black uppercase tracking-wider text-neutral-600 pb-1 mb-1 border-b border-neutral-300">
            <span>Item</span>
            <span>Amount</span>
          </div>
          {safeItems.length > 0 ? (
            <div className="divide-y divide-neutral-200">
              {safeItems.map((item, idx) => {
                const qty = Number(item.qty) || 1;
                const unitPrice = Number(item.price) || 0;
                const lineTotal = unitPrice * qty;
                const variantParts = [item.color, item.size]
                  .filter((v) => v && v !== 'Standard' && v !== 'STD' && v !== 'FREE')
                  .join(' / ');
                const compactTitle = shortenProductTitle(item.title, 28);
                return (
                  <div key={`${item.sku || 'item'}-${idx}`} className="py-1">
                    <div className="flex items-start justify-between gap-2 text-[10px] leading-tight">
                      <span className="font-bold text-black min-w-0 truncate" title={item.title}>
                        {compactTitle}
                      </span>
                      <span className="font-black font-mono text-black shrink-0">
                        {formatTaka(lineTotal)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[8.5px] font-mono text-neutral-600 mt-0.5">
                      <span className="truncate">
                        {item.sku || 'SKU'}
                        {variantParts ? ` · ${variantParts}` : ''}
                      </span>
                      <span className="shrink-0">
                        {qty} × {formatTaka(unitPrice)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="py-2 text-center text-[9.5px] text-neutral-500">
              No line items recorded
            </p>
          )}
        </div>

        {/* DASHED RECEIPT TOTALS */}
        <div className="pb-2 border-b border-dashed border-neutral-900 text-[9.5px] space-y-0.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-neutral-700">Subtotal</span>
            <span className="font-mono font-bold text-black">{formatTaka(resolvedSubtotal)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-semibold text-neutral-700">Delivery</span>
            <span className="font-mono font-bold text-black">
              {resolvedDeliveryFee > 0 ? `+${formatTaka(resolvedDeliveryFee)}` : formatTaka(0)}
            </span>
          </div>
          {resolvedDiscount > 0 ? (
            <div className="flex items-center justify-between">
              <span className="font-semibold text-neutral-700">Discount</span>
              <span className="font-mono font-bold text-black">
                -{formatTaka(resolvedDiscount)}
              </span>
            </div>
          ) : null}
          <div className="flex items-center justify-between border-t border-neutral-300 pt-1 mt-1 text-[10.5px]">
            <span className="font-black uppercase text-black">Total</span>
            <span className="font-mono font-black text-black">{formatTaka(resolvedTotal)}</span>
          </div>
          {resolvedAdvancePayment > 0 ? (
            <div className="flex items-center justify-between">
              <span className="font-semibold text-neutral-700">
                Advance Paid{advancePaymentMethod ? ` (${advancePaymentMethod})` : ''}
              </span>
              <span className="font-mono font-bold text-black">
                -{formatTaka(resolvedAdvancePayment)}
              </span>
            </div>
          ) : null}
          <div className="flex items-center justify-between border-t border-neutral-900 pt-1 mt-1 text-[11px]">
            <span className="font-black uppercase text-black">
              {isFullyPaid ? 'PAID' : 'PAYABLE'}
            </span>
            <span className="font-mono font-black text-black">
              {isFullyPaid ? formatTaka(0) : formatTaka(resolvedCod)}
            </span>
          </div>
        </div>

        {/* OPTIONAL COURIER NOTE */}
        {resolvedCourierNote ? (
          <div className="border-l-[3px] border-black bg-neutral-100 px-2 py-1.5 my-2 text-[8.5px] text-black leading-snug rounded-r">
            <strong className="uppercase tracking-wide">Courier Note:</strong>{' '}
            <span className="whitespace-pre-line font-medium">{resolvedCourierNote}</span>
          </div>
        ) : null}

        {/* OPTIONAL MERCHANT BOTTOM NOTE */}
        {resolvedFooterTerms ? (
          <div className="py-1.5 text-center text-[8.5px] font-medium text-neutral-800 leading-snug">
            <strong>Note:</strong>{' '}
            <span className="whitespace-pre-line">{resolvedFooterTerms}</span>
          </div>
        ) : null}

        {/* MINIMAL TEAR-OFF FOOTER */}
        <div className="mt-auto pt-1.5 border-t border-dashed border-neutral-400 flex items-center justify-between text-[8px] font-mono font-bold text-neutral-600">
          <span>PKG: {packagingType}</span>
          <span>80MM POS</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="bg-white text-black mx-auto shadow-xl border border-neutral-300 overflow-hidden font-sans select-none flex flex-col print:shadow-none print:border-0 print:!min-h-0 print:!h-auto print:w-[4in] print:max-w-full print:mx-0"
      style={{
        width: '384px',
        minHeight: '440px',
        padding: '12px',
        boxSizing: 'border-box',
        WebkitPrintColorAdjust: 'exact',
        printColorAdjust: 'exact',
      }}
    >
      {/* SLEEK 3PX TOP BRAND ACCENT BAR */}
      <div
        className="w-full rounded-full mb-2.5"
        style={{ height: '3px', backgroundColor: brandColor }}
      />

      {/* TOP HEADER: WHITE-LABEL RESELLER BRANDING */}
      <div className="pb-2.5 mb-2.5 border-b border-neutral-200 flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 flex-1 min-w-0">
          {safeLogoSrc ? (
            <div className="w-10 h-10 flex items-center justify-center p-1 rounded-lg bg-white border border-neutral-200 shrink-0 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={safeLogoSrc}
                alt={resellerName}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-black uppercase tracking-tight leading-tight text-black truncate">
              {resellerName}
            </h2>
            {contactLine ? (
              <p className="text-[9.5px] font-bold text-neutral-800 leading-tight mt-0.5 truncate">
                {contactLine}
              </p>
            ) : null}
            {cleanAddress ? (
              <p className="text-[9px] text-neutral-600 leading-snug mt-0.5 line-clamp-1">
                {cleanAddress}
              </p>
            ) : null}
          </div>
        </div>
        <div className="text-right shrink-0 space-y-0.5">
          <span className="inline-block bg-black text-white text-[9px] font-mono font-bold px-2 py-0.5 rounded-md">
            {memoCode}
          </span>
          <p className="text-[11px] font-mono font-black text-black leading-tight">
            {formattedOrderId}
          </p>
          <p className="text-[9px] font-medium text-neutral-500 leading-none">{displayDate}</p>
        </div>
      </div>

      {/* MODERN SPLIT CARD: SHIP TO + HIGH-CONTRAST PAYMENT HERO */}
      <div className="rounded-xl border border-neutral-900 overflow-hidden grid grid-cols-12 mb-2.5">
        <div className="col-span-7 p-2.5 pr-2">
          <p className="text-[7.5px] font-bold uppercase tracking-widest text-neutral-500">
            SHIP TO
          </p>
          <p className="text-xs font-black text-black leading-tight mt-0.5">{customerName}</p>
          <p className="text-[11px] font-extrabold font-mono text-black mt-0.5">{customerPhone}</p>
          <p className="text-[9.5px] text-neutral-700 leading-snug mt-0.5">{customerAddress}</p>
        </div>
        <div className="col-span-5 bg-black text-white p-2.5 flex flex-col justify-center items-center text-center">
          <p className="text-[7.5px] font-bold uppercase tracking-wider text-neutral-300 leading-none">
            {isFullyPaid ? 'PAID IN FULL' : 'CASH ON DELIVERY'}
          </p>
          <p className="text-base font-black font-mono text-white leading-tight mt-1">
            {isFullyPaid ? 'PAID' : formatTaka(resolvedCod)}
          </p>
          <span className="inline-block mt-1 bg-white/15 text-white text-[8px] font-bold px-1.5 py-0.5 rounded uppercase leading-none">
            {city || 'DHAKA'} HUB
          </span>
          {cleanCourier ? (
            <span className="inline-block mt-1 border border-white/25 text-neutral-200 text-[7.5px] font-mono font-bold px-1.5 py-0.5 rounded uppercase leading-none">
              {cleanCourier}
            </span>
          ) : null}
        </div>
      </div>

      {/* CLEAN MODERN ITEMS TABLE */}
      <div className="pb-2 mb-2 border-b border-dashed border-neutral-300">
        <table className="w-full table-fixed text-left border-collapse">
          <thead>
            <tr className="bg-neutral-100 text-[8px] font-black uppercase tracking-wider text-neutral-700">
              <th className="py-1.5 px-1.5 rounded-l-md">Product / SKU</th>
              <th className="py-1.5 text-center w-9">Qty</th>
              <th className="py-1.5 text-right w-14">Rate</th>
              <th className="py-1.5 pr-1.5 text-right w-16 rounded-r-md">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 text-[10px]">
            {safeItems.length > 0 ? (
              safeItems.map((item, idx) => {
                const qty = Number(item.qty) || 1;
                const unitPrice = Number(item.price) || 0;
                const lineTotal = unitPrice * qty;
                const variantParts = [item.color, item.size]
                  .filter((v) => v && v !== 'Standard' && v !== 'STD' && v !== 'FREE')
                  .join(' / ');
                const compactTitle = shortenProductTitle(item.title, 30);
                return (
                  <tr key={`${item.sku || 'item'}-${idx}`}>
                    <td className="py-1.5 px-1.5 align-top overflow-hidden">
                      <p className="font-bold text-black leading-tight truncate" title={item.title}>
                        {compactTitle}
                      </p>
                      <p className="text-[8px] font-mono text-neutral-600 leading-tight mt-0.5 truncate">
                        {item.sku || 'SKU'}
                        {variantParts ? ` · ${variantParts}` : ''}
                      </p>
                    </td>
                    <td className="py-1.5 text-center font-black font-mono align-top">{qty}×</td>
                    <td className="py-1.5 text-right font-mono text-neutral-700 align-top">
                      {formatTaka(unitPrice)}
                    </td>
                    <td className="py-1.5 pr-1.5 text-right font-black font-mono text-black align-top">
                      {formatTaka(lineTotal)}
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={4} className="py-2 text-center text-[10px] text-neutral-500">
                  No line items recorded
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* CLEAN FINANCIAL BREAKDOWN */}
      <div className="pb-2 mb-2 text-[10px] space-y-0.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-neutral-600">Subtotal</span>
          <span className="font-mono font-bold text-black">{formatTaka(resolvedSubtotal)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-semibold text-neutral-600">Delivery Charge</span>
          <span className="font-mono font-bold text-black">
            {resolvedDeliveryFee > 0 ? `+${formatTaka(resolvedDeliveryFee)}` : formatTaka(0)}
          </span>
        </div>
        {resolvedDiscount > 0 ? (
          <div className="flex items-center justify-between">
            <span className="font-semibold text-neutral-600">Discount</span>
            <span className="font-mono font-bold text-black">
              -{formatTaka(resolvedDiscount)}
            </span>
          </div>
        ) : null}
        <div className="flex items-center justify-between border-t border-neutral-300 pt-1 mt-1 text-[11px]">
          <span className="font-black uppercase text-black">Total</span>
          <span className="font-mono font-black text-black">{formatTaka(resolvedTotal)}</span>
        </div>
        {resolvedAdvancePayment > 0 ? (
          <div className="flex items-center justify-between">
            <span className="font-semibold text-neutral-600">
              Advance Paid{advancePaymentMethod ? ` (${advancePaymentMethod})` : ''}
            </span>
            <span className="font-mono font-bold text-black">
              -{formatTaka(resolvedAdvancePayment)}
            </span>
          </div>
        ) : null}
        <div className="flex items-center justify-between bg-neutral-100 border border-neutral-900 rounded-lg px-2 py-1 mt-1 text-[11px]">
          <span className="font-black uppercase text-black">
            {isFullyPaid ? 'COD Due (Paid)' : 'Payable / COD Due'}
          </span>
          <span className="font-mono font-black text-black text-xs">
            {formatTaka(resolvedCod)}
          </span>
        </div>
      </div>

      {/* COURIER / DELIVERY NOTE (strictly courierNote only) */}
      {resolvedCourierNote ? (
        <div className="border-l-[3px] border-black bg-neutral-100 px-2 py-1.5 mb-2 text-[9px] text-black leading-snug rounded-r">
          <strong className="uppercase tracking-wide">Courier Note:</strong>{' '}
          <span className="whitespace-pre-line font-medium">{resolvedCourierNote}</span>
        </div>
      ) : null}

      {/* OPTIONAL MERCHANT BOTTOM NOTE */}
      {resolvedFooterTerms ? (
        <div className="py-1.5 text-[8.5px] font-medium text-neutral-800 leading-tight">
          <strong>Note:</strong>{' '}
          <span className="whitespace-pre-line">{resolvedFooterTerms}</span>
        </div>
      ) : null}

      {/* MINIMAL FOOTER METADATA ROW */}
      <div className="mt-auto pt-1.5 border-t border-dashed border-neutral-300 flex items-center justify-between text-[8px] font-mono font-bold text-neutral-600">
        <span>PKG: {packagingType}</span>
        <span>{cleanTracking || '4×6" THERMAL'}</span>
      </div>
    </div>
  );
}
