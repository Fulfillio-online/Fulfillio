'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Boxes,
  Search,
  Key,
  Webhook,
  BookOpen,
  ShieldAlert,
  ArrowLeft,
  Menu,
  X,
  Sun,
  Moon,
  Laptop,
  ExternalLink,
  Copy,
  Check,
  Zap,
  Layers,
  Server,
  ChevronRight,
  Download,
  FlaskConical,
} from 'lucide-react';
import { useTheme } from '@/lib/hooks/useTheme';
import {
  API_CATEGORIES,
  buildPostmanCollection,
  DEFAULT_API_BASE_URL,
  ERROR_CODES,
  ORDER_STATUS_LIFECYCLE,
} from './docsData';
import { ApiEndpointDoc, CodeLang } from './types';
import { EndpointCard } from './EndpointCard';
import { WebhookPlayground } from './WebhookPlayground';
import { ApiPlaygroundModal } from './ApiPlaygroundModal';
import { CodeBlock } from './CodeBlock';

const STATUS_BADGE_TONES: Record<string, string> = {
  emerald: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
  amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  rose: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30',
  indigo: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  orange: 'bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30',
  slate: 'bg-slate-100 dark:bg-navy-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10',
};

export function DocsPortal() {
  const { theme, changeTheme } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeLang, setActiveLang] = useState<CodeLang>('curl');
  const [envMode, setEnvMode] = useState<'prod' | 'preview' | 'local'>('prod');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [copiedBaseUrl, setCopiedBaseUrl] = useState(false);

  // Live Playground state
  const [playgroundEndpoint, setPlaygroundEndpoint] = useState<ApiEndpointDoc | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [merchantCode, setMerchantCode] = useState('MC-101');

  const baseUrl =
    envMode === 'prod'
      ? DEFAULT_API_BASE_URL
      : envMode === 'preview'
      ? 'https://preview-fulfillio-api-xkjbnh-mjlkhz.preview.fulfillio.online/api'
      : 'http://localhost:4000/api';

  const handleDownloadPostman = () => {
    const collection = buildPostmanCollection(baseUrl);
    const blob = new Blob([JSON.stringify(collection, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fulfillio-api-v1.postman_collection.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const cycleTheme = () =>
    changeTheme(theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system');
  const ThemeIcon = theme === 'system' ? Laptop : theme === 'light' ? Sun : Moon;

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return API_CATEGORIES;
    return API_CATEGORIES.map((cat) => ({
      ...cat,
      endpoints: cat.endpoints.filter(
        (ep) =>
          ep.title.toLowerCase().includes(q) ||
          ep.path.toLowerCase().includes(q) ||
          ep.summary.toLowerCase().includes(q) ||
          ep.method.toLowerCase().includes(q),
      ),
    })).filter((cat) => cat.endpoints.length > 0);
  }, [searchQuery]);

  const totalEndpoints = useMemo(
    () => API_CATEGORIES.reduce((acc, c) => acc + c.endpoints.length, 0),
    [],
  );

  const handleCopyBaseUrl = async () => {
    try {
      await navigator.clipboard.writeText(baseUrl);
      setCopiedBaseUrl(true);
      setTimeout(() => setCopiedBaseUrl(false), 1800);
    } catch {
      // ignore
    }
  };

  const sidebarContent = (
    <nav className="space-y-6 text-sm">
      <div>
        <p className="px-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
          Getting Started
        </p>
        <ul className="space-y-1">
          {[
            { id: 'overview', label: 'Overview & Quickstart', icon: BookOpen },
            { id: 'authentication', label: 'Authentication', icon: Key },
            { id: 'order-lifecycle', label: 'Order Lifecycle', icon: Layers },
          ].map(({ id, label, icon: Icon }) => (
            <li key={id}>
              <a
                href={`#${id}`}
                onClick={() => setMobileNavOpen(false)}
                className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 font-medium text-slate-700 dark:text-slate-300 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
              >
                <Icon className="h-4 w-4 shrink-0 opacity-75" />
                <span>{label}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <p className="px-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
          REST API Reference
        </p>
        <div className="space-y-4">
          {filteredCategories.map((cat) => (
            <div key={cat.id}>
              <a
                href={`#cat-${cat.id}`}
                onClick={() => setMobileNavOpen(false)}
                className="block px-2.5 py-1 text-xs font-bold text-navy-900 dark:text-white hover:text-orange-600 dark:hover:text-orange-400"
              >
                {cat.title}
              </a>
              <ul className="mt-1 space-y-0.5 border-l border-slate-200 dark:border-white/10 ml-3 pl-2.5">
                {cat.endpoints.map((ep) => (
                  <li key={ep.id}>
                    <a
                      href={`#${ep.id}`}
                      onClick={() => setMobileNavOpen(false)}
                      className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-navy-900 dark:hover:text-white transition-colors"
                    >
                      <span className="truncate">{ep.title}</span>
                      <span
                        className={`shrink-0 font-mono text-[10px] font-bold ${
                          ep.method === 'GET'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-orange-600 dark:text-orange-400'
                        }`}
                      >
                        {ep.method}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div>
        <p className="px-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
          Events &amp; Reference
        </p>
        <ul className="space-y-1">
          <li>
            <a
              href="#webhooks"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 font-medium text-slate-700 dark:text-slate-300 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
            >
              <Webhook className="h-4 w-4 shrink-0 opacity-75" />
              <span>Webhooks &amp; HMAC</span>
            </a>
          </li>
          <li>
            <a
              href="#sandbox"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 font-medium text-slate-700 dark:text-slate-300 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
            >
              <FlaskConical className="h-4 w-4 shrink-0 opacity-75" />
              <span>Sandbox &amp; Test Guide</span>
            </a>
          </li>
          <li>
            <a
              href="#errors"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 font-medium text-slate-700 dark:text-slate-300 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
            >
              <ShieldAlert className="h-4 w-4 shrink-0 opacity-75" />
              <span>Error Codes &amp; Limits</span>
            </a>
          </li>
        </ul>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50/50 dark:bg-navy-950 text-navy-900 dark:text-white selection:bg-orange-500 selection:text-white">
      {/* Top Sticky Navbar */}
      <header className="sticky top-0 z-40 h-16 border-b border-slate-200/80 dark:border-white/10 bg-white/90 dark:bg-navy-950/90 backdrop-blur-xl">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Toggle docs menu"
              className="lg:hidden grid h-9 w-9 place-items-center rounded-xl border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white"
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>

            <Link href="/" className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-orange-500 text-white shadow-md shadow-orange-500/25">
                <Boxes className="h-4 w-4" />
              </span>
              <span className="text-base font-extrabold tracking-tight text-navy-900 dark:text-white">
                Fulfill<span className="text-orange-500">io</span>
              </span>
            </Link>

            <span className="hidden sm:inline-flex items-center rounded-full border border-orange-500/25 bg-orange-500/10 px-2.5 py-0.5 text-[11px] font-bold text-orange-600 dark:text-orange-400">
              API &amp; Webhooks v1
            </span>
          </div>

          {/* Search Bar */}
          <div className="hidden md:flex flex-1 max-w-md items-center relative">
            <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search endpoints (orders, fraud, tracking, payout)..."
              className="w-full rounded-full border border-slate-200 dark:border-white/10 bg-slate-100/80 dark:bg-navy-900 pl-10 pr-4 py-1.5 text-xs text-navy-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Home</span>
            </Link>

            <button
              type="button"
              onClick={cycleTheme}
              aria-label={`Theme: ${theme}`}
              className="grid h-9 w-9 place-items-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <ThemeIcon className="h-4 w-4" />
            </button>

            <Link
              href="/merchant/api-keys"
              className="inline-flex items-center gap-1.5 rounded-full bg-orange-600 hover:bg-orange-500 px-4 py-2 text-xs font-bold text-white shadow-md shadow-orange-500/20 transition-all"
            >
              <span>Get API Key</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="lg:hidden fixed inset-0 top-16 z-30 bg-white dark:bg-navy-950 overflow-y-auto p-5 border-t border-slate-200 dark:border-white/10">
          <div className="mb-4 relative">
            <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter endpoints..."
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-navy-900 pl-10 pr-4 py-2 text-xs text-navy-900 dark:text-white"
            />
          </div>
          {sidebarContent}
        </div>
      )}

      {/* Main Layout */}
      <div className="mx-auto flex max-w-[1440px]">
        {/* Sticky Desktop Sidebar */}
        <aside className="hidden lg:block w-72 shrink-0 border-r border-slate-200/80 dark:border-white/10 bg-white/60 dark:bg-navy-950/60">
          <div className="sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto p-5">
            {sidebarContent}
          </div>
        </aside>

        {/* Main Content */}
        <main className="min-w-0 flex-1 px-4 sm:px-8 lg:px-12 py-10 space-y-16">
          {/* 1. Hero / Overview */}
          <section id="overview" className="scroll-mt-24 space-y-8">
            <div className="relative overflow-hidden rounded-[2rem] border border-slate-200/80 dark:border-white/10 bg-gradient-to-br from-white via-white to-orange-50/60 dark:from-navy-900 dark:via-navy-900 dark:to-navy-950 p-7 sm:p-10 shadow-sm">
              <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-orange-500/10 blur-3xl" />

              <div className="relative space-y-5">
                <div className="inline-flex items-center gap-2 rounded-full border border-orange-500/25 bg-orange-500/10 px-3.5 py-1 text-xs font-bold text-orange-600 dark:text-orange-400">
                  <Zap className="h-3.5 w-3.5" />
                  <span>Fulfillio Merchant Developer Platform</span>
                </div>

                <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-navy-900 dark:text-white leading-[1.1]">
                  Automate your entire 3PL fulfillment from your own website.
                </h1>

                <p className="max-w-3xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                  Push single or bulk orders directly from WooCommerce, Shopify, Laravel, Node.js, or custom stores.
                  Run BD Courier Fraud Shield checks, sync live warehouse inventory, attach custom branded memos,
                  embed parcel tracking, receive HMAC-signed webhooks, and withdraw COD settlements — all over one clean REST API.
                </p>

                {/* Base URL & Environment Switcher */}
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <div className="flex items-center rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-navy-950 p-1 shadow-sm">
                    <button
                      type="button"
                      onClick={() => setEnvMode('prod')}
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                        envMode === 'prod'
                          ? 'bg-orange-600 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
                      }`}
                    >
                      Production
                    </button>
                    <button
                      type="button"
                      onClick={() => setEnvMode('preview')}
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                        envMode === 'preview'
                          ? 'bg-orange-600 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
                      }`}
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => setEnvMode('local')}
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                        envMode === 'local'
                          ? 'bg-orange-600 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white'
                      }`}
                    >
                      Local
                    </button>
                  </div>

                  <div className="flex items-center gap-2 rounded-2xl border border-slate-200 dark:border-white/15 bg-slate-100/80 dark:bg-navy-950 px-4 py-2 max-w-full overflow-x-auto">
                    <Server className="h-4 w-4 text-orange-500 shrink-0" />
                    <code className="text-xs sm:text-sm font-mono font-bold text-navy-900 dark:text-white whitespace-nowrap">
                      {baseUrl}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyBaseUrl}
                      className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-lg bg-white dark:bg-navy-800 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-orange-600 border border-slate-200 dark:border-white/10 cursor-pointer"
                    >
                      {copiedBaseUrl ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedBaseUrl ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleDownloadPostman}
                    className="inline-flex items-center gap-2 rounded-2xl border border-orange-500/30 bg-orange-500/10 hover:bg-orange-500/20 px-4 py-2 text-xs font-bold text-orange-600 dark:text-orange-400 transition-colors cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    <span>Download Postman Collection</span>
                  </button>
                </div>

                {/* Quick Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3">
                  {[
                    { k: `${totalEndpoints}+`, v: 'REST Endpoints' },
                    { k: '8 Events', v: 'HMAC-SHA256 Webhooks' },
                    { k: '500 / req', v: 'Bulk Order Import' },
                    { k: '< 200ms', v: 'Avg API Response' },
                  ].map((item) => (
                    <div
                      key={item.v}
                      className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-navy-950/60 px-4 py-3"
                    >
                      <p className="text-lg font-extrabold text-orange-600 dark:text-orange-400">{item.k}</p>
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{item.v}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* 3-Step Quickstart */}
            <div className="grid gap-4 md:grid-cols-3">
              {[
                {
                  step: '01',
                  title: 'Generate API Key & Secret',
                  desc: 'Open Merchant Portal → API Keys & Webhooks to copy your X-Fulfillio-Api-Key and HMAC Webhook Signing Secret.',
                  href: '/merchant/api-keys',
                  cta: 'Open API Keys',
                },
                {
                  step: '02',
                  title: 'Push Orders & Sync Stock',
                  desc: 'Send checkout orders to POST /api/orders with your memoCode. Fulfillio reserves stock, checks fraud ratio, packs, and ships.',
                  href: '#create-order',
                  cta: 'See Create Order',
                },
                {
                  step: '03',
                  title: 'Listen to Live Webhooks',
                  desc: 'Receive real-time POST callbacks for order.dispatched, order.delivered, order.returned, and payout.paid.',
                  href: '#webhooks',
                  cta: 'Configure Webhooks',
                },
              ].map((s) => (
                <div
                  key={s.step}
                  className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900/70 p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-orange-500/15 text-xs font-extrabold font-mono text-orange-600 dark:text-orange-400">
                      {s.step}
                    </span>
                    <h3 className="mt-3 text-base font-bold text-navy-900 dark:text-white">{s.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{s.desc}</p>
                  </div>
                  <a
                    href={s.href}
                    className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 dark:text-orange-400 hover:underline"
                  >
                    <span>{s.cta}</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              ))}
            </div>
          </section>

          {/* 2. Authentication */}
          <section id="authentication" className="scroll-mt-24 space-y-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                Security
              </p>
              <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900 dark:text-white">
                Authentication
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
                Every private Fulfillio API request is authenticated using your merchant API Key (hashed with SHA-256 on our servers) passed via HTTP headers. Never expose your live API key in client-side browser JavaScript.
              </p>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-6 rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900/70 p-6 space-y-4">
                <h3 className="text-sm font-bold text-navy-900 dark:text-white">Required Request Headers</h3>
                <div className="divide-y divide-slate-200/70 dark:divide-white/10 text-xs">
                  <div className="py-3">
                    <div className="flex items-center gap-2">
                      <code className="font-mono font-bold text-orange-600 dark:text-orange-400">
                        X-Fulfillio-Api-Key
                      </code>
                      <span className="text-[10px] font-bold uppercase text-rose-500">required</span>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-400">
                      Your production merchant key (starts with <code className="font-mono">ful_live_</code>). Alias <code className="font-mono">X-Api-Key</code> is also accepted.
                    </p>
                  </div>
                  <div className="py-3">
                    <div className="flex items-center gap-2">
                      <code className="font-mono font-bold text-navy-900 dark:text-white">
                        X-Merchant-Code
                      </code>
                      <span className="text-[10px] font-medium text-slate-400">recommended</span>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-400">
                      Your unique merchant code (e.g. <code className="font-mono">MC-101</code>) for explicit tenant scoping.
                    </p>
                  </div>
                  <div className="py-3">
                    <div className="flex items-center gap-2">
                      <code className="font-mono font-bold text-navy-900 dark:text-white">
                        Content-Type
                      </code>
                      <span className="text-[10px] font-bold uppercase text-rose-500">required</span>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-400">
                      Always send <code className="font-mono">application/json</code> for POST/PUT/PATCH requests.
                    </p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6">
                <CodeBlock
                  label="Authentication Header Example"
                  code={`curl -X GET "${baseUrl}/orders?limit=10" \\
  -H "X-Fulfillio-Api-Key: ful_live_948a9f82d1c34a98b29f01e847c210ab" \\
  -H "X-Merchant-Code: MC-101" \\
  -H "Content-Type: application/json"`}
                />
              </div>
            </div>
          </section>

          {/* 3. Order Lifecycle */}
          <section id="order-lifecycle" className="scroll-mt-24 space-y-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                State Machine
              </p>
              <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900 dark:text-white">
                Order Status Lifecycle
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
                Every order moves through strict state-machine transitions. Stock is atomically reserved at{' '}
                <code className="font-mono">ALLOCATED</code>, consumed at <code className="font-mono">DISPATCHED</code>,
                and auto-restocked if <code className="font-mono">CANCELLED</code> or <code className="font-mono">RETURNED</code>.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {ORDER_STATUS_LIFECYCLE.map((st) => (
                <div
                  key={st.status}
                  className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900/70 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-mono font-bold select-none ${
                        STATUS_BADGE_TONES[st.tone]
                      }`}
                    >
                      {st.status}
                    </span>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {st.label}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {st.description}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* 4. All REST API Categories */}
          {filteredCategories.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 p-12 text-center">
              <p className="text-base font-bold text-navy-900 dark:text-white">
                No endpoints matched &ldquo;{searchQuery}&rdquo;
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-3 rounded-full bg-orange-600 px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                Clear search
              </button>
            </div>
          ) : (
            filteredCategories.map((category) => (
              <section key={category.id} id={`cat-${category.id}`} className="scroll-mt-24 space-y-6">
                <div className="border-b border-slate-200/80 dark:border-white/10 pb-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                    REST Reference
                  </p>
                  <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900 dark:text-white">
                    {category.title}
                  </h2>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
                    {category.description}
                  </p>
                </div>

                <div className="space-y-6">
                  {category.endpoints.map((ep) => (
                    <EndpointCard
                      key={ep.id}
                      endpoint={ep}
                      activeLang={activeLang}
                      onChangeLang={setActiveLang}
                      baseUrl={baseUrl}
                      onOpenPlayground={(selected) => setPlaygroundEndpoint(selected)}
                    />
                  ))}
                </div>
              </section>
            ))
          )}

          {/* 5. Webhooks Section */}
          <section id="webhooks" className="scroll-mt-24 space-y-6">
            <div className="border-b border-slate-200/80 dark:border-white/10 pb-4">
              <p className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                Real-Time Push Events
              </p>
              <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900 dark:text-white">
                Webhooks &amp; HMAC-SHA256 Verification
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
                Instead of polling our API, configure your webhook URL in{' '}
                <Link href="/merchant/api-keys" className="font-semibold text-orange-600 dark:text-orange-400 hover:underline">
                  Merchant Portal → API Keys &amp; Webhooks
                </Link>
                . Fulfillio pushes signed JSON events instantly whenever orders are packed, dispatched, delivered, returned, or settled.
              </p>
            </div>

            <WebhookPlayground />
          </section>

          {/* 5b. Sandbox & Testing Guide */}
          <section id="sandbox" className="scroll-mt-24 space-y-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                Developer Testing
              </p>
              <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900 dark:text-white">
                Sandbox &amp; Testing Guide
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
                Use these deterministic test inputs and best practices to verify your integration before going live.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900/70 p-5 space-y-2">
                <span className="inline-flex rounded-lg bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                  Fraud Shield Test Numbers
                </span>
                <p className="text-sm font-bold text-navy-900 dark:text-white">
                  Trigger HIGH_RISK_FRAUD
                </p>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Pass any BD phone number ending in <code className="font-mono font-bold text-rose-500">000</code> or{' '}
                  <code className="font-mono font-bold text-rose-500">666</code> (e.g.{' '}
                  <code className="font-mono">01700000000</code>) to simulate a high-risk buyer and test{' '}
                  <code className="font-mono">ON_HOLD_FRAUD</code> handling.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900/70 p-5 space-y-2">
                <span className="inline-flex rounded-lg bg-indigo-500/15 border border-indigo-500/30 px-2.5 py-0.5 text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                  Idempotency &amp; Deduplication
                </span>
                <p className="text-sm font-bold text-navy-900 dark:text-white">
                  Always Send externalOrderId
                </p>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Include your store&apos;s unique invoice number in <code className="font-mono">externalOrderId</code> on{' '}
                  <code className="font-mono">POST /api/orders</code> so retries and outbound webhooks map cleanly back to your database.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900/70 p-5 space-y-2">
                <span className="inline-flex rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  Pagination Standard
                </span>
                <p className="text-sm font-bold text-navy-900 dark:text-white">
                  page &amp; limit Query Params
                </p>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  List endpoints accept <code className="font-mono">?page=1&amp;limit=50</code> (max 500) and return{' '}
                  <code className="font-mono">items</code>, <code className="font-mono">total</code>,{' '}
                  <code className="font-mono">page</code>, and <code className="font-mono">totalPages</code>.
                </p>
              </div>
            </div>
          </section>

          {/* 6. Error Codes & Rate Limits */}
          <section id="errors" className="scroll-mt-24 space-y-5 pb-16">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                Troubleshooting
              </p>
              <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900 dark:text-white">
                HTTP Status Codes &amp; Rate Limits
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
                Fulfillio uses standard HTTP status codes and returns structured JSON error messages (<code className="font-mono">statusCode</code>, <code className="font-mono">message</code>, <code className="font-mono">error</code>).
              </p>
            </div>

            <div className="overflow-hidden rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900/70 shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100/80 dark:bg-navy-800/80 text-slate-500 dark:text-slate-400 uppercase tracking-wider border-b border-slate-200/80 dark:border-white/10">
                    <tr>
                      <th className="p-4">Code</th>
                      <th className="p-4">Status</th>
                      <th className="p-4">Meaning</th>
                      <th className="p-4">Recommended Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/5">
                    {ERROR_CODES.map((err) => (
                      <tr key={err.code} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                        <td className="p-4 font-mono font-extrabold">
                          <span
                            className={`inline-flex rounded-lg border px-2 py-0.5 ${
                              err.code < 300
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                : err.code < 500
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                            }`}
                          >
                            {err.code}
                          </span>
                        </td>
                        <td className="p-4 font-bold text-navy-900 dark:text-white">{err.name}</td>
                        <td className="p-4 text-slate-600 dark:text-slate-300">{err.description}</td>
                        <td className="p-4 text-slate-500 dark:text-slate-400">{err.resolution}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </main>
      </div>

      {/* Interactive Try-It Live Playground Modal */}
      <ApiPlaygroundModal
        endpoint={playgroundEndpoint}
        baseUrl={baseUrl}
        apiKey={apiKey}
        merchantCode={merchantCode}
        onChangeApiKey={setApiKey}
        onChangeMerchantCode={setMerchantCode}
        onClose={() => setPlaygroundEndpoint(null)}
      />
    </div>
  );
}
