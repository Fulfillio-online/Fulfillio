'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer } from 'lucide-react';
import {
  MemoPrintFormat,
  getSavedMemoPrintFormat,
  saveMemoPrintFormat,
  runIsolatedInvoicePrint,
} from '@/lib/printUtils';
import { UnifiedThermalSticker } from '@/features/shared/thermal-print/UnifiedThermalSticker';
import { MemoFormatSelector } from '@/features/shared/thermal-print/MemoFormatSelector';
import { WmsOrder } from '../types';

interface ThermalMemoModalProps {
  order: WmsOrder;
  onClose: () => void;
}

function WmsThermalSticker({
  order,
  memoFormat,
}: {
  order: WmsOrder;
  memoFormat: MemoPrintFormat;
}) {
  const qty = Math.max(1, Number(order.qty) || 1);
  const unitPrice = Math.round((Number(order.amount) || 0) / qty);

  return (
    <UnifiedThermalSticker
      orderId={order.id}
      memoCode={order.memoCode || 'MEMO-DEFAULT'}
      resellerName={order.reseller}
      resellerPhone=""
      resellerAddress=""
      customerName={order.customer}
      customerPhone={order.phone}
      customerAddress={order.address}
      city={order.city}
      codAmount={order.amount}
      packagingType={order.packagingType || 'POLY_LARGE'}
      trackingCode={order.trackingNumber}
      courierProvider={order.courier}
      footerTerms={order.memoNote}
      paperFormat={memoFormat}
      items={[
        {
          sku: order.sku,
          title: order.itemTitle,
          color: order.variant,
          qty,
          price: unitPrice,
        },
      ]}
    />
  );
}

export function ThermalMemoModal({ order, onClose }: ThermalMemoModalProps) {
  const [isPrinting, setIsPrinting] = useState(false);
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

  const handlePrint = () => {
    cancelPrintRef.current?.();
    setIsPrinting(true);
    cancelPrintRef.current = runIsolatedInvoicePrint(
      () => {
        cancelPrintRef.current = null;
        setIsPrinting(false);
      },
      { memoFormat },
    );
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
        <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
          {/* Modal Top Bar */}
          <div className="p-3.5 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <Printer className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-bold text-xs text-slate-100">
                  {memoFormat === 'POS_80MM' ? '80mm POS Receipt' : '4×6" Thermal Packing Slip'}
                </h3>
                <p className="text-[10px] text-slate-400">Memo Code: {order.memoCode}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <MemoFormatSelector
                value={memoFormat}
                onChange={handleFormatChange}
                darkSurface
                size="sm"
              />
              <button
                type="button"
                onClick={handlePrint}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print Now</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Printable Thermal Slip Container */}
          <div className="p-4 overflow-y-auto flex-1 bg-neutral-100">
            <WmsThermalSticker order={order} memoFormat={memoFormat} />
          </div>

          {/* Modal Bottom Close */}
          <div className="p-3 bg-slate-950 border-t border-slate-800 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>

      {isPrinting &&
        typeof document !== 'undefined' &&
        createPortal(
          <div id="fulfillio-print-invoice-root" className="hidden print:block bg-white text-black">
            <div className="fulfillio-thermal-page-break">
              <WmsThermalSticker order={order} memoFormat={memoFormat} />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
