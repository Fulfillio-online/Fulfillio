'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import type { MemoPrintFormat } from '@/lib/printUtils';
import { UnifiedThermalSticker } from '@/features/shared/thermal-print/UnifiedThermalSticker';
import {
  CustomerNoteCard,
  CustomerNotePrintOptions,
} from '@/features/shared/thermal-print/CustomerNoteCard';
import { getActiveCustomerNoteDesign } from '@/features/shared/thermal-print/customerNoteDesigns';
import { WarehousePipelineOrder, getOrderPickProgress } from '../../types';

export type IsolatedPrintMode =
  | 'MEMOS'
  | 'PICK_SHEET'
  | 'MANIFEST'
  | 'CUSTOMER_NOTE'
  | 'ORDER_SKU_LABEL'
  | null;

// Standard Code 39 character patterns ('n' = narrow 1u, 'w' = wide 3u; alternating bar/space starting with bar)
const CODE39_MAP: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  $: 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
  '*': 'nwnnwnwnn',
};

function Code39BarcodeSvg({ value, height = 38 }: { value: string; height?: number }) {
  const sanitized = String(value || '')
    .toUpperCase()
    .replace(/[^0-9A-Z\-. $/+%]/g, '')
    .slice(0, 28);
  const encoded = `*${sanitized || 'ORDER'}*`;

  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 0;
  for (let c = 0; c < encoded.length; c += 1) {
    const pattern = CODE39_MAP[encoded[c]] || CODE39_MAP['-'];
    for (let i = 0; i < pattern.length; i += 1) {
      const unitWidth = pattern[i] === 'w' ? 3 : 1;
      if (i % 2 === 0) {
        bars.push({ x: cursor, w: unitWidth });
      }
      cursor += unitWidth;
    }
    // Inter-character narrow space
    cursor += 1;
  }

  return (
    <svg
      viewBox={`0 0 ${Math.max(1, cursor)} ${height}`}
      preserveAspectRatio="none"
      className="w-full h-10 block"
      aria-label={`Barcode for ${sanitized}`}
      shapeRendering="crispEdges"
    >
      {bars.map((b, idx) => (
        <rect key={idx} x={b.x} y={0} width={b.w} height={height} fill="#000000" />
      ))}
    </svg>
  );
}

interface IsolatedPrintPortalProps {
  printMode: IsolatedPrintMode;
  orders: WarehousePipelineOrder[];
  customerNoteOptions?: CustomerNotePrintOptions | null;
  memoFormat?: MemoPrintFormat;
}

export function IsolatedPrintPortal({
  printMode,
  orders,
  customerNoteOptions,
  memoFormat = 'THERMAL_4X6',
}: IsolatedPrintPortalProps) {
  if (!printMode || orders.length === 0 || typeof document === 'undefined') {
    return null;
  }

  const activeNoteDesign = getActiveCustomerNoteDesign();

  return createPortal(
    <div id="fulfillio-print-invoice-root" className="hidden print:block bg-white text-black">
      {printMode === 'MEMOS' &&
        orders.map((ord) => {
          const courierLabel = (ord.courier || 'STANDARD').toUpperCase();
          const stickerItems =
            ord.items && ord.items.length > 0
              ? ord.items.map((item) => ({
                  sku: item.sku || ord.sku || 'SKU',
                  title: (item.title || 'Ordered Product')
                    .replace(/\s*\(\+\d+\s*more\)/gi, '')
                    .replace(/\s*\+\s*\d+\s*more/gi, '')
                    .trim(),
                  color: item.color,
                  size: item.size,
                  qty: item.qty || 1,
                  price: Number(item.unitPrice) || 0,
                }))
              : [
                  {
                    sku: ord.sku,
                    title: ord.productTitle,
                    color: ord.color,
                    size: ord.size,
                    qty: ord.qty || 1,
                    price:
                      ord.subtotal && ord.subtotal > 0
                        ? Math.round(ord.subtotal / (ord.qty || 1))
                        : Math.round((ord.totalAmount ?? ord.codAmount) / (ord.qty || 1)),
                  },
                ];
          return (
            <div key={ord.id} className="fulfillio-thermal-page-break">
              <UnifiedThermalSticker
                paperFormat={memoFormat}
                orderId={ord.id}
                memoCode={ord.memoCode}
                resellerName={ord.resellerName}
                resellerPhone={ord.resellerPhone}
                resellerEmail={ord.resellerEmail}
                resellerAddress={ord.resellerAddress}
                logoUrl={ord.resellerLogo}
                customerName={ord.customerName}
                customerPhone={ord.customerPhone}
                customerAddress={ord.customerAddress}
                city={ord.city}
                codAmount={ord.codAmount}
                subtotal={ord.subtotal}
                deliveryFee={ord.deliveryFee}
                discount={ord.discount}
                totalAmount={ord.totalAmount}
                advancePayment={ord.advancePayment}
                advancePaymentMethod={ord.advancePaymentMethod}
                paymentStatus={ord.paymentStatus}
                orderDate={
                  ord.createdAtIso
                    ? new Date(ord.createdAtIso).toLocaleDateString('en-GB')
                    : undefined
                }
                courierProvider={courierLabel}
                consignmentId={ord.consignmentId || 'PENDING'}
                trackingCode={ord.trackingCode || 'PENDING'}
                items={stickerItems}
                courierNote={ord.courierNote}
                footerTerms={ord.memoNote}
              />
            </div>
          );
        })}

      {printMode === 'PICK_SHEET' && (
        <div className="bg-white text-black p-6 font-sans text-xs max-w-2xl mx-auto">
          <h2 className="text-lg font-extrabold uppercase border-b-2 border-black pb-2 mb-3">
            Fulfillio Warehouse — Bin-Guided Pick List Sheet ({orders.length} Orders)
          </h2>
          <table className="w-full border-collapse border border-black text-left">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-300 border-b border-black">
                <th className="p-2 border-r border-black">Bin Location</th>
                <th className="p-2 border-r border-black">Order ID</th>
                <th className="p-2 border-r border-black">2-Part SKU</th>
                <th className="p-2 border-r border-black">Product &amp; Variant</th>
                <th className="p-2 text-center">Qty</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((ord) => (
                <tr key={ord.id} className="border-b border-black">
                  <td className="p-2 border-r border-black tabular-nums font-extrabold">{ord.bin}</td>
                  <td className="p-2 border-r border-black tabular-nums font-bold">{ord.id}</td>
                  <td className="p-2 border-r border-black tabular-nums">{ord.sku}</td>
                  <td className="p-2 border-r border-black">
                    {ord.productTitle} ({ord.color} / {ord.size})
                  </td>
                  <td className="p-2 text-center font-bold">{ord.qty}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {printMode === 'CUSTOMER_NOTE' &&
        orders.map((ord) => {
          const isSingleCustom = orders.length === 1 && Boolean(customerNoteOptions);
          const resolvedNoteText = isSingleCustom
            ? customerNoteOptions!.noteText.trim()
            : (ord.personalNote || '').trim();
          if (!resolvedNoteText) return null;
          const orderDate = ord.createdAtIso
            ? new Date(ord.createdAtIso).toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })
            : undefined;

          const resolvedDesign = customerNoteOptions?.design || activeNoteDesign;

          return (
            <div key={ord.id} className="fulfillio-thermal-page-break">
              <CustomerNoteCard
                orderId={ord.id}
                noteText={resolvedNoteText}
                recipientName={
                  isSingleCustom ? customerNoteOptions!.recipientName : ord.customerName
                }
                showRecipient={
                  isSingleCustom
                    ? customerNoteOptions!.showRecipient
                    : resolvedDesign.showRecipient && Boolean(ord.customerName)
                }
                senderName={
                  isSingleCustom
                    ? customerNoteOptions!.senderName
                    : ord.resellerName || ord.merchantName
                }
                showSender={
                  isSingleCustom ? customerNoteOptions!.showSender : resolvedDesign.showSender
                }
                storeName={ord.resellerName || ord.merchantName}
                logoUrl={ord.resellerLogo}
                showOrderRef={
                  isSingleCustom ? customerNoteOptions!.showOrderRef : resolvedDesign.showOrderRef
                }
                orderDate={orderDate}
                theme={customerNoteOptions?.theme || resolvedDesign.baseTheme || 'botanical'}
                font={customerNoteOptions?.font || resolvedDesign.font || 'signature'}
                design={resolvedDesign}
              />
            </div>
          );
        })}

      {printMode === 'ORDER_SKU_LABEL' &&
        orders.map((ord) => {
          const cleanOrderId = ord.id.replace(/^#/, '').trim();
          const progress = getOrderPickProgress(ord);
          const labelItems =
            ord.items && ord.items.length > 0
              ? ord.items.map((item) => ({
                  sku: item.sku || ord.sku || 'SKU',
                  title: (item.title || 'Ordered Product')
                    .replace(/\s*\(\+\d+\s*more\)/gi, '')
                    .replace(/\s*\+\s*\d+\s*more/gi, '')
                    .trim(),
                  color: item.color,
                  size: item.size,
                  qty: item.qty || 1,
                  bin: item.bin || ord.bin || 'Unassigned',
                  isPicked: Boolean(item.isPicked),
                }))
              : [
                  {
                    sku: ord.sku || 'SKU',
                    title: (ord.productTitle || 'Ordered Product')
                      .replace(/\s*\(\+\d+\s*more\)/gi, '')
                      .replace(/\s*\+\s*\d+\s*more/gi, '')
                      .trim(),
                    color: ord.color,
                    size: ord.size,
                    qty: ord.qty || 1,
                    bin: ord.bin || 'Unassigned',
                    isPicked: progress.allPicked,
                  },
                ];

          const uniqueBins = Array.from(
            new Set(
              labelItems
                .map((it) => String(it.bin || '').trim())
                .filter((b) => Boolean(b) && b.toLowerCase() !== 'unassigned')
            )
          );

          return (
            <div key={ord.id} className="fulfillio-thermal-page-break">
              <div
                className="bg-white text-black mx-auto border-2 border-black font-sans select-none flex flex-col print:border-black print:w-[4in] print:max-w-full print:mx-0"
                style={{
                  width: '384px',
                  padding: '12px',
                  boxSizing: 'border-box',
                  WebkitPrintColorAdjust: 'exact',
                  printColorAdjust: 'exact',
                }}
              >
                {/* Top Header Strip */}
                <div className="flex items-center justify-between gap-2 border-b-2 border-black pb-1.5 mb-2">
                  <div className="min-w-0">
                    <span className="inline-block bg-black text-white text-[8.5px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-sm">
                      ORDER &amp; SKU PICK LABEL
                    </span>
                    <p className="text-[10px] font-bold text-black truncate mt-1">
                      {ord.merchantCode} · {ord.merchantName}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[10px] font-black uppercase text-black leading-tight">
                      {progress.totalItems} {progress.totalItems === 1 ? 'Item' : 'Items'}
                    </p>
                    <p className="text-[9px] font-mono font-bold text-neutral-700 leading-tight">
                      {progress.totalUnits} {progress.totalUnits === 1 ? 'Unit' : 'Units'}
                    </p>
                  </div>
                </div>

                {/* Prominent Order ID + Scannable Code39 Barcode */}
                <div className="border border-black rounded-md px-2.5 py-2 mb-2 text-center bg-white">
                  <p className="text-[8px] font-bold uppercase tracking-widest text-neutral-600 leading-none">
                    ORDER ID
                  </p>
                  <p className="text-lg font-mono font-black tracking-wide text-black leading-tight mt-0.5">
                    #{cleanOrderId}
                  </p>
                  <div className="mt-1.5 px-1">
                    <Code39BarcodeSvg value={cleanOrderId} height={36} />
                  </div>
                </div>

                {/* Bin Locations Strip */}
                <div className="flex items-center justify-between gap-2 bg-neutral-100 border border-black rounded px-2 py-1 mb-2 text-[10px]">
                  <span className="font-black uppercase tracking-wider text-neutral-700 shrink-0">
                    BIN(S):
                  </span>
                  <span className="font-mono font-black text-black text-right truncate">
                    {uniqueBins.length > 0 ? uniqueBins.join(', ') : ord.bin || 'UNASSIGNED'}
                  </span>
                </div>

                {/* SKU & Items Breakdown Table */}
                <table className="w-full border-collapse border border-black text-left text-[10px]">
                  <thead>
                    <tr className="bg-black text-white text-[8.5px] uppercase tracking-wider">
                      <th className="py-1 px-1.5 border-r border-neutral-600">SKU &amp; Product</th>
                      <th className="py-1 px-1.5 border-r border-neutral-600 w-16">Bin</th>
                      <th className="py-1 px-1.5 text-center w-10">Qty</th>
                      <th className="py-1 px-1 text-center w-7">✓</th>
                    </tr>
                  </thead>
                  <tbody>
                    {labelItems.map((item, idx) => {
                      const variantParts = [item.color, item.size]
                        .filter((v) => v && v !== 'Standard' && v !== 'STD' && v !== 'FREE')
                        .join(' / ');
                      return (
                        <tr
                          key={`${item.sku}-${idx}`}
                          className="border-t border-black align-top"
                        >
                          <td className="py-1.5 px-1.5 border-r border-black">
                            <p className="font-mono font-black text-[11px] text-black leading-tight break-all">
                              {item.sku}
                            </p>
                            <p className="text-[9.5px] font-semibold text-neutral-800 leading-tight mt-0.5">
                              {item.title}
                            </p>
                            {variantParts ? (
                              <p className="text-[8.5px] font-mono text-neutral-600 leading-tight mt-0.5">
                                {variantParts}
                              </p>
                            ) : null}
                          </td>
                          <td className="py-1.5 px-1.5 border-r border-black font-mono font-bold text-[9.5px] text-black">
                            {item.bin}
                          </td>
                          <td className="py-1.5 px-1.5 border-r border-black text-center font-mono font-black text-[11px] text-black">
                            ×{item.qty}
                          </td>
                          <td className="py-1.5 px-1 text-center align-middle">
                            <span
                              className={`inline-block w-3.5 h-3.5 border border-black rounded-[2px] text-[9px] font-black leading-[12px] ${
                                item.isPicked ? 'bg-black text-white' : 'bg-white text-black'
                              }`}
                            >
                              {item.isPicked ? '✓' : ''}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* Minimal Footer */}
                <div className="mt-2 pt-1.5 border-t border-dashed border-neutral-500 flex items-center justify-between text-[8px] font-mono font-bold text-neutral-700">
                  <span>FULFILLIO WMS PICK TAG</span>
                  <span>
                    {new Date().toLocaleDateString('en-GB', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>
              </div>
            </div>
          );
        })}

      {printMode === 'MANIFEST' && (
        <div className="bg-white text-black p-6 font-sans text-xs max-w-2xl mx-auto space-y-4">
          <div className="border-b-2 border-black pb-2 flex justify-between items-end">
            <div>
              <h2 className="text-lg font-extrabold uppercase">Courier Handover Manifest Sheet</h2>
              <p className="text-xs">
                Total Parcels: {orders.length} • Date: {new Date().toLocaleDateString('en-GB')}
              </p>
            </div>
            <span className="tabular-nums font-bold">FULFILLIO 3PL</span>
          </div>
          <table className="w-full border-collapse border border-black text-left">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-300 border-b border-black">
                <th className="p-2 border-r border-black">Order ID</th>
                <th className="p-2 border-r border-black">Courier &amp; Tracking</th>
                <th className="p-2 border-r border-black">Customer</th>
                <th className="p-2 text-right">COD Amount</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((ord) => (
                <tr key={ord.id} className="border-b border-black">
                  <td className="p-2 border-r border-black tabular-nums font-bold">{ord.id}</td>
                  <td className="p-2 border-r border-black tabular-nums">
                    {ord.courier} — {ord.trackingCode || 'BOOKED'}
                  </td>
                  <td className="p-2 border-r border-black">
                    {ord.customerName} ({ord.customerPhone})
                  </td>
                  <td className="p-2 text-right tabular-nums font-bold">
                    ৳ {ord.codAmount.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="pt-8 flex justify-between text-xs font-bold">
            <span className="border-t border-black pt-1 px-4">Warehouse Supervisor Signature</span>
            <span className="border-t border-black pt-1 px-4">Courier Pickup Rider Signature</span>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
