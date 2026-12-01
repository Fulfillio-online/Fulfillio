'use client';

import React, { useEffect, useState } from 'react';
import {
  Webhook,
  ShieldCheck,
  RefreshCw,
  Check,
  Copy,
  KeyRound,
  AlertCircle,
  Clock,
} from 'lucide-react';
import { WEBHOOK_EVENTS } from './docsData';
import { CodeBlock } from './CodeBlock';

type VerifyLang = 'node' | 'php' | 'python' | 'wordpress';

const VERIFY_SNIPPETS: Record<VerifyLang, { label: string; code: string }> = {
  node: {
    label: 'Node.js / Express',
    code: `import crypto from 'crypto';
import express from 'express';

const app = express();

// IMPORTANT: Use express.raw() so you hash the exact raw request bytes
app.post('/webhooks/fulfillio', express.raw({ type: 'application/json' }), (req, res) => {
  const signature = req.headers['x-fulfillio-signature'];
  const eventName = req.headers['x-fulfillio-event'];
  const secret = process.env.FULFILLIO_WEBHOOK_SECRET;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(req.body)
    .digest('hex');

  const isValid =
    typeof signature === 'string' &&
    signature.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));

  if (!isValid) {
    return res.status(401).json({ error: 'Invalid Fulfillio signature' });
  }

  const data = JSON.parse(req.body.toString('utf8'));
  console.log(\`Verified event: \${eventName}\`, data.payload);

  // Return 200 OK quickly (< 10s) to acknowledge receipt
  return res.status(200).json({ received: true });
});`,
  },
  php: {
    label: 'PHP / Laravel',
    code: `<?php
// Read raw JSON payload from input stream
$rawBody   = file_get_contents('php://input');
$signature = $_SERVER['HTTP_X_FULFILLIO_SIGNATURE'] ?? '';
$event     = $_SERVER['HTTP_X_FULFILLIO_EVENT'] ?? '';
$secret    = getenv('FULFILLIO_WEBHOOK_SECRET');

$expected  = hash_hmac('sha256', $rawBody, $secret);

if (!hash_equals($expected, $signature)) {
    http_response_code(401);
    echo json_encode(['error' => 'Invalid signature']);
    exit;
}

$data = json_decode($rawBody, true);

if ($event === 'order.delivered') {
    // Mark order completed in your database using $data['payload']['externalOrderId']
}

http_response_code(200);
echo json_encode(['received' => true]);`,
  },
  python: {
    label: 'Python / FastAPI',
    code: `import hmac
import hashlib
import os
from fastapi import FastAPI, Request, HTTPException

app = FastAPI()

@app.post("/webhooks/fulfillio")
async def fulfillio_webhook(request: Request):
    raw_body = await request.body()
    signature = request.headers.get("x-fulfillio-signature", "")
    event = request.headers.get("x-fulfillio-event", "")
    secret = os.environ["FULFILLIO_WEBHOOK_SECRET"].encode("utf-8")

    expected = hmac.new(secret, raw_body, hashlib.sha256).hexdigest()

    if not hmac.compare_digest(expected, signature):
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    payload = await request.json()
    print(f"Verified {event}:", payload["payload"])
    return {"received": True}`,
  },
  wordpress: {
    label: 'WooCommerce / WP',
    code: `<?php
// Register REST route in your theme/plugin: POST /wp-json/fulfillio/v1/webhook
add_action('rest_api_init', function () {
    register_rest_route('fulfillio/v1', '/webhook', [
        'methods'             => 'POST',
        'permission_callback' => '__return_true',
        'callback'            => function (WP_REST_Request $request) {
            $rawBody   = $request->get_body();
            $signature = $request->get_header('x-fulfillio-signature');
            $secret    = defined('FULFILLIO_WEBHOOK_SECRET') ? FULFILLIO_WEBHOOK_SECRET : '';
            $expected  = hash_hmac('sha256', $rawBody, $secret);

            if (!hash_equals($expected, (string) $signature)) {
                return new WP_REST_Response(['error' => 'Invalid signature'], 401);
            }

            $body = json_decode($rawBody, true);
            $order = wc_get_order($body['payload']['externalOrderId'] ?? 0);

            if ($order && ($body['event'] ?? '') === 'order.delivered') {
                $order->update_status('completed', 'Delivered via Fulfillio.');
            }

            return new WP_REST_Response(['received' => true], 200);
        },
    ]);
});`,
  },
};

async function computeHmacSha256Hex(secret: string, message: string): Promise<string> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    return 'hmac_unavailable_in_insecure_context';
  }
  const enc = new TextEncoder();
  const key = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuffer = await window.crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function WebhookPlayground() {
  const [selectedEventIdx, setSelectedEventIdx] = useState(0);
  const [verifyLang, setVerifyLang] = useState<VerifyLang>('node');
  const [secret, setSecret] = useState('whsec_sample_test_secret_replace_me');
  const [rawPayload, setRawPayload] = useState(
    JSON.stringify(WEBHOOK_EVENTS[0].payload, null, 2),
  );
  const [computedSignature, setComputedSignature] = useState('');
  const [copiedSig, setCopiedSig] = useState(false);

  const selectedEvent = WEBHOOK_EVENTS[selectedEventIdx];

  useEffect(() => {
    setRawPayload(JSON.stringify(selectedEvent.payload, null, 2));
  }, [selectedEvent]);

  useEffect(() => {
    let active = true;
    computeHmacSha256Hex(secret, rawPayload).then((sig) => {
      if (active) setComputedSignature(sig);
    });
    return () => {
      active = false;
    };
  }, [secret, rawPayload]);

  const handleCopySignature = async () => {
    try {
      await navigator.clipboard.writeText(computedSignature);
      setCopiedSig(true);
      setTimeout(() => setCopiedSig(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-8">
      {/* Headers & Delivery Guarantee Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900/70 p-5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
            <ShieldCheck className="h-4 w-4" />
            <span>HMAC-SHA256 Signed</span>
          </div>
          <p className="mt-2 text-sm font-semibold text-navy-900 dark:text-white">
            X-Fulfillio-Signature
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Every outbound webhook POST is signed with your merchant signing secret using HMAC-SHA256 hex digest over the raw JSON body.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900/70 p-5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            <RefreshCw className="h-4 w-4" />
            <span>Automatic Retries</span>
          </div>
          <p className="mt-2 text-sm font-semibold text-navy-900 dark:text-white">
            Up to 5 Exponential Retries
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Non-2xx responses retry automatically with exponential backoff (<code className="font-mono">3s → 6s → 12s → 24s → 48s</code>) via BullMQ.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900/70 p-5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            <Clock className="h-4 w-4" />
            <span>Fast Acknowledgement</span>
          </div>
          <p className="mt-2 text-sm font-semibold text-navy-900 dark:text-white">
            10-Second Timeout
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Respond with HTTP <code className="font-mono">200 OK</code> within 10 seconds. Queue heavy database/email jobs asynchronously on your end.
          </p>
        </div>
      </div>

      {/* HTTP Headers Reference Table */}
      <div className="rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900/70 p-6">
        <h3 className="text-base font-bold text-navy-900 dark:text-white mb-3">
          Outbound Webhook HTTP Headers
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200/80 dark:border-white/10 text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="py-2.5 pr-4">Header</th>
                <th className="py-2.5 pr-4">Example Value</th>
                <th className="py-2.5">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 text-slate-700 dark:text-slate-300">
              <tr>
                <td className="py-3 pr-4 font-mono font-bold text-orange-600 dark:text-orange-400">X-Fulfillio-Event</td>
                <td className="py-3 pr-4 font-mono">order.dispatched</td>
                <td className="py-3">Event type name matching the JSON body&apos;s <code className="font-mono">event</code> field.</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-mono font-bold text-orange-600 dark:text-orange-400">X-Fulfillio-Signature</td>
                <td className="py-3 pr-4 font-mono">a9f3e2c8...64hex</td>
                <td className="py-3">HMAC-SHA256 hex signature of the raw request body using your <code className="font-mono">webhookSecret</code>.</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-mono font-bold text-orange-600 dark:text-orange-400">X-Fulfillio-Timestamp</td>
                <td className="py-3 pr-4 font-mono">1796045400000</td>
                <td className="py-3">Unix epoch timestamp in milliseconds when the event was dispatched.</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-mono font-bold text-navy-900 dark:text-white">User-Agent</td>
                <td className="py-3 pr-4 font-mono">Fulfillio-Webhook-Worker/1.0</td>
                <td className="py-3">Identifies the Fulfillio outbound webhook worker.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive Event Explorer + Live HMAC Generator */}
      <div className="rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900/70 p-6 sm:p-7 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
              <Webhook className="h-4 w-4" />
              <span>Interactive Webhook Simulator &amp; HMAC Signer</span>
            </div>
            <h3 className="mt-1 text-xl font-bold text-navy-900 dark:text-white">
              Event Payloads &amp; Live Signature Calculator
            </h3>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            Real-time Web Crypto HMAC-SHA256
          </span>
        </div>

        {/* Event Pills */}
        <div className="flex flex-wrap gap-2">
          {WEBHOOK_EVENTS.map((ev, idx) => {
            const active = idx === selectedEventIdx;
            return (
              <button
                key={ev.event}
                type="button"
                onClick={() => setSelectedEventIdx(idx)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-mono font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-orange-600 text-white border-orange-600 shadow-md shadow-orange-500/20'
                    : 'bg-slate-50 dark:bg-navy-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-orange-500/40'
                }`}
              >
                {ev.event}
              </button>
            );
          })}
        </div>

        <div className="rounded-2xl bg-slate-50 dark:bg-navy-950/70 border border-slate-200/80 dark:border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-orange-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-orange-600 dark:text-orange-400">
                {selectedEvent.category}
              </span>
              <h4 className="text-sm font-bold text-navy-900 dark:text-white">
                {selectedEvent.title}
              </h4>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {selectedEvent.description}
            </p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Editable Webhook JSON Body (edit to test signature)
            </label>
            <textarea
              value={rawPayload}
              onChange={(e) => setRawPayload(e.target.value)}
              rows={13}
              spellCheck={false}
              className="w-full rounded-2xl border border-navy-800/10 dark:border-white/10 bg-[#0B172A] p-4 font-mono text-xs leading-relaxed text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                <KeyRound className="h-3.5 w-3.5 text-orange-500" />
                <span>Your Signing Secret</span>
              </label>
              <input
                type="text"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-navy-950 px-3.5 py-2.5 text-xs font-mono text-navy-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Computed X-Fulfillio-Signature
                </span>
                <button
                  type="button"
                  onClick={handleCopySignature}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                >
                  {copiedSig ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedSig ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <p className="break-all rounded-xl bg-white dark:bg-navy-950 border border-emerald-500/20 p-3 font-mono text-[11px] text-emerald-700 dark:text-emerald-300 select-all">
                {computedSignature || 'Computing...'}
              </p>
            </div>

            <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-3.5 flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Always verify against the <strong>raw HTTP body string</strong> before parsing JSON, and use a constant-time comparison (<code className="font-mono">timingSafeEqual</code> / <code className="font-mono">hash_equals</code>) to prevent timing attacks.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Signature Verification Code Examples */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold text-navy-900 dark:text-white">
            Verify Webhook Signature on Your Server
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(VERIFY_SNIPPETS) as VerifyLang[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setVerifyLang(k)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  verifyLang === k
                    ? 'bg-orange-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300 hover:text-navy-900 dark:hover:text-white'
                }`}
              >
                {VERIFY_SNIPPETS[k].label}
              </button>
            ))}
          </div>
        </div>

        <CodeBlock
          code={VERIFY_SNIPPETS[verifyLang].code}
          label={VERIFY_SNIPPETS[verifyLang].label}
          maxHeight="max-h-[460px]"
        />
      </div>
    </div>
  );
}
