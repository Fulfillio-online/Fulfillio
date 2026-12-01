'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Code2,
  Webhook,
  ShieldCheck,
  ArrowRight,
  Check,
  Copy,
  Layers,
  Terminal,
} from 'lucide-react';
import { Reveal } from './Reveal';
import { SectionHeading } from './shared';

type PreviewTab = 'order' | 'webhook' | 'fraud';

const SNIPPETS: Record<PreviewTab, { label: string; endpoint: string; code: string }> = {
  order: {
    label: 'Create Order',
    endpoint: 'POST /api/orders',
    code: `curl -X POST "https://api.fulfillio.online/api/orders" \\
  -H "X-Fulfillio-Api-Key: ful_live_your_key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "externalOrderId": "WEB-2026-1042",
    "customerName": "Tanvir Ahmed",
    "customerPhone": "01711223344",
    "customerAddress": "House 14, Road 7, Dhanmondi, Dhaka",
    "memoCode": "MEMO-DEFAULT",
    "courierProvider": "STEADFAST",
    "codAmount": 1470,
    "items": [{ "sku": "STORE-POLO-BLK-L", "quantity": 2 }]
  }'`,
  },
  webhook: {
    label: 'Webhook Event',
    endpoint: 'POST https://yourshop.com/webhooks/fulfillio',
    code: `// Header: X-Fulfillio-Event: order.delivered
// Header: X-Fulfillio-Signature: <HMAC-SHA256 hex>
{
  "event": "order.delivered",
  "timestamp": 1796131800000,
  "payload": {
    "orderNumber": "ORD-2026-8841",
    "externalOrderId": "WEB-2026-1042",
    "status": "DELIVERED",
    "courierProvider": "STEADFAST",
    "trackingCode": "SF-98451230",
    "codCollected": 1470,
    "netMerchantEarning": 1375
  }
}`,
  },
  fraud: {
    label: 'BD Fraud Shield',
    endpoint: 'GET /api/orders/fraud-check/01711223344',
    code: `{
  "phone": "01711223344",
  "totalParcels": 24,
  "deliveredParcels": 22,
  "cancelledParcels": 2,
  "successRatio": 92,
  "riskLevel": "SAFE",
  "couriers": {
    "steadfast": { "delivered": 12, "cancelled": 1 },
    "pathao": { "delivered": 7, "cancelled": 1 },
    "redx": { "delivered": 3, "cancelled": 0 }
  }
}`,
  },
};

export function DeveloperApiSection() {
  const [tab, setTab] = useState<PreviewTab>('order');
  const [copied, setCopied] = useState(false);
  const current = SNIPPETS[tab];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(current.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <section
      id="developers"
      className="bg-slate-50/70 dark:bg-navy-900/60 border-y border-navy-100/80 dark:border-white/10 py-24 lg:py-32"
    >
      <div className="mx-auto max-w-7xl px-5 lg:px-8 grid items-center gap-12 lg:grid-cols-12">
        {/* Left Copy */}
        <div className="lg:col-span-5 space-y-6">
          <Reveal>
            <SectionHeading
              eyebrow="Developers & API"
              title="Run your entire fulfillment from your own website."
            />
          </Reveal>

          <p className="text-base leading-relaxed text-navy-800/70 dark:text-white/65">
            Connect WooCommerce, Shopify, Laravel, Next.js, or any custom storefront with our clean REST API and
            HMAC-SHA256 signed webhooks. Push orders, sync live warehouse stock, check BD courier fraud ratio, and track
            parcels automatically.
          </p>

          <ul className="space-y-3.5 text-sm">
            {[
              {
                icon: Code2,
                title: 'Single & Bulk Orders (500/req)',
                desc: 'Auto-reserves stock & attaches your custom branded memoCode.',
              },
              {
                icon: Webhook,
                title: 'Real-Time HMAC-SHA256 Webhooks',
                desc: 'Instant callbacks for packed, dispatched, delivered, returned & payouts.',
              },
              {
                icon: ShieldCheck,
                title: 'Built-in BD Courier Fraud Shield',
                desc: 'Check customer delivery success ratio across Steadfast, Pathao & RedX.',
              },
              {
                icon: Layers,
                title: 'Interactive API Playground',
                desc: 'Test endpoints live in your browser with cURL, JS, PHP & Python snippets.',
              },
            ].map(({ icon: Icon, title, desc }) => (
              <li key={title} className="flex items-start gap-3">
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-bold text-navy-800 dark:text-white">{title}</p>
                  <p className="text-xs text-navy-800/60 dark:text-white/55">{desc}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/docs"
              className="group inline-flex h-12 items-center gap-2 rounded-full bg-orange-500 hover:bg-orange-600 px-7 text-sm font-semibold text-white shadow-xl shadow-orange-500/25 active:scale-95 transition-all"
            >
              <span>Explore API &amp; Webhooks Docs</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <Link
              href="/docs#webhooks"
              className="inline-flex h-12 items-center rounded-full border border-navy-800/15 dark:border-white/20 px-6 text-sm font-semibold text-navy-800 dark:text-white hover:bg-navy-100 dark:hover:bg-white/10 transition-colors"
            >
              Webhook Guide
            </Link>
          </div>
        </div>

        {/* Right Code Preview Window */}
        <div className="lg:col-span-7">
          <div className="overflow-hidden rounded-3xl border border-navy-800/15 dark:border-white/15 bg-[#0B172A] shadow-2xl shadow-navy-900/20">
            {/* Window Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#081120] px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-rose-500/80" />
                <span className="h-3 w-3 rounded-full bg-amber-400/80" />
                <span className="h-3 w-3 rounded-full bg-emerald-500/80" />
                <span className="ml-2 hidden sm:inline-flex items-center gap-1.5 text-xs font-mono text-slate-400">
                  <Terminal className="h-3.5 w-3.5 text-orange-400" />
                  {current.endpoint}
                </span>
              </div>

              <div className="flex items-center gap-1">
                {(Object.keys(SNIPPETS) as PreviewTab[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTab(k)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                      tab === k
                        ? 'bg-orange-500 text-white shadow-sm'
                        : 'text-slate-400 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    {SNIPPETS[k].label}
                  </button>
                ))}
              </div>
            </div>

            {/* Code Content */}
            <div className="relative">
              <button
                type="button"
                onClick={handleCopy}
                className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-slate-400" />
                    <span>Copy</span>
                  </>
                )}
              </button>

              <pre className="overflow-x-auto p-6 pt-5 text-[12.5px] leading-relaxed font-mono text-slate-100">
                <code>{current.code}</code>
              </pre>
            </div>

            {/* Footer bar inside terminal */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#081120] px-5 py-3 text-xs text-slate-400">
              <span>Supports cURL · JavaScript · PHP · Python · WooCommerce · Shopify</span>
              <Link
                href="/docs"
                className="font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1"
              >
                <span>Open interactive playground</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
