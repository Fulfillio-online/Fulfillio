'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Key, BookOpen } from 'lucide-react';
import { getActiveMerchantSession } from '@/lib/warehouseSync';
import { ProductionApiKeysSection } from './api-keys/ProductionApiKeysSection';
import { WebhookConfigSection } from './api-keys/WebhookConfigSection';
import { WebhookDeliveryLogsSection } from './api-keys/WebhookDeliveryLogsSection';

interface MerchantApiKeysTabProps {
  merchantCode?: string;
  onTriggerToast: (msg: string) => void;
  apiKey?: string;
  webhookUrl?: string;
  onSaveWebhook?: (url: string) => void;
}

export function MerchantApiKeysTab({
  merchantCode,
  onTriggerToast,
  webhookUrl: initialWebhookUrl = '',
}: MerchantApiKeysTabProps) {
  const [sessionMerchantCode, setSessionMerchantCode] = useState('');

  useEffect(() => {
    if (!merchantCode) {
      setSessionMerchantCode(getActiveMerchantSession()?.merchantCode || '');
    }
  }, [merchantCode]);

  const effectiveMerchantCode = (merchantCode || sessionMerchantCode).trim().toUpperCase();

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

      <ProductionApiKeysSection
        merchantCode={effectiveMerchantCode}
        onTriggerToast={onTriggerToast}
      />

      <WebhookConfigSection
        merchantCode={effectiveMerchantCode}
        initialWebhookUrl={initialWebhookUrl}
        onTriggerToast={onTriggerToast}
      />

      <WebhookDeliveryLogsSection merchantCode={effectiveMerchantCode} />
    </div>
  );
}
