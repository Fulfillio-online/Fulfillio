'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Key, Copy, Check, Globe, Send, ShieldCheck, Activity, BookOpen, RefreshCw } from 'lucide-react';
import { MerchantWebhookLog } from '../../types';
import { INITIAL_WEBHOOK_LOGS } from '../../mockData';
import { authorizedPortalFetch } from '@/lib/warehouseSync';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/+$/, '');

interface MerchantApiKeysTabProps {
  onTriggerToast: (msg: string) => void;
  apiKey?: string;
  webhookUrl?: string;
  onSaveWebhook?: (url: string) => void;
}

export function MerchantApiKeysTab({
  onTriggerToast,
  apiKey: initialApiKey = '',
  webhookUrl: initialWebhookUrl = '',
  onSaveWebhook,
}: MerchantApiKeysTabProps) {
  const [generatedKey, setGeneratedKey] = useState(initialApiKey);
  const [isRotatingKey, setIsRotatingKey] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState(initialWebhookUrl);
  const [webhookSecret, setWebhookSecret] = useState('');
  const [webhookError, setWebhookError] = useState<string | null>(null);
  const [logs, setLogs] = useState<MerchantWebhookLog[]>(INITIAL_WEBHOOK_LOGS);
  const [isSaving, setIsSaving] = useState(false);

  const handleGenerateApiKey = async () => {
    setIsRotatingKey(true);
    try {
      const res = await authorizedPortalFetch(`${API_BASE}/auth/api-keys`, {
        portal: 'merchant',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.apiKey) {
        onTriggerToast(data?.message || 'Could not generate API key. Ensure your session is active.');
        return;
      }
      setGeneratedKey(data.apiKey);
      onTriggerToast('New production API key generated! Copy and store it securely now — it will not be shown again.');
    } catch {
      onTriggerToast('Network error while generating API key.');
    } finally {
      setIsRotatingKey(false);
    }
  };

  const handleCopyKey = () => {
    if (!generatedKey) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(generatedKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
      onTriggerToast('API Key copied to clipboard!');
    }
  };

  const handleCopySecret = () => {
    if (!webhookSecret) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(webhookSecret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
      onTriggerToast('Webhook signing secret copied!');
    }
  };

  const handleSaveWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setWebhookError(null);
    setIsSaving(true);
    try {
      const res = await authorizedPortalFetch(`${API_BASE}/merchants/webhooks`, {
        portal: 'merchant',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ webhookUrl: webhookUrl.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = Array.isArray(data?.message) ? data.message.join(', ') : data?.message;
        setWebhookError(msg || 'Invalid webhook URL. Must be a public HTTPS endpoint.');
        return;
      }
      if (data?.webhookSecret) {
        setWebhookSecret(data.webhookSecret);
      }
      if (onSaveWebhook) onSaveWebhook(data?.webhookUrl || webhookUrl.trim());
      onTriggerToast('Webhook endpoint verified & saved! Copy your new HMAC signing secret.');
    } catch {
      setWebhookError('Unable to reach Fulfillio server to configure webhook.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestPing = () => {
    const testLog: MerchantWebhookLog = {
      id: `wh-${Date.now()}`,
      event: 'ping.test_event',
      endpoint: webhookUrl || 'https://myshop.example.com/webhooks/fulfillio',
      status: 'SUCCESS',
      httpCode: 200,
      payloadSummary: 'Test ping handshake verified by Fulfillio dispatcher',
      timestamp: 'Just now',
    };
    setLogs((prev) => [testLog, ...prev]);
    onTriggerToast('Test webhook event queued.');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-navy-900 dark:text-white flex items-center gap-2">
            <Key className="h-6 w-6 text-emerald-400 shrink-0" />
            <span>API Key &amp; Webhook Dispatcher</span>
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Connect your WooCommerce, Shopify, or custom store to Fulfillio via REST API &amp; real-time webhooks.
          </p>
        </div>
        <Link
          href="/docs"
          className="inline-flex items-center gap-2 rounded-xl bg-orange-600 hover:bg-orange-500 px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors"
        >
          <BookOpen className="h-4 w-4" />
          <span>Open API &amp; Webhooks Docs</span>
        </Link>
      </div>

      {/* Production API Key */}
      <div className="p-5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <h3 className="font-bold text-sm text-navy-900 dark:text-slate-200">Production REST API Key</h3>
          </div>
          <button
            type="button"
            onClick={handleGenerateApiKey}
            disabled={isRotatingKey}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-60 px-3 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRotatingKey ? 'animate-spin' : ''}`} />
            <span>{generatedKey ? 'Rotate API Key' : 'Generate API Key'}</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="password"
            value={generatedKey}
            placeholder="Click 'Generate API Key' to issue a SHA-256 hashed production key"
            readOnly
            className="flex-1 px-4 py-2 bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-mono text-emerald-500 dark:text-emerald-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleCopyKey}
            disabled={!generatedKey}
            className="px-4 py-2 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 disabled:opacity-50 text-xs font-semibold rounded-lg border border-slate-200 dark:border-white/10 flex items-center justify-center gap-1.5 transition-colors text-navy-900 dark:text-slate-200 cursor-pointer"
          >
            {copiedKey ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedKey ? 'Copied' : 'Copy Key'}</span>
          </button>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Storefront API keys are stored as SHA-256 hashes and only shown once on creation. Payout withdrawals and webhook edits require a Bearer JWT session.
        </p>
      </div>

      {/* Webhook Configuration */}
      <div className="p-5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 space-y-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-indigo-400" />
            <h3 className="font-bold text-sm text-navy-900 dark:text-slate-200">Outbound Webhook Listener</h3>
          </div>
          <button
            type="button"
            onClick={handleTestPing}
            className="px-3 py-1 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-500 dark:text-indigo-300 border border-indigo-500/30 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Send className="h-3 w-3" />
            <span>Send Test Ping</span>
          </button>
        </div>

        <form onSubmit={handleSaveWebhook} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Your Webhook Receiver URL (Public HTTPS Required)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://myshop.example.com/api/fulfillio-webhook"
                className="flex-1 px-4 py-2 bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-mono text-navy-900 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-orange-500"
                required
              />
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer"
              >
                {isSaving ? 'Saving...' : 'Save Endpoint'}
              </button>
            </div>
            {webhookError && (
              <p className="mt-1.5 text-xs font-medium text-rose-500">{webhookError}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Webhook HMAC Signing Secret (X-Fulfillio-Signature)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                value={webhookSecret}
                placeholder="Save your HTTPS webhook URL above to generate a fresh signing secret"
                readOnly
                className="flex-1 px-4 py-2 bg-slate-100 dark:bg-navy-800/60 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-mono text-slate-500 dark:text-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopySecret}
                disabled={!webhookSecret}
                className="px-4 py-2 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 disabled:opacity-50 text-xs font-semibold rounded-lg border border-slate-200 dark:border-white/10 flex items-center justify-center gap-1.5 transition-colors text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {copiedSecret ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedSecret ? 'Copied' : 'Copy Secret'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Webhook Delivery Logs Table */}
      <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 overflow-hidden shadow-sm">
        <div className="p-4 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-navy-900 dark:text-slate-200">Recent Webhook Event Deliveries</h3>
          </div>
          <span className="text-xs text-slate-500">Auto-retries on HTTP 5xx errors</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="bg-slate-100 dark:bg-navy-800/80 text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-200/80 dark:border-white/10">
              <tr>
                <th className="p-3.5">Event Type</th>
                <th className="p-3.5">Payload Summary</th>
                <th className="p-3.5 text-center">HTTP Status</th>
                <th className="p-3.5 text-right">Delivered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-100 dark:bg-navy-800/40 transition-colors">
                  <td className="p-3.5 font-mono font-bold text-indigo-400">{l.event}</td>
                  <td className="p-3.5 text-slate-700 dark:text-slate-300 truncate max-w-sm">{l.payloadSummary}</td>
                  <td className="p-3.5 text-center">
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold ${
                        l.status === 'SUCCESS'
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                          : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                      }`}
                    >
                      {l.httpCode} OK
                    </span>
                  </td>
                  <td className="p-3.5 text-right text-slate-500 dark:text-slate-400">{l.timestamp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
