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
  /** Optional per-line discount amount */
  discount?: number;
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
  paymentMethod?: string;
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
  paperFormat?: MemoPrintFormat | 'A5' | 'A4';
}

function formatReceiptAmount(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatReceiptDateTime(raw?: string): string {
  if (!raw || !raw.trim()) {
    return formatDateToReceipt(new Date());
  }
  const trimmed = raw.trim();
  // Detect ISO-like timestamps (e.g. 2026-12-18T14:20:00Z or 2026-12-18)
  const looksIso = /^\d{4}-\d{2}-\d{2}([T\s].*)?$/.test(trimmed);
  if (!looksIso) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed;
  }
  return formatDateToReceipt(parsed);
}

function formatDateToReceipt(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  const hours24 = date.getHours();
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = String(hours24 % 12 || 12).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hours12}:${minutes} ${period}`;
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
  paymentMethod,
  paymentStatus,
  orderDate,
  courierProvider,
  trackingCode,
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
  const computedItemDiscounts = safeItems.reduce(
    (sum, item) => sum + Math.max(0, Number(item.discount) || 0),
    0,
  );

  const resolvedDeliveryFee = Number.isFinite(deliveryFee) ? Math.max(0, Number(deliveryFee)) : 0;
  const resolvedDiscount =
    discount !== undefined && Number.isFinite(discount)
      ? Math.max(0, Number(discount))
      : computedItemDiscounts;
  const resolvedSubtotal =
    subtotal !== undefined && Number.isFinite(subtotal) && subtotal > 0
      ? Number(subtotal)
      : computedItemsSubtotal > 0
      ? computedItemsSubtotal
      : Math.max(0, (totalAmount ?? codAmount) - resolvedDeliveryFee + resolvedDiscount);
  const resolvedAdvancePayment = Number.isFinite(advancePayment)
    ? Math.max(0, Number(advancePayment))
    : 0;
  const resolvedTotal =
    totalAmount !== undefined && Number.isFinite(totalAmount) && totalAmount > 0
      ? Number(totalAmount)
      : Math.max(0, resolvedSubtotal + resolvedDeliveryFee - resolvedDiscount);
  const resolvedCod = Number.isFinite(codAmount)
    ? Math.max(0, Number(codAmount))
    : Math.max(0, resolvedTotal - resolvedAdvancePayment);

  const isFullyPaid =
    paymentStatus === 'Paid' || (resolvedCod <= 0 && resolvedTotal > 0);
  const isPartialAdvance =
    !isFullyPaid && resolvedAdvancePayment > 0 && resolvedCod > 0;

  const displayDate = formatReceiptDateTime(orderDate);
  const safeLogoSrc = sanitizeSafeMediaSrc(logoUrl);
  const cleanEmail = (resellerEmail || '').trim();
  const cleanPhone = (resellerPhone || '').trim();
  const cleanAddress = (resellerAddress || '').trim();
  const cleanOrderId = String(orderId || '').replace(/^#/, '').trim();
  const cleanMemoCode = String(memoCode || '').trim();
  const cleanCity = (city || '').trim();
  const cleanCustomerAddress = (customerAddress || '').trim();
  const displayCustomerAddress =
    cleanCity &&
    cleanCustomerAddress &&
    !cleanCustomerAddress.toLowerCase().includes(cleanCity.toLowerCase())
      ? `${cleanCustomerAddress}, ${cleanCity}`
      : cleanCustomerAddress || cleanCity;

  const cleanCourier =
    courierProvider &&
    courierProvider.trim() &&
    courierProvider.trim().toUpperCase() !== 'STANDARD'
      ? courierProvider.trim()
      : '';
  const cleanTracking =
    trackingCode &&
    trackingCode.trim() &&
    trackingCode.trim().toUpperCase() !== 'PENDING'
      ? trackingCode.trim()
      : '';
  const courierLine = [cleanCourier, cleanTracking].filter(Boolean).join(' · ');

  const isPos80 = paperFormat === 'POS_80MM';
  const isA5 = paperFormat === 'A5';
  const isA4 = paperFormat === 'A4';

  const containerClassName = isPos80
    ? 'bg-white text-neutral-900 mx-auto w-full shadow-sm border border-neutral-200 font-sans print:shadow-none print:border-0 print:w-[78mm] print:max-w-full print:mx-0 text-[10.5px] leading-[1.4]'
    : isA5
    ? 'bg-white text-neutral-900 mx-auto w-full max-w-[440px] shadow-sm border border-neutral-200 font-sans print:shadow-none print:border-0 print:max-w-full text-[12.5px] leading-[1.45]'
    : isA4
    ? 'bg-white text-neutral-900 mx-auto w-full max-w-[560px] shadow-sm border border-neutral-200 font-sans print:shadow-none print:border-0 print:max-w-full text-[13.5px] leading-[1.5]'
    : 'bg-white text-neutral-900 mx-auto w-full shadow-sm border border-neutral-200 font-sans print:shadow-none print:border-0 print:w-[4in] print:max-w-full print:mx-0 text-[11.5px] leading-[1.45]';

  const containerStyle: React.CSSProperties = {
    ...(isPos80 ? { width: '302px', padding: '12px 10px' } : {}),
    ...(paperFormat === 'THERMAL_4X6' ? { width: '384px', padding: '16px 14px' } : {}),
    ...(isA5 ? { padding: '24px 20px' } : {}),
    ...(isA4 ? { padding: '32px 26px' } : {}),
    boxSizing: 'border-box',
    WebkitPrintColorAdjust: 'exact',
    printColorAdjust: 'exact',
  };

  const titleSizeCls = isPos80
    ? 'text-[14px]'
    : isA5
    ? 'text-[18px]'
    : isA4
    ? 'text-[20px]'
    : 'text-[16px]';

  const totalSizeCls = isPos80
    ? 'text-[12.5px]'
    : isA5
    ? 'text-[14.5px]'
    : isA4
    ? 'text-[16px]'
    : 'text-[13.5px]';

  const dividerCls = 'border-t border-dashed border-neutral-500 my-2.5';

  return (
    <div className={containerClassName} style={containerStyle}>
      {/* 1. Centered Store Header */}
      <div className="text-center pb-1">
        {safeLogoSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={safeLogoSrc}
            alt={resellerName}
            className="max-h-10 max-w-[140px] object-contain mx-auto mb-1.5"
          />
        ) : null}
        <h2 className={`${titleSizeCls} font-bold text-black leading-tight`}>
          {resellerName}
        </h2>
        {cleanAddress ? (
          <p className="text-neutral-800 leading-snug mt-0.5 break-words">
            {cleanAddress}
          </p>
        ) : null}
        {cleanPhone ? (
          <p className="text-neutral-800 tabular-nums mt-0.5">{cleanPhone}</p>
        ) : null}
        {cleanEmail ? (
          <p className="text-neutral-700 mt-0.5 break-all">{cleanEmail}</p>
        ) : null}
      </div>

      {/* Dashed Divider */}
      <div className={dividerCls} />

      {/* 2. Metadata Block */}
      <div className="space-y-0.5">
        <div className="flex items-start justify-between gap-3">
          <span className="text-neutral-700 shrink-0">Invoice</span>
          <span className="font-bold text-black text-right tabular-nums break-all">
            {cleanOrderId}
          </span>
        </div>
        <div className="flex items-start justify-between gap-3">
          <span className="text-neutral-700 shrink-0">Date</span>
          <span className="text-neutral-900 text-right tabular-nums">
            {displayDate}
          </span>
        </div>
        {cleanMemoCode ? (
          <div className="flex items-start justify-between gap-3">
            <span className="text-neutral-700 shrink-0">Memo</span>
            <span className="text-neutral-900 text-right break-all">
              {cleanMemoCode}
            </span>
          </div>
        ) : null}
        {courierLine ? (
          <div className="flex items-start justify-between gap-3">
            <span className="text-neutral-700 shrink-0">Courier</span>
            <span className="text-neutral-900 text-right break-words">
              {courierLine}
            </span>
          </div>
        ) : null}
        <div className="flex items-start justify-between gap-3">
          <span className="text-neutral-700 shrink-0">Customer</span>
          <span className="text-neutral-900 text-right break-words">
            {customerName}
          </span>
        </div>
        {customerPhone ? (
          <div className="flex items-start justify-between gap-3">
            <span className="text-neutral-700 shrink-0">Phone</span>
            <span className="text-neutral-900 text-right tabular-nums">
              {customerPhone}
            </span>
          </div>
        ) : null}
        {displayCustomerAddress ? (
          <div className="flex items-start justify-between gap-3">
            <span className="text-neutral-700 shrink-0">Address</span>
            <span className="text-neutral-900 text-right break-words">
              {displayCustomerAddress}
            </span>
          </div>
        ) : null}
      </div>

      {/* Dashed Divider */}
      <div className={dividerCls} />

      {/* 3. Stacked Line Items Block */}
      <div className="space-y-2.5">
        {safeItems.length > 0 ? (
          safeItems.map((item, idx) => {
            const qty = Number(item.qty) || 1;
            const unitPrice = Number(item.price) || 0;
            const itemDiscount = Math.max(0, Number(item.discount) || 0);
            const lineTotal = Math.max(0, unitPrice * qty - itemDiscount);
            const variantParts = [item.color, item.size]
              .map((v) => String(v || '').trim())
              .filter(
                (v) =>
                  v &&
                  v.toLowerCase() !== 'standard' &&
                  v.toUpperCase() !== 'STD' &&
                  v.toUpperCase() !== 'FREE',
              );
            const variantSuffix = variantParts.join(' / ');
            const cleanTitle = String(item.title || 'Ordered Product')
              .replace(/\s*\(\+\d+\s*more\)/gi, '')
              .replace(/\s*\+\s*\d+\s*more/gi, '')
              .replace(/\s+/g, ' ')
              .trim();
            const displayLineTitle = variantSuffix
              ? `${cleanTitle} — ${variantSuffix}`
              : cleanTitle;

            return (
              <div key={`${item.sku || 'item'}-${idx}`} className="space-y-0.5">
                <div className="font-bold text-black leading-snug break-words">
                  {displayLineTitle}
                </div>
                {item.sku ? (
                  <div className="text-neutral-700 leading-snug break-all">
                    {item.sku}
                  </div>
                ) : null}
                <div className="flex items-baseline justify-between gap-2 tabular-nums">
                  <span className="text-neutral-800">
                    {qty} pcs × {formatReceiptAmount(unitPrice)}
                    {itemDiscount > 0 ? ` (−${formatReceiptAmount(itemDiscount)})` : ''}
                  </span>
                  <span className="font-bold text-black shrink-0">
                    {formatReceiptAmount(lineTotal)}
                  </span>
                </div>
              </div>
            );
          })
        ) : (
          <p className="text-center text-neutral-600 py-1">
            No line items recorded
          </p>
        )}
      </div>

      {/* Dashed Divider */}
      <div className={dividerCls} />

      {/* 4. Financial Totals Block */}
      <div className="space-y-0.5 tabular-nums">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-neutral-800">Subtotal</span>
          <span className="text-neutral-900">{formatReceiptAmount(resolvedSubtotal)}</span>
        </div>
        {resolvedDeliveryFee > 0 ? (
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-neutral-800">Delivery</span>
            <span className="text-neutral-900">{formatReceiptAmount(resolvedDeliveryFee)}</span>
          </div>
        ) : null}
        {resolvedDiscount > 0 ? (
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-neutral-800">Discount</span>
            <span className="text-neutral-900">−{formatReceiptAmount(resolvedDiscount)}</span>
          </div>
        ) : null}
        <div className={`flex items-baseline justify-between gap-3 pt-1 font-bold text-black ${totalSizeCls}`}>
          <span>TOTAL (BDT)</span>
          <span>{formatReceiptAmount(resolvedTotal)}</span>
        </div>
      </div>

      {/* Dashed Divider */}
      <div className={dividerCls} />

      {/* 5. Payment Block */}
      <div className="space-y-0.5 tabular-nums">
        {isFullyPaid ? (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-neutral-800">
                {advancePaymentMethod || paymentMethod || 'Paid'}
              </span>
              <span className="text-neutral-900">{formatReceiptAmount(resolvedTotal)}</span>
            </div>
            <div className="flex items-baseline justify-between gap-3 font-bold text-black">
              <span>Paid</span>
              <span>{formatReceiptAmount(resolvedTotal)}</span>
            </div>
          </>
        ) : isPartialAdvance ? (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-neutral-800">
                Advance{advancePaymentMethod ? ` (${advancePaymentMethod})` : ''}
              </span>
              <span className="text-neutral-900">{formatReceiptAmount(resolvedAdvancePayment)}</span>
            </div>
            <div className="flex items-baseline justify-between gap-3 font-bold text-black">
              <span>COD Payable</span>
              <span>{formatReceiptAmount(resolvedCod)}</span>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-neutral-800">Cash on Delivery</span>
              <span className="text-neutral-900">{formatReceiptAmount(resolvedCod)}</span>
            </div>
            <div className="flex items-baseline justify-between gap-3 font-bold text-black">
              <span>COD Payable</span>
              <span>{formatReceiptAmount(resolvedCod)}</span>
            </div>
          </>
        )}
      </div>

      {/* 6. Optional Courier Delivery Note */}
      {resolvedCourierNote ? (
        <>
          <div className={dividerCls} />
          <div className="text-neutral-900 leading-snug break-words">
            <span className="font-bold">Courier Delivery Note:</span>{' '}
            <span className="whitespace-pre-line">{resolvedCourierNote}</span>
          </div>
        </>
      ) : null}

      {/* 7. Dashed Divider & Centered Footer */}
      <div className={dividerCls} />
      <div className="text-center space-y-1.5 text-neutral-800">
        {resolvedFooterTerms ? (
          <p className="leading-snug whitespace-pre-line break-words">
            {resolvedFooterTerms}
          </p>
        ) : null}
        <p className="text-neutral-700 tabular-nums">{safeItems.length} line(s)</p>
      </div>
    </div>
  );
}
