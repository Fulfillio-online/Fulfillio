'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ShieldCheck,
  Plus,
  Eye,
  EyeOff,
  Copy,
  Check,
  RefreshCw,
  Ban,
  Trash2,
  Info,
  AlertTriangle,
} from 'lucide-react';
import { merchantQueryKeys } from '@/lib/query-client';
import { merchantApi } from '../../../api';
import type { MerchantApiKeyDto, MerchantApiKeyStatus } from '../../../types';

interface ProductionApiKeysSectionProps {
  merchantCode: string;
  onTriggerToast: (msg: string) => void;
}

type ExpiryOption = '' | '30' | '90' | '365';

function formatDate(value?: string | null, emptyLabel = 'Never'): string {
  if (!value) return emptyLabel;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return emptyLabel;
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getStatusBadge(status: MerchantApiKeyStatus) {
  switch (status) {
    case 'ACTIVE':
      return {
        label: 'Active',
        className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
      };
    case 'REVOKED':
      return {
        label: 'Revoked',
        className: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30',
      };
    case 'EXPIRED':
      return {
        label: 'Expired',
        className: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30',
      };
  }
}

export function ProductionApiKeysSection({
  merchantCode,
  onTriggerToast,
}: ProductionApiKeysSectionProps) {
  const queryClient = useQueryClient();
  const [keyName, setKeyName] = useState('');
  const [expiryDays, setExpiryDays] = useState<ExpiryOption>('');
  const [revealedKeys, setRevealedKeys] = useState<Record<string, string>>({});
  const [visibleKeyIds, setVisibleKeyIds] = useState<Record<string, boolean>>({});
  const [revealingKeyId, setRevealingKeyId] = useState<string | null>(null);
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    keyId: string;
    action: 'rotate' | 'revoke' | 'delete';
  } | null>(null);

  useEffect(() => {
    setRevealedKeys({});
    setVisibleKeyIds({});
    setRevealingKeyId(null);
    setCopiedKeyId(null);
    setPendingConfirm(null);
  }, [merchantCode]);

  const apiKeysQuery = useQuery({
    queryKey: merchantQueryKeys.apiKeys(merchantCode),
    queryFn: () => merchantApi.getApiKeys(merchantCode),
    enabled: Boolean(merchantCode),
  });

  const invalidateApiKeys = () =>
    queryClient.invalidateQueries({ queryKey: merchantQueryKeys.apiKeys(merchantCode) });

  const createMutation = useMutation({
    mutationFn: () =>
      merchantApi.createApiKey(
        {
          name: keyName.trim() || undefined,
          expiresInDays: expiryDays ? (Number(expiryDays) as 30 | 90 | 365) : null,
        },
        merchantCode
      ),
    onSuccess: async (created) => {
      if (created?.id && created?.apiKey) {
        setRevealedKeys((prev) => ({ ...prev, [created.id]: created.apiKey }));
        setVisibleKeyIds((prev) => ({ ...prev, [created.id]: true }));
      }
      setKeyName('');
      await invalidateApiKeys();
      onTriggerToast(created?.note || 'New production API key created and ready to copy.');
    },
    onError: (err: Error) => {
      onTriggerToast(err?.message || 'Failed to create API key.');
    },
  });

  const rotateMutation = useMutation({
    mutationFn: (keyId: string) => merchantApi.rotateApiKey(keyId, merchantCode),
    onSuccess: async (rotated) => {
      if (rotated?.id && rotated?.apiKey) {
        setRevealedKeys((prev) => ({ ...prev, [rotated.id]: rotated.apiKey }));
        setVisibleKeyIds((prev) => ({ ...prev, [rotated.id]: true }));
      }
      setPendingConfirm(null);
      await invalidateApiKeys();
      onTriggerToast('API key rotated! Previous key has been invalidated immediately.');
    },
    onError: (err: Error) => {
      onTriggerToast(err?.message || 'Failed to rotate API key.');
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (keyId: string) => merchantApi.revokeApiKey(keyId, merchantCode),
    onSuccess: async (_revoked, keyId) => {
      setRevealedKeys((prev) => {
        const next = { ...prev };
        delete next[keyId];
        return next;
      });
      setVisibleKeyIds((prev) => {
        const next = { ...prev };
        delete next[keyId];
        return next;
      });
      setPendingConfirm(null);
      await invalidateApiKeys();
      onTriggerToast('API key revoked.');
    },
    onError: (err: Error) => {
      onTriggerToast(err?.message || 'Failed to revoke API key.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (keyId: string) => merchantApi.deleteApiKey(keyId, merchantCode),
    onSuccess: async (_res, keyId) => {
      setRevealedKeys((prev) => {
        const next = { ...prev };
        delete next[keyId];
        return next;
      });
      setVisibleKeyIds((prev) => {
        const next = { ...prev };
        delete next[keyId];
        return next;
      });
      setPendingConfirm(null);
      await invalidateApiKeys();
      onTriggerToast('API key deleted.');
    },
    onError: (err: Error) => {
      onTriggerToast(err?.message || 'Failed to delete API key.');
    },
  });

  const resolveRawKey = async (keyItem: MerchantApiKeyDto): Promise<string | null> => {
    if (revealedKeys[keyItem.id]) {
      return revealedKeys[keyItem.id];
    }
    setRevealingKeyId(keyItem.id);
    try {
      const res = await merchantApi.revealApiKey(keyItem.id, merchantCode);
      if (!res?.apiKey) {
        onTriggerToast('Secret value is not available for this key.');
        return null;
      }
      setRevealedKeys((prev) => ({ ...prev, [keyItem.id]: res.apiKey }));
      return res.apiKey;
    } catch (err: any) {
      onTriggerToast(err?.message || 'Unable to reveal API key.');
      return null;
    } finally {
      setRevealingKeyId(null);
    }
  };

  const handleToggleReveal = async (keyItem: MerchantApiKeyDto) => {
    if (keyItem.status === 'REVOKED') return;
    if (visibleKeyIds[keyItem.id]) {
      setVisibleKeyIds((prev) => ({ ...prev, [keyItem.id]: false }));
      return;
    }
    const raw = await resolveRawKey(keyItem);
    if (raw) {
      setVisibleKeyIds((prev) => ({ ...prev, [keyItem.id]: true }));
    }
  };

  const handleCopyKey = async (keyItem: MerchantApiKeyDto) => {
    if (keyItem.status === 'REVOKED') return;
    const raw = await resolveRawKey(keyItem);
    if (!raw) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(raw);
      setCopiedKeyId(keyItem.id);
      setTimeout(() => {
        setCopiedKeyId((cur) => (cur === keyItem.id ? null : cur));
      }, 2000);
      onTriggerToast('API Key copied to clipboard!');
    }
  };

  const data = apiKeysQuery.data;
  const items = data?.items ?? [];
  const activeCount = data?.activeCount ?? 0;
  const maxActiveKeys = data?.maxActiveKeys ?? 10;
  const legacyKeyActive = Boolean(data?.legacyKeyActive);
  const atKeyLimit = activeCount >= maxActiveKeys;
  const isMutatingRow =
    rotateMutation.isPending || revokeMutation.isPending || deleteMutation.isPending;

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!merchantCode || atKeyLimit || createMutation.isPending) return;
    createMutation.mutate();
  };

  return (
    <div className="p-5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 space-y-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <h3 className="font-bold text-sm text-navy-900 dark:text-slate-200">
            Production REST API Keys
          </h3>
        </div>
        <span
          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
            atKeyLimit
              ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
              : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
          }`}
        >
          {activeCount} / {maxActiveKeys} Active
        </span>
      </div>

      {/* Creation Form */}
      <form onSubmit={handleCreateSubmit} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={keyName}
          onChange={(e) => setKeyName(e.target.value)}
          placeholder="e.g. WooCommerce Store (optional)"
          maxLength={80}
          className="flex-1 px-3.5 py-2 bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-navy-900 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-orange-500"
        />
        <select
          value={expiryDays}
          onChange={(e) => setExpiryDays(e.target.value as ExpiryOption)}
          aria-label="API Key Expiration"
          className="px-3 py-2 bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-navy-900 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-orange-500"
        >
          <option value="">Expires: Never</option>
          <option value="30">Expires: 30 Days</option>
          <option value="90">Expires: 90 Days</option>
          <option value="365">Expires: 1 Year</option>
        </select>
        <button
          type="submit"
          disabled={!merchantCode || atKeyLimit || createMutation.isPending}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white transition-colors shrink-0 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{createMutation.isPending ? 'Creating...' : 'Create API Key'}</span>
        </button>
      </form>

      {atKeyLimit && (
        <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
          Maximum active API key limit reached ({maxActiveKeys}). Revoke or delete an existing key to create a new one.
        </p>
      )}

      {legacyKeyActive && (
        <div className="flex items-start gap-2 rounded-lg border border-indigo-500/20 bg-indigo-500/5 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
          <Info className="h-4 w-4 text-indigo-400 shrink-0 mt-0.5" />
          <span>
            A legacy single-merchant API key is still active on your account. Create a named key above and update your storefront integration to phase out the legacy credential.
          </span>
        </div>
      )}

      {/* Saved Keys List */}
      {apiKeysQuery.isLoading ? (
        <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Loading API keys...
        </div>
      ) : apiKeysQuery.isError ? (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">
          {(apiKeysQuery.error as Error)?.message || 'Failed to load API keys.'}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 dark:border-white/10 py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          No API keys created yet. Create a key above to authenticate WooCommerce, Shopify, or REST API calls.
        </div>
      ) : (
        <div className="divide-y divide-slate-200/70 dark:divide-white/10 rounded-lg border border-slate-200/80 dark:border-white/10 overflow-hidden">
          {items.map((item) => {
            const badge = getStatusBadge(item.status);
            const isRevoked = item.status === 'REVOKED';
            const isActive = item.status === 'ACTIVE';
            const isVisible = Boolean(visibleKeyIds[item.id] && revealedKeys[item.id]);
            const displayKey = isVisible ? revealedKeys[item.id] : item.maskedKey;
            const isConfirmingThis = pendingConfirm?.keyId === item.id;

            return (
              <div
                key={item.id}
                className="p-3.5 bg-slate-50/50 dark:bg-navy-800/30 hover:bg-slate-100/70 dark:hover:bg-navy-800/60 transition-colors space-y-2.5"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-xs text-navy-900 dark:text-white truncate">
                        {item.name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div className="font-mono text-xs text-emerald-600 dark:text-emerald-400 break-all">
                      {displayKey}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Created: {formatDate(item.createdAt, '—')}</span>
                      <span>Expires: {formatDate(item.expiresAt, 'Never')}</span>
                      <span>Last Used: {formatDate(item.lastUsedAt, 'Never used')}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleReveal(item)}
                      disabled={isRevoked || revealingKeyId === item.id}
                      title={isVisible ? 'Hide key' : 'Show key'}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-navy-800 hover:bg-slate-100 dark:hover:bg-navy-700 disabled:opacity-40 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                    >
                      {isVisible ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {revealingKeyId === item.id ? 'Loading...' : isVisible ? 'Hide' : 'Show'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyKey(item)}
                      disabled={isRevoked || revealingKeyId === item.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-navy-800 hover:bg-slate-100 dark:hover:bg-navy-700 disabled:opacity-40 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                    >
                      {copiedKeyId === item.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedKeyId === item.id ? 'Copied' : 'Copy'}</span>
                    </button>

                    {isActive && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingConfirm({ keyId: item.id, action: 'rotate' })
                          }
                          disabled={isMutatingRow}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-navy-800 hover:bg-slate-100 dark:hover:bg-navy-700 disabled:opacity-40 border border-slate-200 dark:border-white/10 text-indigo-600 dark:text-indigo-300 transition-colors cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Rotate</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setPendingConfirm({ keyId: item.id, action: 'revoke' })
                          }
                          disabled={isMutatingRow}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-navy-800 hover:bg-amber-500/10 disabled:opacity-40 border border-slate-200 dark:border-white/10 text-amber-600 dark:text-amber-400 transition-colors cursor-pointer"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span>Revoke</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setPendingConfirm({ keyId: item.id, action: 'delete' })
                      }
                      disabled={isMutatingRow}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-navy-800 hover:bg-rose-500/10 disabled:opacity-40 border border-slate-200 dark:border-white/10 text-rose-600 dark:text-rose-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {isConfirmingThis && pendingConfirm && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
                    <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {pendingConfirm.action === 'rotate' &&
                          'Rotating generates a new secret immediately. The old key will stop working right away.'}
                        {pendingConfirm.action === 'revoke' &&
                          'Revoking disables this API key immediately. It cannot be reactivated.'}
                        {pendingConfirm.action === 'delete' &&
                          'Permanently delete this API key record? Any integration using it will fail immediately.'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingConfirm(null)}
                        disabled={isMutatingRow}
                        className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white dark:bg-navy-800 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isMutatingRow}
                        onClick={() => {
                          if (pendingConfirm.action === 'rotate') {
                            rotateMutation.mutate(item.id);
                          } else if (pendingConfirm.action === 'revoke') {
                            revokeMutation.mutate(item.id);
                          } else {
                            deleteMutation.mutate(item.id);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold text-white cursor-pointer disabled:opacity-50 ${
                          pendingConfirm.action === 'rotate'
                            ? 'bg-orange-600 hover:bg-orange-500'
                            : 'bg-rose-600 hover:bg-rose-500'
                        }`}
                      >
                        {isMutatingRow
                          ? 'Processing...'
                          : pendingConfirm.action === 'rotate'
                            ? 'Confirm Rotate'
                            : pendingConfirm.action === 'revoke'
                              ? 'Confirm Revoke'
                              : 'Confirm Delete'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        API keys authenticate storefront REST API requests via <code className="font-mono">x-api-key</code>. Payout withdrawals and webhook edits require a Bearer JWT session.
      </p>
    </div>
  );
}
