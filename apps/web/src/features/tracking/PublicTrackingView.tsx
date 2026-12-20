'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  Boxes,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  MapPin,
  Package,
  RotateCcw,
  Search,
  Store,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { buildCourierTrackingLink } from '@fulfillio/contracts';
import {
  shippingApi,
  type PublicTrackingResponse,
} from '@/lib/api/shippingApi';

function formatCourierLabel(raw?: string | null): string {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'STEADFAST') return 'Steadfast';
  if (upper === 'PATHAO') return 'Pathao';
  if (upper === 'REDX') return 'RedX';
  return raw ? String(raw).trim() : 'Courier';
}

function formatStatusLabel(raw?: string | null): string {
  if (!raw) return 'Pending';
  return String(raw)
    .trim()
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatTimestamp(raw?: string | null): string {
  if (!raw) return '—';
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return String(raw);
  return dt.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatusPillClasses(status?: string | null): string {
  const upper = String(status || '').trim().toUpperCase();
  if (
    upper.includes('DELIVERED') &&
    !upper.includes('PARTIAL') &&
    !upper.includes('CANCEL')
  ) {
    return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
  }
  if (upper.includes('RETURN') || upper.includes('CANCEL') || upper.includes('FAIL')) {
    return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
  }
  if (
    upper.includes('DISPATCH') ||
    upper.includes('TRANSIT') ||
    upper.includes('SHIPPED') ||
    upper.includes('PARTIAL')
  ) {
    return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
  }
  if (upper.includes('PACK')) {
    return 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30';
  }
  return 'bg-slate-100 dark:bg-navy-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10';
}

interface StepDef {
  key: string;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

function resolveStepperState(status?: string | null): {
  activeIndex: number;
  isReturned: boolean;
  isCancelled: boolean;
  isPartialDelivered: boolean;
} {
  const upper = String(status || '').trim().toUpperCase();
  if (upper === 'CANCELLED') {
    return { activeIndex: 0, isReturned: false, isCancelled: true, isPartialDelivered: false };
  }
  if (upper === 'RETURNED') {
    return { activeIndex: 3, isReturned: true, isCancelled: false, isPartialDelivered: false };
  }
  if (upper === 'DELIVERED') {
    return { activeIndex: 3, isReturned: false, isCancelled: false, isPartialDelivered: false };
  }
  if (upper === 'PARTIAL_DELIVERED') {
    return { activeIndex: 3, isReturned: false, isCancelled: false, isPartialDelivered: true };
  }
  if (upper === 'DISPATCHED') {
    return { activeIndex: 2, isReturned: false, isCancelled: false, isPartialDelivered: false };
  }
  if (upper === 'PACKED') {
    return { activeIndex: 1, isReturned: false, isCancelled: false, isPartialDelivered: false };
  }
  return { activeIndex: 0, isReturned: false, isCancelled: false, isPartialDelivered: false };
}

export function TrackingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-label="Loading shipment tracking details">
      <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="h-3 w-28 rounded bg-slate-200 dark:bg-navy-800" />
            <div className="h-7 w-52 rounded bg-slate-200 dark:bg-navy-800" />
          </div>
          <div className="h-9 w-36 rounded-xl bg-slate-200 dark:bg-navy-800" />
        </div>
        <div className="grid grid-cols-4 gap-3 pt-3">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="space-y-2">
              <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-navy-800" />
              <div className="h-4 w-20 rounded bg-slate-200 dark:bg-navy-800" />
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 space-y-2"
          >
            <div className="h-3 w-24 rounded bg-slate-200 dark:bg-navy-800" />
            <div className="h-5 w-40 rounded bg-slate-200 dark:bg-navy-800" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function PublicTrackingView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const urlCode = (
    searchParams.get('trackingCode') ||
    searchParams.get('code') ||
    ''
  ).trim();

  const [queryInput, setQueryInput] = useState(urlCode);
  const [data, setData] = useState<PublicTrackingResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    setQueryInput(urlCode);
  }, [urlCode]);

  const fetchTracking = useCallback(async (code: string) => {
    const clean = code.trim();
    if (!clean) {
      setData(null);
      setErrorMessage(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await shippingApi.trackShipment(clean);
      setData(res);
    } catch (err: any) {
      setData(null);
      setErrorMessage(
        err?.message || `No shipment found for tracking reference "${clean}".`,
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (urlCode) {
      void fetchTracking(urlCode);
    } else {
      setData(null);
      setErrorMessage(null);
      setLoading(false);
    }
  }, [urlCode, fetchTracking]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = queryInput.trim();
    if (!trimmed) {
      router.push('/tracking');
      return;
    }
    if (trimmed === urlCode) {
      void fetchTracking(trimmed);
      return;
    }
    router.push(`/tracking?trackingCode=${encodeURIComponent(trimmed)}`);
  };

  const handleClear = () => {
    setQueryInput('');
    setData(null);
    setErrorMessage(null);
    router.push('/tracking');
    inputRef.current?.focus();
  };

  const handleCopyCode = async () => {
    const value = data?.trackingCode || urlCode;
    if (!value || typeof navigator === 'undefined') return;
    await navigator.clipboard.writeText(value);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const resolvedTrackingLink = useMemo(() => {
    if (!data) return null;
    return (
      data.trackingLink ||
      buildCourierTrackingLink(data.courier, data.trackingCode) ||
      null
    );
  }, [data]);

  const handleCopyLink = async () => {
    if (!resolvedTrackingLink || typeof navigator === 'undefined') return;
    await navigator.clipboard.writeText(resolvedTrackingLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const courierLabel = formatCourierLabel(data?.courier);
  const stepperState = resolveStepperState(data?.status);

  const steps: StepDef[] = [
    {
      key: 'PENDING',
      label: 'Pending',
      sublabel: 'Order confirmed',
      icon: Clock,
    },
    {
      key: 'PACKED',
      label: 'Packed',
      sublabel: 'Sealed at warehouse',
      icon: Package,
    },
    {
      key: 'DISPATCHED',
      label: 'Dispatched',
      sublabel: 'Handed to courier',
      icon: Truck,
    },
    {
      key: stepperState.isReturned ? 'RETURNED' : 'DELIVERED',
      label: stepperState.isReturned
        ? 'Returned'
        : stepperState.isPartialDelivered
          ? 'Partial Delivered'
          : 'Delivered',
      sublabel: stepperState.isReturned ? 'Returned to origin' : 'Completed',
      icon: stepperState.isReturned ? RotateCcw : CheckCircle2,
    },
  ];

  const timelineItems = Array.isArray(data?.timeline) ? data.timeline : [];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-navy-950 text-navy-900 dark:text-white flex flex-col">
      {/* Top Navigation */}
      <header className="border-b border-slate-200/80 dark:border-white/10 bg-white/95 dark:bg-navy-900/95 backdrop-blur">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-orange-600 text-white shadow-sm">
              <Boxes className="h-5 w-5" />
            </span>
            <span className="text-lg font-extrabold tracking-tight text-navy-900 dark:text-white">
              Fulfill<span className="text-orange-600 dark:text-orange-400">io</span>
            </span>
          </Link>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20">
              Live Shipment Tracking
            </span>
            <Link
              href="/"
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        {/* Search Card */}
        <section className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-6 sm:p-8 shadow-sm space-y-5">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900 dark:text-white">
              Track your shipment
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Enter your Fulfillio tracking code or courier consignment ID to view live parcel milestones.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="e.g. SF-98451230 or consignment ID"
                aria-label="Tracking code or consignment ID"
                className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-navy-950 text-sm font-mono text-navy-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 transition-colors"
              />
              {queryInput && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="Clear tracking code"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-navy-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-navy-800 transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="h-11 px-6 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm shrink-0"
            >
              <Search className="h-4 w-4" />
              <span>{loading ? 'Searching...' : 'Track Shipment'}</span>
            </button>
          </form>
        </section>

        {/* Loading Skeleton */}
        {loading && <TrackingSkeleton />}

        {/* Error / Not Found State */}
        {!loading && errorMessage && (
          <section
            role="alert"
            className="rounded-2xl border border-rose-500/30 bg-white dark:bg-navy-900 p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3.5">
              <div className="h-10 w-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-bold text-navy-900 dark:text-white">
                  Shipment not found
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {errorMessage}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClear}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-navy-800 hover:bg-slate-100 dark:hover:bg-navy-700 text-xs font-semibold text-navy-900 dark:text-white transition-colors cursor-pointer shrink-0"
            >
              Try another code
            </button>
          </section>
        )}

        {/* Empty Prompt State */}
        {!loading && !errorMessage && !data && (
          <section className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-white/80 dark:bg-navy-900/60 p-8 sm:p-10 text-center space-y-3">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-600 dark:text-orange-400">
              <Truck className="h-6 w-6" />
            </div>
            <h2 className="text-base font-bold text-navy-900 dark:text-white">
              Enter a tracking number to begin
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Works with Steadfast, Pathao, and RedX tracking codes or consignment IDs booked through Fulfillio.
            </p>
          </section>
        )}

        {/* Tracking Result */}
        {!loading && !errorMessage && data && (
          <div className="space-y-6">
            {/* Summary + Stepper Card */}
            <section className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-6 sm:p-7 shadow-sm space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200/80 dark:border-white/10">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {data.courier && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-white/10 text-xs font-bold text-navy-900 dark:text-white">
                        <Truck className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
                        <span>{courierLabel}</span>
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border ${getStatusPillClasses(
                        data.courierDeliveryStatus || data.status,
                      )}`}
                    >
                      {formatStatusLabel(data.courierDeliveryStatus || data.status)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Tracking Code:
                    </span>
                    <span className="font-mono text-lg sm:text-xl font-extrabold text-navy-900 dark:text-white">
                      {data.trackingCode || urlCode}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-navy-800 hover:bg-slate-100 dark:hover:bg-navy-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                    >
                      {copiedCode ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {resolvedTrackingLink && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <a
                      href={resolvedTrackingLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs sm:text-sm font-bold transition-colors shadow-sm"
                    >
                      <span>Track on {courierLabel}</span>
                      <ExternalLink className="h-4 w-4" />
                    </a>
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-800 hover:bg-slate-100 dark:hover:bg-navy-700 text-xs font-semibold text-navy-900 dark:text-slate-200 transition-colors cursor-pointer"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                          <span>Link Copied</span>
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

              {/* Cancelled Banner */}
              {stepperState.isCancelled && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 flex items-center gap-3 text-sm text-rose-700 dark:text-rose-300">
                  <XCircle className="h-5 w-5 shrink-0" />
                  <span className="font-semibold">
                    This shipment was cancelled before delivery completion.
                  </span>
                </div>
              )}

              {/* Status Stepper */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {steps.map((step, index) => {
                  const Icon = step.icon;
                  const isCompleted = !stepperState.isCancelled && index <= stepperState.activeIndex;
                  const isCurrent = !stepperState.isCancelled && index === stepperState.activeIndex;
                  const isReturnTerminal = stepperState.isReturned && index === 3;

                  const barColor = !isCompleted
                    ? 'bg-slate-200 dark:bg-navy-800'
                    : isReturnTerminal
                      ? 'bg-rose-500'
                      : index === 3
                        ? 'bg-emerald-500'
                        : 'bg-orange-600';

                  const iconColor = !isCompleted
                    ? 'bg-slate-100 dark:bg-navy-800 text-slate-400 border-slate-200 dark:border-white/10'
                    : isReturnTerminal
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                      : index === 3
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                        : 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30';

                  return (
                    <div
                      key={step.key}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        isCurrent
                          ? 'border-orange-500/40 bg-orange-500/5 dark:bg-orange-500/10'
                          : 'border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-navy-950/60'
                      }`}
                    >
                      <div className={`h-1.5 w-full rounded-full mb-3 ${barColor}`} />
                      <div className="flex items-start gap-2.5">
                        <div
                          className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 ${iconColor}`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-navy-900 dark:text-white truncate">
                            {step.label}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {step.sublabel}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Shipment Metadata Grid */}
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Store className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
                  <span>Merchant Store</span>
                </div>
                <div className="text-sm font-bold text-navy-900 dark:text-white">
                  {data.merchant || '—'}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <MapPin className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
                  <span>Destination City</span>
                </div>
                <div className="text-sm font-bold text-navy-900 dark:text-white">
                  {data.customerCity || '—'}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Clock className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
                  <span>Last Updated</span>
                </div>
                <div className="text-sm font-bold text-navy-900 dark:text-white">
                  {formatTimestamp(data.updatedAt)}
                </div>
              </div>
            </section>

            {/* Sanitized Milestone Timeline */}
            {timelineItems.length > 0 && (
              <section className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/10 pb-3.5">
                  <h2 className="text-sm font-bold text-navy-900 dark:text-white">
                    Shipment Milestones
                  </h2>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {timelineItems.length}{' '}
                    {timelineItems.length === 1 ? 'update' : 'updates'}
                  </span>
                </div>

                <ol className="space-y-4">
                  {timelineItems.map((item, idx) => (
                    <li
                      key={`${item.timestamp || 'step'}-${idx}`}
                      className="flex items-start gap-3.5"
                    >
                      <div className="mt-1 flex flex-col items-center">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            idx === 0
                              ? 'bg-orange-600 ring-4 ring-orange-500/15'
                              : 'bg-slate-300 dark:bg-slate-600'
                          }`}
                        />
                      </div>
                      <div className="flex-1 min-w-0 pb-1 border-b border-slate-100 dark:border-white/5 last:border-b-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-navy-900 dark:text-white">
                            {formatStatusLabel(item.status || 'Update')}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                            {formatTimestamp(item.timestamp)}
                          </span>
                        </div>
                        {item.message && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                            {item.message}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
