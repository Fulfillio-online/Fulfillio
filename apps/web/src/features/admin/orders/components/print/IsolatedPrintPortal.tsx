'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import { UnifiedThermalSticker } from '@/features/shared/thermal-print/UnifiedThermalSticker';
import {
  CustomerNoteCard,
  CustomerNotePrintOptions,
} from '@/features/shared/thermal-print/CustomerNoteCard';
import { getActiveCustomerNoteDesign } from '@/features/shared/thermal-print/customerNoteDesigns';
import { WarehousePipelineOrder } from '../../types';

export type IsolatedPrintMode = 'MEMOS' | 'PICK_SHEET' | 'MANIFEST' | 'CUSTOMER_NOTE' | null;

interface IsolatedPrintPortalProps {
  printMode: IsolatedPrintMode;
  orders: WarehousePipelineOrder[];
  customerNoteOptions?: CustomerNotePrintOptions | null;
}

export function IsolatedPrintPortal({
  printMode,
  orders,
  customerNoteOptions,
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
          const trimmedPersonalNote = (ord.personalNote || '').trim();
          const orderDate = ord.createdAtIso
            ? new Date(ord.createdAtIso).toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })
            : undefined;

          return (
            <React.Fragment key={ord.id}>
              <div className="fulfillio-thermal-page-break">
                <UnifiedThermalSticker
                  orderId={ord.id}
                  memoCode={ord.memoCode}
                  resellerName={ord.resellerName}
                  resellerPhone={ord.resellerPhone}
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
                  courierProvider={courierLabel}
                  consignmentId={`CN-${ord.id.replace(/\D/g, '') || ord.id.slice(-6)}`}
                  trackingCode={
                    ord.trackingCode ||
                    `TRK-${courierLabel.slice(0, 3)}-${ord.id.replace(/\D/g, '') || ord.id.slice(-6)}`
                  }
                  items={stickerItems}
                  courierNote={ord.courierNote}
                />
              </div>

              {/* Automatically print separate 4x6" Personal Note Card on page 2 when customer note exists */}
              {trimmedPersonalNote && (
                <div className="fulfillio-thermal-page-break">
                  <CustomerNoteCard
                    orderId={ord.id}
                    noteText={trimmedPersonalNote}
                    recipientName={ord.customerName}
                    showRecipient={activeNoteDesign.showRecipient && Boolean(ord.customerName)}
                    senderName={ord.resellerName || ord.merchantName}
                    showSender={activeNoteDesign.showSender}
                    storeName={ord.resellerName || ord.merchantName}
                    showOrderRef={activeNoteDesign.showOrderRef}
                    orderDate={orderDate}
                    design={activeNoteDesign}
                  />
                </div>
              )}
            </React.Fragment>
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
