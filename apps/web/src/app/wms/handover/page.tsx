'use client';

import React, { useState } from 'react';
import {
  Truck,
  CheckCircle2,
  FileText,
  Printer,
  X,
} from 'lucide-react';
import { useWms, BarcodeScannerBar } from '@/features/wms';

export default function WmsHandoverPage() {
  const { orders, handoverToCourier, playAudio, showToast } = useWms();
  const [selectedCourier, setSelectedCourier] = useState<'Steadfast' | 'Pathao' | 'RedX'>('Steadfast');
  const [riderName, setRiderName] = useState('Kamrul Hassan');
  const [riderPhone, setRiderPhone] = useState('01711223344');
  const [showManifestModal, setShowManifestModal] = useState(false);

  const bookedOrders = orders.filter((o) => o.stage === 'BOOKED');
  const currentCourierOrders = bookedOrders.filter((o) => o.courier === selectedCourier);
  const dispatchedOrders = orders.filter((o) => o.stage === 'DISPATCHED');

  const handleScan = (code: string) => {
    const target = bookedOrders.find(
      (o) =>
        o.id.toUpperCase() === code.toUpperCase() ||
        (o.trackingNumber && o.trackingNumber.toUpperCase() === code.toUpperCase()),
    );

    if (target) {
      showToast(`Parcel ${target.id} (${target.trackingNumber}) verified for ${target.courier} manifest!`);
      playAudio('success');
    } else {
      playAudio('error');
      showToast(`Scanned code "${code}" not found in current booked queue!`);
    }
  };

  const handleConfirmHandover = () => {
    if (currentCourierOrders.length === 0) {
      showToast(`No booked parcels waiting for ${selectedCourier}!`);
      return;
    }
    handoverToCourier(selectedCourier, riderName);
    setShowManifestModal(false);
  };

  const totalCodForCourier = currentCourierOrders.reduce((sum, o) => sum + o.amount, 0);

  return (
    <div className="space-y-5">
      {/* Step Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] font-bold border border-emerald-500/30">
              STEP 4 OF 4 · HANDOVER
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono font-semibold">
              {bookedOrders.length} waiting for rider
            </span>
          </div>
          <h1 className="text-lg sm:text-xl font-black text-navy-900 dark:text-white tracking-tight mt-1 flex items-center gap-2">
            <Truck className="h-5 w-5 text-orange-600 dark:text-orange-400 shrink-0" />
            <span>Courier Handover &amp; Manifest</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Hand over sealed parcels to courier rider, print manifest sheet, and confirm dispatch.
          </p>
        </div>

        {currentCourierOrders.length > 0 && (
          <button
            type="button"
            onClick={() => setShowManifestModal(true)}
            className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95 cursor-pointer"
          >
            <FileText className="h-4 w-4" />
            <span>Generate {selectedCourier} Manifest</span>
          </button>
        )}
      </div>

      {/* Barcode Scanner Bar */}
      <BarcodeScannerBar
        placeholder="Scan tracking ID or Order ID to verify parcel..."
        onScan={handleScan}
      />

      {/* Courier Selector Tabs (Compact 3-col on mobile) */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {(['Steadfast', 'Pathao', 'RedX'] as const).map((courier) => {
          const count = bookedOrders.filter((o) => o.courier === courier).length;
          const isSelected = selectedCourier === courier;

          return (
            <button
              key={courier}
              type="button"
              onClick={() => setSelectedCourier(courier)}
              className={`p-3 sm:p-4 rounded-2xl border text-left cursor-pointer transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 ${
                isSelected
                  ? 'bg-orange-500/10 border-orange-500 shadow-xs ring-1 ring-orange-500/20'
                  : 'bg-white dark:bg-navy-900 border-slate-200 dark:border-white/10 hover:border-orange-500/40'
              }`}
            >
              <div className="min-w-0">
                <span className="font-extrabold text-xs sm:text-sm text-navy-900 dark:text-white block truncate">
                  {courier}
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 hidden sm:block">
                  {count} parcel{count === 1 ? '' : 's'} waiting
                </span>
              </div>
              <span
                className={`font-mono text-xs font-black px-2 py-0.5 rounded-lg self-start sm:self-center ${
                  count > 0
                    ? 'bg-orange-600 text-white'
                    : 'bg-slate-100 dark:bg-navy-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Current Courier Order Queue */}
      {currentCourierOrders.length === 0 ? (
        <div className="p-8 sm:p-12 text-center rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 space-y-3 shadow-xs">
          <div className="h-14 w-14 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 flex items-center justify-center mx-auto">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h2 className="font-extrabold text-base text-navy-900 dark:text-white">
            No Booked Parcels Waiting for {selectedCourier}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            All booked parcels for {selectedCourier} have been handed over, or are still in earlier stages.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {selectedCourier} Ready ({currentCourierOrders.length})
            </h3>
            <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-black">
              Total COD: ৳ {totalCodForCourier.toLocaleString()}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {currentCourierOrders.map((order) => (
              <div
                key={order.id}
                className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 space-y-3 hover:border-orange-500/40 transition-all shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-white/5 pb-2">
                  <span className="font-mono text-xs font-black text-navy-900 dark:text-white bg-slate-100 dark:bg-navy-950 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-white/10">
                    {order.id}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 px-2.5 py-0.5 rounded-lg border border-emerald-500/30 truncate max-w-[160px]">
                    {order.trackingNumber}
                  </span>
                </div>

                <div>
                  <h4 className="font-bold text-sm text-navy-900 dark:text-white">{order.itemTitle}</h4>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    To: <span className="text-navy-900 dark:text-slate-200 font-semibold">{order.customer}</span> · {order.address}, {order.city}
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between text-xs border-t border-slate-100 dark:border-white/5">
                  <span className="text-slate-500 dark:text-slate-400">
                    COD: <span className="font-mono text-emerald-600 dark:text-emerald-400 font-black">৳ {order.amount.toLocaleString()}</span>
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    Booked: {order.bookedAt || 'Recently'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Dispatched History */}
      {dispatchedOrders.length > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold text-navy-900 dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              <span>Handed Over Today ({dispatchedOrders.length})</span>
            </h3>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Live Session</span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
            {dispatchedOrders.map((order) => (
              <div key={order.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono font-bold text-navy-900 dark:text-white shrink-0">{order.id}</span>
                  <span className="text-slate-400">•</span>
                  <span className="text-slate-700 dark:text-slate-300 truncate">{order.customer}</span>
                  <span className="text-slate-500 font-mono text-[11px] shrink-0">({order.courier})</span>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="font-mono text-orange-600 dark:text-orange-400 font-semibold text-[11px]">
                    {order.trackingNumber || 'Manifested'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-mono font-bold text-[10px] border border-emerald-500/30">
                    DISPATCHED
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Manifest Sheet Printable Modal */}
      {showManifestModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full sm:max-w-xl bg-white dark:bg-navy-900 border-t sm:border border-slate-200 dark:border-white/10 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div className="p-4 bg-slate-50 dark:bg-navy-950 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-orange-500/10 border border-orange-500/25 flex items-center justify-center text-orange-600 dark:text-orange-400">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-navy-900 dark:text-white">Courier Handover Manifest</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Partner: {selectedCourier} Express</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowManifestModal(false)}
                className="p-1.5 rounded-xl hover:bg-slate-200 dark:hover:bg-navy-800 text-slate-500 dark:text-slate-400 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Rider Info Input */}
            <div className="p-4 bg-white dark:bg-navy-900 border-b border-slate-200 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-slate-500 dark:text-slate-400 block mb-1 font-semibold">Rider Name</label>
                <input
                  type="text"
                  value={riderName}
                  onChange={(e) => setRiderName(e.target.value)}
                  className="w-full h-10 px-3 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-xl text-navy-900 dark:text-white font-semibold focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="text-slate-500 dark:text-slate-400 block mb-1 font-semibold">Rider Phone</label>
                <input
                  type="text"
                  value={riderPhone}
                  onChange={(e) => setRiderPhone(e.target.value)}
                  className="w-full h-10 px-3 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-xl text-navy-900 dark:text-white font-semibold focus:outline-none focus:border-orange-500"
                />
              </div>
            </div>

            {/* Printable Manifest Preview */}
            <div className="p-4 overflow-y-auto flex-1 bg-slate-100 dark:bg-navy-950">
              <div className="bg-white text-black p-4 sm:p-5 rounded-xl font-sans text-xs border border-slate-300 space-y-3">
                <div className="border-b-2 border-black pb-2 text-center">
                  <h2 className="text-base font-black uppercase">Fulfillio 3PL Warehouse</h2>
                  <div className="text-xs font-bold text-slate-700 uppercase">
                    Official Courier Handover Manifest Sheet
                  </div>
                  <div className="text-[10px] text-slate-600 font-mono">
                    Courier: {selectedCourier} Express • Hub: Dhaka Central • Date: {new Date().toLocaleDateString()}
                  </div>
                </div>

                <div className="grid grid-cols-2 text-[11px] py-1 border-b border-slate-300">
                  <div>
                    Rider: <span className="font-bold">{riderName}</span> ({riderPhone})
                  </div>
                  <div className="text-right">
                    Total Parcels: <span className="font-black text-sm">{currentCourierOrders.length} pcs</span>
                  </div>
                </div>

                <table className="w-full text-left text-[10px] border-collapse">
                  <thead>
                    <tr className="border-b border-black text-slate-700 uppercase font-bold">
                      <th className="py-1">#</th>
                      <th className="py-1">Order Ref</th>
                      <th className="py-1">Tracking ID</th>
                      <th className="py-1">Recipient</th>
                      <th className="py-1 text-right">COD</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {currentCourierOrders.map((order, idx) => (
                      <tr key={order.id} className="py-1">
                        <td className="py-1 text-slate-500">{idx + 1}</td>
                        <td className="py-1 font-mono font-bold">{order.id}</td>
                        <td className="py-1 font-mono font-bold">{order.trackingNumber}</td>
                        <td className="py-1 truncate max-w-[100px]">{order.customer}</td>
                        <td className="py-1 text-right font-bold">৳ {order.amount.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-black font-black text-xs">
                      <td colSpan={4} className="py-2 uppercase">Total COD Payable:</td>
                      <td className="py-2 text-right">৳ {totalCodForCourier.toLocaleString()}</td>
                    </tr>
                  </tfoot>
                </table>

                <div className="grid grid-cols-2 gap-4 pt-6 text-[10px]">
                  <div className="border-t border-slate-400 pt-1 text-center">
                    Warehouse Dispatcher Signature
                  </div>
                  <div className="border-t border-slate-400 pt-1 text-center font-bold">
                    Courier Rider Signature &amp; Stamp
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="p-4 bg-slate-50 dark:bg-navy-950 border-t border-slate-200 dark:border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="h-10 px-4 rounded-xl bg-white dark:bg-navy-800 hover:bg-slate-100 dark:hover:bg-navy-700 text-navy-900 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 border border-slate-200 dark:border-white/10 cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                <span>Print Manifest</span>
              </button>

              <button
                type="button"
                onClick={handleConfirmHandover}
                className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-md active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Confirm Handover &amp; Dispatch</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
