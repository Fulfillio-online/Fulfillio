'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, RefreshCw } from 'lucide-react';
import { merchantQueryKeys } from '@/lib/query-client';
import { merchantApi } from '../../../api';

interface WebhookDeliveryLogsSectionProps {
  merchantCode: string;
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function WebhookDeliveryLogsSection({
  merchantCode,
}: WebhookDeliveryLogsSectionProps) {
  const logsQuery = useQuery({
    queryKey: merchantQueryKeys.webhookLogs(merchantCode),
    queryFn: () => merchantApi.getWebhookLogs(merchantCode, 25),
    enabled: Boolean(merchantCode),
  });

  const logs = logsQuery.data ?? [];

  return (
    <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 overflow-hidden shadow-sm">
      <div className="p-4 border-b border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-bold text-navy-900 dark:text-slate-200">
            Recent Webhook Event Deliveries
          </h3>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500">Auto-retries on HTTP 5xx errors</span>
          <button
            type="button"
            onClick={() => logsQuery.refetch()}
            disabled={!merchantCode || logsQuery.isFetching}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 disabled:opacity-50 border border-slate-200 dark:border-white/10 px-2.5 py-1 text-xs font-semibold text-navy-900 dark:text-slate-200 transition-colors cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${logsQuery.isFetching ? 'animate-spin' : ''}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="bg-slate-100 dark:bg-navy-800/80 text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-200/80 dark:border-white/10">
            <tr>
              <th className="p-3.5">Event Type</th>
              <th className="p-3.5">Endpoint &amp; Summary / Error</th>
              <th className="p-3.5 text-center">HTTP Status / Attempts</th>
              <th className="p-3.5 text-right">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {logsQuery.isLoading ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-slate-500 dark:text-slate-400">
                  Loading webhook delivery logs...
                </td>
              </tr>
            ) : logsQuery.isError ? (
              <tr>
                <td colSpan={4} className="p-6 text-center text-rose-500">
                  {(logsQuery.error as Error)?.message || 'Failed to load webhook delivery logs.'}
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-slate-500 dark:text-slate-400">
                  No webhook deliveries recorded yet
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr
                  key={log.id}
                  className="hover:bg-slate-100/70 dark:hover:bg-navy-800/40 transition-colors"
                >
                  <td className="p-3.5 font-mono font-bold text-indigo-500 dark:text-indigo-400 align-top">
                    {log.event}
                  </td>
                  <td className="p-3.5 align-top max-w-md">
                    <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate">
                      {log.endpointUrl}
                    </div>
                    {log.isSuccess ? (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {log.responseBody?.trim() || 'Delivered successfully'}
                      </div>
                    ) : (
                      <div className="text-[11px] text-rose-500 dark:text-rose-400 truncate mt-0.5">
                        {log.failedReason || log.responseBody || 'Webhook delivery failed'}
                      </div>
                    )}
                  </td>
                  <td className="p-3.5 text-center align-top">
                    <div className="inline-flex flex-col items-center gap-1">
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold border ${
                          log.isSuccess
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                            : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                        }`}
                      >
                        {log.statusCode ?? (log.isSuccess ? 200 : 'ERR')}{' '}
                        {log.isSuccess ? 'OK' : 'FAILED'}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {log.attempts} {log.attempts === 1 ? 'attempt' : 'attempts'}
                        {log.nextRetryAt ? ` • Retry ${formatTimestamp(log.nextRetryAt)}` : ''}
                      </span>
                    </div>
                  </td>
                  <td className="p-3.5 text-right text-slate-500 dark:text-slate-400 align-top whitespace-nowrap">
                    {formatTimestamp(log.createdAt)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
