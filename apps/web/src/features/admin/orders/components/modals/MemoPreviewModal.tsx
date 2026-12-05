'use client';

import React from 'react';
import { Feather, Printer } from 'lucide-react';
import { Modal } from '@/components/admin/AdminModal';
import {
  UnifiedThermalSticker,
  ThermalStickerItem,
} from '@/features/shared/thermal-print/UnifiedThermalSticker';
import { CustomerNoteCard } from '@/features/shared/thermal-print/CustomerNoteCard';
import { useCustomerNoteDesigns } from '@/features/shared/thermal-print/customerNoteDesigns';
import { WarehousePipelineOrder } from '../../types';

interface MemoPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: WarehousePipelineOrder | null;
  onPrint: () => void;
  onCustomizeNoteDesign?: (order: WarehousePipelineOrder) => void;
}

function resolveStickerItems(order: WarehousePipelineOrder): ThermalStickerItem[] {
  if (order.items && order.items.length > 0) {
    return order.items.map((item) => ({
      sku: item.sku || order.sku || 'SKU',
      title: (item.title || 'Ordered Product')
        .replace(/\s*\(\+\d+\s*more\)/gi, '')
        .replace(/\s*\+\s*\d+\s*more/gi, '')
        .trim(),
      color: item.color,
      size: item.size,
      qty: item.qty || 1,
      price: Number(item.unitPrice) || 0,
    }));
  }

  const qty = order.qty || 1;
  const fallbackUnitPrice =
    order.subtotal && order.subtotal > 0
      ? Math.round(order.subtotal / qty)
      : Math.round((order.totalAmount ?? order.codAmount) / qty);

  return [
    {
      sku: order.sku,
      title: order.productTitle,
      color: order.color,
      size: order.size,
      qty,
      price: fallbackUnitPrice,
    },
  ];
}

export function MemoPreviewModal({
  isOpen,
  onClose,
  order,
  onPrint,
  onCustomizeNoteDesign,
}: MemoPreviewModalProps) {
  const { activeDesign } = useCustomerNoteDesigns();
  if (!order) return null;

  const stickerItems = resolveStickerItems(order);
  const courierLabel = (order.courier || 'STANDARD').toUpperCase();
  const hasPersonalNote = Boolean(order.personalNote && order.personalNote.trim());
  const orderDate = order.createdAtIso
    ? new Date(order.createdAtIso).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : undefined;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`4x6" Invoice Preview · ${order.id} (${order.memoCode})`}
      subtitle={
        hasPersonalNote
          ? `${order.resellerName} — 2 Pages (Invoice + Auto Personal Note Card)`
          : `${order.resellerName} — Ready for 4x6" Thermal Printer`
      }
      size="lg"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-xl p-3">
          <div className="text-xs text-slate-700 dark:text-slate-200">
            <span className="font-bold text-navy-800 dark:text-white">{order.resellerName}</span> •{' '}
            <span className="tabular-nums text-orange-600 dark:text-orange-400">{order.memoCode}</span> •{' '}
            <span className="tabular-nums text-amber-700 dark:text-amber-300">Bin: {order.bin}</span>
          </div>
          <div className="flex items-center gap-2">
            {hasPersonalNote && onCustomizeNoteDesign && (
              <button
                type="button"
                onClick={() => onCustomizeNoteDesign(order)}
                className="px-3 py-1.5 rounded-lg bg-orange-500/10 hover:bg-orange-500/20 text-orange-700 dark:text-orange-300 border border-orange-500/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Feather className="w-3.5 h-3.5" />
                <span>Note Design</span>
              </button>
            )}
            <button
              type="button"
              onClick={onPrint}
              className="px-4 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer shadow-md"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{hasPersonalNote ? 'Print Invoice + Note' : 'Print 4x6" Invoice'}</span>
            </button>
          </div>
        </div>

        <div className="max-h-[65vh] overflow-y-auto py-2 space-y-5">
          <UnifiedThermalSticker
            orderId={order.id}
            memoCode={order.memoCode}
            resellerName={order.resellerName}
            resellerPhone={order.resellerPhone}
            resellerAddress={order.resellerAddress}
            logoUrl={order.resellerLogo}
            customerName={order.customerName}
            customerPhone={order.customerPhone}
            customerAddress={order.customerAddress}
            city={order.city}
            codAmount={order.codAmount}
            subtotal={order.subtotal}
            deliveryFee={order.deliveryFee}
            discount={order.discount}
            totalAmount={order.totalAmount}
            advancePayment={order.advancePayment}
            advancePaymentMethod={order.advancePaymentMethod}
            paymentStatus={order.paymentStatus}
            courierProvider={courierLabel}
            consignmentId={`CN-${order.id.replace(/\D/g, '') || order.id.slice(-6)}`}
            trackingCode={
              order.trackingCode ||
              `TRK-${courierLabel.slice(0, 3)}-${order.id.replace(/\D/g, '') || order.id.slice(-6)}`
            }
            items={stickerItems}
            courierNote={order.courierNote}
          />

          {hasPersonalNote && (
            <div className="pt-4 border-t border-dashed border-slate-300 dark:border-white/15 space-y-2.5">
              <div className="flex items-center justify-center gap-2 text-[11px] font-bold text-orange-600 dark:text-orange-400">
                <Feather className="w-3.5 h-3.5" />
                <span>
                  Page 2 · Auto-Printed Personal Note Card ({activeDesign.name})
                </span>
              </div>
              <CustomerNoteCard
                orderId={order.id}
                noteText={order.personalNote!.trim()}
                recipientName={order.customerName}
                showRecipient={activeDesign.showRecipient && Boolean(order.customerName)}
                senderName={order.resellerName || order.merchantName}
                showSender={activeDesign.showSender}
                storeName={order.resellerName || order.merchantName}
                showOrderRef={activeDesign.showOrderRef}
                orderDate={orderDate}
                design={activeDesign}
              />
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
