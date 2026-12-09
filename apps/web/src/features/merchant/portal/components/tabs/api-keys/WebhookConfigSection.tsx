'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Globe,
  Send,
  Eye,
  EyeOff,
  Copy,
  Check,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { merchantQueryKeys } from '@/lib/query-client';
import { merchantApi } from '../../../api';

interface WebhookConfigSectionProps {
  merchantCode: string;
  initialWebhookUrl?: string;
  onTriggerToast: (msg: string) => void;
}

export function WebhookConfigSection({
  merchantCode,
  initialWebhookUrl = '',
  onTriggerToast,
}: WebhookConfigSectionProps) {
  const queryClient = useQueryClient();
  const [webhookUrl, setWebhookUrl] = useState(initialWebhookUrl);
  const [isDirty, setIsDirty] = useState(false);
  const [webhookError, setWebhookError] = useState<string | null>(null);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [isSecretVisible, setIsSecretVisible] = useState(false);
  const [isLoadingSecret, setIsLoadingSecret] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [confirmRotateSecret, setConfirmRotateSecret] = useState(false);

  useEffect(() => {
    setIsDirty(false);
    setWebhookError(null);
    setRevealedSecret(null);
    setIsSecretVisible(false);
    setConfirmRotateSecret(false);
  }, [merchantCode]);

  const webhookConfigQuery = useQuery({
    queryKey: merchantQueryKeys.webhookConfig(merchantCode),
    queryFn: () => merchantApi.getWebhookConfig(merchantCode),
    enabled: Boolean(merchantCode),
  });

  useEffect(() => {
    if (webhookConfigQuery.data && !isDirty) {
      setWebhookUrl(webhookConfigQuery.data.webhookUrl ?? '');
    }
  }, [webhookConfigQuery.data, isDirty]);

  const saveMutation = useMutation({
    mutationFn: (url: string) => merchantApi.saveWebhookConfig(url, false, merchantCode),
    onSuccess: async (res) => {
      setWebhookError(null);
      setIsDirty(false);
      if (res?.webhookUrl !== undefined && res.webhookUrl !== null) {
        setWebhookUrl(res.webhookUrl);
      }
      if (res?.webhookSecret) {
        setRevealedSecret(res.webhookSecret);
        setIsSecretVisible(true);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: merchantQueryKeys.webhookConfig(merchantCode) }),
        queryClient.invalidateQueries({ queryKey: merchantQueryKeys.profile(merchantCode) }),
      ]);
      onTriggerToast(res?.note || 'Webhook endpoint verified & saved!');
    },
    onError: (err: Error) => {
      setWebhookError(err?.message || 'Invalid webhook URL. Must be a public HTTPS endpoint.');
    },
  });

  const rotateSecretMutation = useMutation({
    mutationFn: () => merchantApi.rotateWebhookSecret(merchantCode),
    onSuccess: async (res) => {
      if (res?.webhookSecret) {
        setRevealedSecret(res.webhookSecret);
        setIsSecretVisible(true);
      }
      setConfirmRotateSecret(false);
      await queryClient.invalidateQueries({
        queryKey: merchantQueryKeys.webhookConfig(merchantCode),
      });
      onTriggerToast('HMAC signing secret rotated! Update your receiver endpoint immediately.');
    },
    onError: (err: Error) => {
      onTriggerToast(err?.message || 'Failed to rotate webhook signing secret.');
    },
  });

  const testPingMutation = useMutation({
    mutationFn: () => merchantApi.sendTestWebhookPing(merchantCode),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({
        queryKey: merchantQueryKeys.webhookLogs(merchantCode),
      });
      const log = res?.deliveryLog;
      if (res?.success && log?.isSuccess) {
        onTriggerToast(
          `Test ping delivered (${log.statusCode ? `HTTP ${log.statusCode}` : 'HTTP 200'}).`
        );
      } else {
        const detail =
          log?.failedReason || (log?.statusCode ? `HTTP ${log.statusCode}` : 'Delivery failed');
        onTriggerToast(`Test ping failed: ${detail}`);
      }
    },
    onError: async (err: Error) => {
      await queryClient.invalidateQueries({
        queryKey: merchantQueryKeys.webhookLogs(merchantCode),
      });
      onTriggerToast(err?.message || 'Unable to send test webhook ping.');
    },
  });

  const resolveSecret = async (): Promise<string | null> => {
    if (revealedSecret) return revealedSecret;
    setIsLoadingSecret(true);
    try {
      const res = await merchantApi.revealWebhookSecret(merchantCode);
      if (!res?.webhookSecret) {
        onTriggerToast('No signing secret configured yet.');
        return null;
      }
      setRevealedSecret(res.webhookSecret);
      return res.webhookSecret;
    } catch (err: any) {
      onTriggerToast(err?.message || 'Unable to reveal webhook signing secret.');
      return null;
    } finally {
      setIsLoadingSecret(false);
    }
  };

  const handleToggleSecret = async () => {
    if (isSecretVisible) {
      setIsSecretVisible(false);
      return;
    }
    const secret = await resolveSecret();
    if (secret) {
      setIsSecretVisible(true);
    }
  };

  const handleCopySecret = async () => {
    const secret = await resolveSecret();
    if (!secret) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(secret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
      onTriggerToast('Webhook signing secret copied!');
    }
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!merchantCode || saveMutation.isPending) return;
    setWebhookError(null);
    saveMutation.mutate(webhookUrl.trim());
  };

  const config = webhookConfigQuery.data;
  const hasSecret = Boolean(config?.hasWebhookSecret || revealedSecret);
  const displayedSecret = isSecretVisible && revealedSecret
    ? revealedSecret
    : config?.webhookSecretMasked || '';
  const hasSavedUrl = Boolean(config?.webhookUrl);

  return (
    <div className="p-5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 space-y-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-indigo-400" />
          <h3 className="font-bold text-sm text-navy-900 dark:text-slate-200">
            Outbound Webhook Listener
          </h3>
        </div>
        <button
          type="button"
          onClick={() => testPingMutation.mutate()}
          disabled={!merchantCode || !hasSavedUrl || testPingMutation.isPending}
          title={hasSavedUrl ? 'Send a signed test ping event' : 'Save a webhook URL first'}
          className="px-3 py-1.5 bg-indigo-600/20 hover:bg-indigo-600/30 disabled:opacity-50 text-indigo-500 dark:text-indigo-300 border border-indigo-500/30 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Send className={`h-3 w-3 ${testPingMutation.isPending ? 'animate-pulse' : ''}`} />
          <span>{testPingMutation.isPending ? 'Sending...' : 'Send Test Ping'}</span>
        </button>
      </div>

      <form onSubmit={handleSaveSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            Your Webhook Receiver URL (Public HTTPS Required)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => {
                setWebhookUrl(e.target.value);
                setIsDirty(true);
                if (webhookError) setWebhookError(null);
              }}
              placeholder="https://myshop.example.com/api/fulfillio-webhook"
              className="flex-1 px-4 py-2 bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-mono text-navy-900 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-orange-500"
              required
            />
            <button
              type="submit"
              disabled={!merchantCode || saveMutation.isPending}
              className="px-4 py-2 bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer"
            >
              {saveMutation.isPending ? 'Saving...' : 'Save Endpoint'}
            </button>
          </div>
          {webhookError && (
            <p className="mt-1.5 text-xs font-medium text-rose-500">{webhookError}</p>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
            Webhook HMAC Signing Secret (X-Fulfillio-Signature)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={displayedSecret}
              placeholder={
                webhookConfigQuery.isLoading
                  ? 'Loading signing secret...'
                  : 'Save your HTTPS webhook URL above to generate a signing secret'
              }
              readOnly
              className="flex-1 px-4 py-2 bg-slate-100 dark:bg-navy-800/60 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-mono text-slate-700 dark:text-slate-300 focus:outline-none"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleToggleSecret}
                disabled={!hasSecret || isLoadingSecret}
                className="px-3.5 py-2 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 disabled:opacity-50 text-xs font-semibold rounded-lg border border-slate-200 dark:border-white/10 flex items-center justify-center gap-1.5 transition-colors text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {isSecretVisible ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
                <span>
                  {isLoadingSecret ? 'Loading...' : isSecretVisible ? 'Hide' : 'Show'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCopySecret}
                disabled={!hasSecret || isLoadingSecret}
                className="px-3.5 py-2 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 disabled:opacity-50 text-xs font-semibold rounded-lg border border-slate-200 dark:border-white/10 flex items-center justify-center gap-1.5 transition-colors text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {copiedSecret ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedSecret ? 'Copied' : 'Copy Secret'}</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmRotateSecret(true)}
                disabled={!hasSecret || rotateSecretMutation.isPending}
                className="px-3.5 py-2 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 disabled:opacity-50 text-xs font-semibold rounded-lg border border-slate-200 dark:border-white/10 flex items-center justify-center gap-1.5 transition-colors text-indigo-600 dark:text-indigo-300 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${rotateSecretMutation.isPending ? 'animate-spin' : ''}`}
                />
                <span>Rotate Secret</span>
              </button>
            </div>
          </div>

          {confirmRotateSecret && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
              <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Rotating the signing secret invalidates the previous secret immediately for all outbound webhook deliveries.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmRotateSecret(false)}
                  disabled={rotateSecretMutation.isPending}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white dark:bg-navy-800 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => rotateSecretMutation.mutate()}
                  disabled={rotateSecretMutation.isPending}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-orange-600 hover:bg-orange-500 text-white cursor-pointer disabled:opacity-50"
                >
                  {rotateSecretMutation.isPending ? 'Rotating...' : 'Confirm Rotate'}
                </button>
              </div>
            </div>
          )}
        </div>
      </form>
    </div>
  );
}
