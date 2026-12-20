'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  User,
  Phone,
  MapPin,
  Truck,
  ExternalLink,
  Copy,
  PhoneCall,
  Check,
  StickyNote,
  Feather,
  Link2,
} from 'lucide-react';
import { buildCourierTrackingLink } from '@fulfillio/contracts';
import { MerchantOrderItem } from '../../../types';
import { FraudRatioBadge } from '@/components/ui/FraudRatioBadge';

interface OrderCustomerShippingCardProps {
  order: MerchantOrderItem;
  deliveryFee: number;
  onTriggerToast: (msg: string) => void;
}

export function OrderCustomerShippingCard({
  order,
  deliveryFee,
  onTriggerToast,
}: OrderCustomerShippingCardProps) {
  const [copiedTracking, setCopiedTracking] = useState(false);
  const [copiedTrackingLink, setCopiedTrackingLink] = useState(false);

  const trackingCode = order.trackingId?.trim() || '';
  const trackingLink =
    order.trackingLink || buildCourierTrackingLink(order.courier, trackingCode);

  const handleCopyTracking = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!trackingCode || typeof navigator === 'undefined') return;
    navigator.clipboard.writeText(trackingCode);
    setCopiedTracking(true);
    onTriggerToast(`Tracking Code ${trackingCode} copied!`);
    setTimeout(() => setCopiedTracking(false), 2000);
  };

  const handleCopyTrackingLink = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!trackingLink || typeof navigator === 'undefined') return;
    navigator.clipboard.writeText(trackingLink);
    setCopiedTrackingLink(true);
    onTriggerToast('Courier tracking link copied!');
    setTimeout(() => setCopiedTrackingLink(false), 2000);
  };

  const customerInitials =
    order.customerInitials ||
    (order.customer ? order.customer.substring(0, 2).toUpperCase() : 'CU');

  return (
    <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 shadow-md space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between pb-3.5 border-b border-slate-200/80 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-teal-500/10 border border-teal-500/20 flex items-center justify-center text-teal-400">
            <User className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-navy-900 dark:text-white">Customer &amp; Shipping</h3>
            <p className="text-xs text-slate-400">Recipient details and assigned delivery courier</p>
          </div>
        </div>

        <a
          href={`tel:${order.phone}`}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-400 border border-emerald-500/30 text-xs font-semibold transition-colors shrink-0 cursor-pointer"
        >
          <PhoneCall className="h-3.5 w-3.5" />
          <span>Call Customer</span>
        </a>
      </div>

      {/* Recipient Profile Row */}
      <div className="flex items-start gap-3.5">
        <div className="h-11 w-11 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-400 flex items-center justify-center font-bold text-sm shrink-0 shadow-inner">
          {customerInitials}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <h4 className="text-sm font-bold text-navy-900 dark:text-white truncate">{order.customer}</h4>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Phone className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            <a
              href={`tel:${order.phone}`}
              className="font-mono text-slate-700 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
            >
              {order.phone}
            </a>
          </div>

          <div className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 pt-1">
            <MapPin className="h-3.5 w-3.5 text-indigo-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed text-slate-700 dark:text-slate-300">{order.address}</span>
          </div>
        </div>
      </div>

      {/* Optional Split Order Notes (only rendered when customer provided them) */}
      {(order.personalNote?.trim() || order.courierNote?.trim() || order.notes?.trim()) && (
        <div className="space-y-2.5">
          {order.personalNote?.trim() && (
            <div className="rounded-xl bg-orange-50/80 dark:bg-orange-950/25 border border-orange-200/90 dark:border-orange-500/30 p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-orange-700 dark:text-orange-400">
                  <Feather className="h-3.5 w-3.5 shrink-0" />
                  <span>Personal Note (Inside Parcel)</span>
                </div>
                <span className="text-[10px] font-semibold text-orange-600/80 dark:text-orange-300/80">
                  Separate Card
                </span>
              </div>
              <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                {order.personalNote}
              </p>
            </div>
          )}

          {order.courierNote?.trim() && (
            <div className="rounded-xl bg-sky-50/80 dark:bg-sky-950/25 border border-sky-200/90 dark:border-sky-500/30 p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                  <Truck className="h-3.5 w-3.5 shrink-0" />
                  <span>Courier / Delivery Note</span>
                </div>
                <span className="text-[10px] font-semibold text-sky-600/80 dark:text-sky-300/80">
                  Invoice &amp; Rider
                </span>
              </div>
              <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                {order.courierNote}
              </p>
            </div>
          )}

          {!order.personalNote?.trim() && !order.courierNote?.trim() && order.notes?.trim() && (
            <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200/90 dark:border-amber-500/30 p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                <StickyNote className="h-3.5 w-3.5 shrink-0" />
                <span>Order Note (Legacy)</span>
              </div>
              <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                {order.notes}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Fraud Ratio / Customer Risk Assessment */}
      <div className="pt-1">
        <FraudRatioBadge
          successRatio={order.phone.endsWith('000') ? 35 : 94}
          compact={false}
        />
      </div>

      {/* Courier Logistics Box */}
      <div className="rounded-xl bg-slate-50 dark:bg-navy-950/70 border border-slate-200/80 dark:border-white/10 p-4 space-y-3">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-emerald-400" />
            <span className="text-xs font-bold text-navy-900 dark:text-slate-200">
              {order.courier || 'Steadfast Courier'}
            </span>
          </div>

          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
            {order.courierStatus || 'Assigned'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/80 dark:border-white/10/80 text-xs">
          <div>
            <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-semibold">
              Tracking ID
            </span>
            <div className="flex items-center gap-1.5 mt-0.5">
              {trackingCode ? (
                <>
                  <span className="font-mono text-navy-900 dark:text-slate-200 font-bold text-xs truncate">
                    {trackingCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyTracking}
                    className="p-1 rounded text-slate-400 hover:text-navy-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-navy-800 transition-colors cursor-pointer"
                    title="Copy Tracking ID"
                  >
                    {copiedTracking ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </button>
                </>
              ) : (
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Pending booking
                </span>
              )}
            </div>
          </div>

          <div className="text-right">
            <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-semibold">
              Delivery Fee
            </span>
            <span className="font-bold text-navy-900 dark:text-slate-200 text-xs mt-0.5 block">
              ৳{Number(deliveryFee).toLocaleString()}
            </span>
          </div>
        </div>

        {trackingCode && (
          <div className="pt-2 border-t border-slate-200/80 dark:border-white/10 space-y-2">
            <Link
              href={`/tracking?trackingCode=${encodeURIComponent(trackingCode)}`}
              className="w-full py-2 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-navy-900 dark:text-slate-200 hover:text-navy-950 dark:hover:text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-sm"
            >
              <span>Track Live Shipment</span>
              <ExternalLink className="h-3 w-3 text-emerald-500 dark:text-emerald-400" />
            </Link>

            {trackingLink && (
              <div className="flex items-center gap-2">
                <a
                  href={trackingLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-2 px-3 bg-orange-600 hover:bg-orange-500 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                >
                  <span>Track on {order.courier || 'Courier'}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <button
                  type="button"
                  onClick={handleCopyTrackingLink}
                  className="py-2 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Copy Courier Tracking Link"
                >
                  {copiedTrackingLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="h-3.5 w-3.5" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
