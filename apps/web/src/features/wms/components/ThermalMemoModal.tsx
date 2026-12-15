'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer } from 'lucide-react';
import { runIsolatedInvoicePrint } from '@/lib/printUtils';
import { shortenProductTitle } from '@/features/shared/thermal-print/UnifiedThermalSticker';
import { WmsOrder } from '../types';

interface ThermalMemoModalProps {
  order: WmsOrder;
  onClose: () => void;
}

function ThermalSlipContent({ order }: { order: WmsOrder }) {
  return (
    <div
      id="thermal-printable-area"
      className="w-full max-w-[384px] mx-auto bg-white text-black p-4 rounded-lg shadow-xl font-sans text-xs border border-slate-300 select-all print:shadow-none print:rounded-none print:border-2 print:border-black print:w-[4in] print:max-w-full print:mx-0"
    >
      {/* Header: Reseller Store Branding */}
      <div className="text-center border-b-2 border-black pb-2 mb-2">
        <div className="text-xs uppercase font-extrabold tracking-widest text-slate-700">
          Fulfillment by Fulfillio
        </div>
        <h2 className="text-base font-black tracking-tight uppercase mt-0.5">
          {order.reseller}
        </h2>
        <div className="text-[10px] text-slate-600 font-mono">
          Order: {order.id} &bull; Memo Ref: {order.memoCode} &bull; Station: PACK-01
        </div>
      </div>

      {/* Customer Details */}
      <div className="border-b border-black pb-2 mb-2 text-[11px] leading-tight space-y-0.5">
        <div className="font-bold uppercase text-[10px] text-slate-500">Deliver To:</div>
        <div className="font-black text-sm">{order.customer}</div>
        <div className="font-mono font-bold text-slate-800">{order.phone}</div>
        <div className="text-slate-700 font-medium">
          {order.address}, {order.city}
        </div>
      </div>

      {/* Line Items */}
      <div className="border-b border-black pb-2 mb-2">
        <div className="flex justify-between text-[10px] font-black uppercase border-b border-slate-300 pb-1 mb-1">
          <span>Item / SKU</span>
          <span className="text-right">Qty</span>
        </div>
        <div className="flex justify-between items-start text-[11px] mb-1 gap-2">
          <div className="min-w-0 flex-1">
            <div className="font-bold truncate" title={order.itemTitle}>
              {shortenProductTitle(order.itemTitle, 30)}
            </div>
            <div className="text-[10px] text-slate-600 font-mono truncate">
              {order.variant} &bull; {order.sku}
            </div>
          </div>
          <div className="font-black text-xs shrink-0">{order.qty}x</div>
        </div>
      </div>

      {/* COD Amount Summary */}
      <div className="bg-slate-100 p-2 rounded border border-slate-300 flex items-center justify-between mb-2">
        <div>
          <span className="text-[10px] font-bold uppercase block text-slate-600">
            Cash on Delivery (COD)
          </span>
          <span className="text-[9px] text-slate-500">Collect from recipient</span>
        </div>
        <div className="text-right">
          <span className="text-base font-black text-black">
            ৳ {order.amount.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Footer */}
      <div className="text-center text-[9px] text-slate-500 pt-1 border-t border-slate-200">
        Printed via Fulfillio WMS &bull; Return if unsealed or damaged
      </div>
    </div>
  );
}

export function ThermalMemoModal({ order, onClose }: ThermalMemoModalProps) {
  const [isPrinting, setIsPrinting] = useState(false);
  const cancelPrintRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cancelPrintRef.current?.();
    };
  }, []);

  const handlePrint = () => {
    cancelPrintRef.current?.();
    setIsPrinting(true);
    cancelPrintRef.current = runIsolatedInvoicePrint(() => {
      cancelPrintRef.current = null;
      setIsPrinting(false);
    });
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
          {/* Modal Top Bar */}
          <div className="p-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <Printer className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-bold text-xs text-slate-100">4x6 Thermal Packing Slip</h3>
                <p className="text-[10px] text-slate-400">Memo Code: {order.memoCode}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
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

          {/* Printable 4x6 Slip Container (White thermal paper simulation) */}
          <div className="p-4 overflow-y-auto flex-1 bg-slate-950">
            <ThermalSlipContent order={order} />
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
              <ThermalSlipContent order={order} />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
