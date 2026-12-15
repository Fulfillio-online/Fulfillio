'use client';

import React, { useEffect, useState } from 'react';
import { Feather, Printer } from 'lucide-react';
import { Modal } from '@/components/admin/AdminModal';
import {
  MemoPrintFormat,
  getSavedMemoPrintFormat,
  saveMemoPrintFormat,
} from '@/lib/printUtils';
import { MemoFormatSelector } from '@/features/shared/thermal-print/MemoFormatSelector';
import {
  UnifiedThermalSticker,
  ThermalStickerItem,
} from '@/features/shared/thermal-print/UnifiedThermalSticker';
import { WarehousePipelineOrder } from '../../types';

interface MemoPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: WarehousePipelineOrder | null;
  initialFormat?: MemoPrintFormat;
  onPrint: (format: MemoPrintFormat) => void;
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
  initialFormat,
  onPrint,
  onCustomizeNoteDesign,
}: MemoPreviewModalProps) {
  const [selectedFormat, setSelectedFormat] = useState<MemoPrintFormat>(
    () => initialFormat ?? getSavedMemoPrintFormat()
  );

  useEffect(() => {
    if (isOpen) {
      setSelectedFormat(initialFormat ?? getSavedMemoPrintFormat());
    }
  }, [isOpen, initialFormat]);

  if (!order) return null;

  const handleFormatChange = (next: MemoPrintFormat) => {
    setSelectedFormat(next);
    saveMemoPrintFormat(next);
  };

  const stickerItems = resolveStickerItems(order);
  const courierLabel = (order.courier || 'STANDARD').toUpperCase();
  const hasPersonalNote = Boolean(order.personalNote && order.personalNote.trim());
  const orderDate = order.createdAtIso
    ? new Date(order.createdAtIso).toLocaleDateString('en-GB')
    : undefined;
  const isPos80 = selectedFormat === 'POS_80MM';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isPos80
          ? `80mm POS Receipt Preview · ${order.id} (${order.memoCode})`
          : `4x6" Memo Preview · ${order.id} (${order.memoCode})`
      }
      subtitle={
        isPos80
          ? `${order.resellerName} — Ready for 80mm POS Receipt Roll`
          : `${order.resellerName} — Ready for 4x6" Thermal Printer`
      }
      size="lg"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-xl p-3">
          <div className="text-xs text-slate-700 dark:text-slate-200">
            <span className="font-bold text-navy-800 dark:text-white">{order.resellerName}</span> •{' '}
            <span className="tabular-nums text-orange-600 dark:text-orange-400">{order.memoCode}</span> •{' '}
            <span className="tabular-nums text-amber-700 dark:text-amber-300">Bin: {order.bin}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <MemoFormatSelector
              value={selectedFormat}
              onChange={handleFormatChange}
              size="sm"
            />
            {hasPersonalNote && onCustomizeNoteDesign && (
              <button
                type="button"
                onClick={() => onCustomizeNoteDesign(order)}
                className="px-3 py-1.5 rounded-lg bg-orange-500/10 hover:bg-orange-500/20 text-orange-700 dark:text-orange-300 border border-orange-500/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Feather className="w-3.5 h-3.5" />
                <span>Print / Design Note</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onPrint(selectedFormat)}
              className="px-4 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer shadow-md"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isPos80 ? 'Print 80mm POS Receipt' : 'Print 4x6" Memo'}</span>
            </button>
          </div>
        </div>

        <div className="max-h-[65vh] overflow-y-auto py-2">
          <UnifiedThermalSticker
            paperFormat={selectedFormat}
            orderId={order.id}
            memoCode={order.memoCode}
            resellerName={order.resellerName}
            resellerPhone={order.resellerPhone}
            resellerEmail={order.resellerEmail}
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
            orderDate={orderDate}
            courierProvider={courierLabel}
            consignmentId={order.consignmentId || 'PENDING'}
            trackingCode={order.trackingCode || 'PENDING'}
            items={stickerItems}
            courierNote={order.courierNote}
            footerTerms={order.memoNote}
          />
        </div>
      </div>
    </Modal>
  );
}
