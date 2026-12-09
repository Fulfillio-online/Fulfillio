'use client';

import React, { useEffect, useState } from 'react';
import { X, Play, Loader2, CheckCircle2, AlertTriangle, KeyRound, Globe } from 'lucide-react';
import { ApiEndpointDoc } from './types';
import { sanitizeSafeHref } from '@/lib/urlSafety';

interface ApiPlaygroundModalProps {
  endpoint: ApiEndpointDoc | null;
  baseUrl: string;
  apiKey: string;
  bearerToken: string;
  onChangeApiKey: (val: string) => void;
  onChangeBearerToken: (val: string) => void;
  onClose: () => void;
}

export function ApiPlaygroundModal({
  endpoint,
  baseUrl,
  apiKey,
  bearerToken,
  onChangeApiKey,
  onChangeBearerToken,
  onClose,
}: ApiPlaygroundModalProps) {
  const [resolvedPath, setResolvedPath] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [responseStatus, setResponseStatus] = useState<number | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [responseBody, setResponseBody] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!endpoint) return;
    const idExample =
      endpoint.params?.find((p) => p.in === 'path' && p.name === 'id')?.example || 'ord_example_001';
    const path = endpoint.path
      .replace(':id', idExample)
      .replace(':orderId', 'ord_example_001')
      .replace(':phone', '01711223344')
      .replace(':code', 'SF-98451230');
    setResolvedPath(path);
    setBodyText(endpoint.requestBody ? JSON.stringify(endpoint.requestBody, null, 2) : '');
    setSelectedFile(null);
    setResponseStatus(null);
    setLatencyMs(null);
    setResponseBody('');
    setErrorMsg(null);
  }, [endpoint]);

  if (!endpoint) return null;

  const hasBody = ['POST', 'PUT', 'PATCH'].includes(endpoint.method);
  const rawTargetUrl = `${baseUrl.replace(/\/$/, '')}${resolvedPath.startsWith('/') ? resolvedPath : `/${resolvedPath}`}`;
  const isSafeTarget =
    (rawTargetUrl.startsWith('/') && !rawTargetUrl.startsWith('//') && !rawTargetUrl.includes('\\')) ||
    Boolean(sanitizeSafeHref(rawTargetUrl) && /^https?:\/\//i.test(rawTargetUrl));

  const handleRun = async () => {
    setLoading(true);
    setErrorMsg(null);
    setResponseBody('');
    setResponseStatus(null);
    const start = performance.now();

    if (!isSafeTarget) {
      setErrorMsg('Blocked unsafe request URL. Only HTTP(S) or relative /api paths are allowed.');
      setLoading(false);
      return;
    }

    try {
      const useMultipart = Boolean(endpoint.multipartFileField && selectedFile);
      const headers: Record<string, string> = useMultipart
        ? {}
        : {
            'Content-Type': 'application/json',
          };
      if (endpoint.auth === 'JWT') {
        if (bearerToken.trim()) {
          headers['Authorization'] = `Bearer ${bearerToken.trim().replace(/^Bearer\s+/i, '')}`;
        }
      } else if (endpoint.auth === 'API_KEY') {
        if (apiKey.trim()) headers['X-Fulfillio-Api-Key'] = apiKey.trim();
      } else if (endpoint.auth === 'JWT_OR_API_KEY') {
        if (apiKey.trim()) headers['X-Fulfillio-Api-Key'] = apiKey.trim();
        else if (bearerToken.trim()) {
          headers['Authorization'] = `Bearer ${bearerToken.trim().replace(/^Bearer\s+/i, '')}`;
        }
      }

      let requestBodyPayload: BodyInit | undefined;
      if (useMultipart && endpoint.multipartFileField && selectedFile) {
        const formData = new FormData();
        formData.append(endpoint.multipartFileField, selectedFile);
        requestBodyPayload = formData;
      } else if (hasBody && bodyText.trim()) {
        requestBodyPayload = bodyText;
      }

      const res = await fetch(rawTargetUrl, {
        method: endpoint.method,
        headers,
        body: requestBodyPayload,
      });

      const elapsed = Math.round(performance.now() - start);
      setLatencyMs(elapsed);
      setResponseStatus(res.status);

      const text = await res.text();
      try {
        setResponseBody(JSON.stringify(JSON.parse(text), null, 2));
      } catch {
        setResponseBody(text || '(Empty response)');
      }
    } catch (err: any) {
      const elapsed = Math.round(performance.now() - start);
      setLatencyMs(elapsed);
      setErrorMsg(
        err?.message ||
          'Network error or CORS blocked. Make sure your Fulfillio API server is reachable from this browser.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl border border-slate-200 dark:border-white/15 bg-white dark:bg-navy-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/10 bg-white/95 dark:bg-navy-900/95 backdrop-blur px-6 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="rounded-lg bg-orange-500/15 border border-orange-500/30 px-2.5 py-0.5 text-xs font-mono font-extrabold text-orange-600 dark:text-orange-400">
              {endpoint.method}
            </span>
            <h3 className="text-base font-bold text-navy-900 dark:text-white truncate">
              Live API Playground — {endpoint.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close playground"
            className="grid h-9 w-9 place-items-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-navy-900 dark:hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Request Path */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Globe className="h-3.5 w-3.5 text-orange-500" />
              <span>Endpoint Path (Editable)</span>
            </label>
            <div className="flex items-center rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-navy-950 overflow-hidden">
              <span className="px-3 py-2.5 text-xs font-mono text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-navy-800/80 shrink-0">
                {baseUrl}
              </span>
              <input
                type="text"
                value={resolvedPath}
                onChange={(e) => setResolvedPath(e.target.value)}
                className="flex-1 bg-transparent px-3 py-2.5 text-xs font-mono text-navy-900 dark:text-white focus:outline-none"
              />
            </div>
          </div>

          {/* Auth Headers */}
          {endpoint.auth !== 'PUBLIC' && (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                {endpoint.auth !== 'JWT' && (
                  <div className={endpoint.auth === 'API_KEY' ? 'sm:col-span-2' : ''}>
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                      <KeyRound className="h-3.5 w-3.5 text-orange-500" />
                      <span>X-Fulfillio-Api-Key</span>
                    </label>
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => onChangeApiKey(e.target.value)}
                      placeholder="ful_live_..."
                      autoComplete="off"
                      className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-navy-950 px-3.5 py-2 text-xs font-mono text-navy-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                )}
                {endpoint.auth !== 'API_KEY' && (
                  <div className={endpoint.auth === 'JWT' ? 'sm:col-span-2' : ''}>
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                      <KeyRound className="h-3.5 w-3.5 text-indigo-500" />
                      <span>
                        Authorization Bearer JWT {endpoint.auth === 'JWT' ? '(Required)' : '(Optional alternative)'}
                      </span>
                    </label>
                    <input
                      type="password"
                      value={bearerToken}
                      onChange={(e) => onChangeBearerToken(e.target.value)}
                      placeholder="eyJhbGciOi..."
                      autoComplete="off"
                      className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-navy-950 px-3.5 py-2 text-xs font-mono text-navy-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Credentials stay in memory for this tab only and are never saved to storage. Avoid pasting production keys on shared devices.
              </p>
            </div>
          )}

          {/* Optional Multipart File Upload */}
          {endpoint.multipartFileField && (
            <div className="space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Multipart Logo File (field: {endpoint.multipartFileField})
              </label>
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-slate-50/70 dark:bg-navy-950/70 p-3.5">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-orange-500/15 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-orange-600 dark:file:text-orange-400 hover:file:bg-orange-500/25 cursor-pointer"
                />
                {selectedFile && (
                  <button
                    type="button"
                    onClick={() => setSelectedFile(null)}
                    className="text-xs font-semibold text-rose-500 hover:underline cursor-pointer"
                  >
                    Clear file ({selectedFile.name})
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Attach a PNG/JPEG/WEBP/GIF file (max 2 MB) to send as <code className="font-mono">multipart/form-data</code>, or leave empty to send the JSON body (<code className="font-mono">logoUrl</code>) below.
              </p>
            </div>
          )}

          {/* Request Body */}
          {hasBody && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                JSON Request Body
              </label>
              <textarea
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                rows={10}
                spellCheck={false}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-[#0B172A] p-4 font-mono text-xs leading-relaxed text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          )}

          {/* Send Button */}
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Requests are sent directly from your browser to <code className="font-mono">{baseUrl}</code>.
            </p>
            <button
              type="button"
              onClick={handleRun}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-full bg-orange-600 hover:bg-orange-500 disabled:opacity-60 px-6 py-2.5 text-xs font-bold text-white shadow-lg shadow-orange-500/25 active:scale-95 transition-all cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Sending...</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Send Request</span>
                </>
              )}
            </button>
          </div>

          {/* Live Response Output */}
          {(responseStatus !== null || errorMsg) && (
            <div className="space-y-2 pt-2 border-t border-slate-200/80 dark:border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {errorMsg || (responseStatus && responseStatus >= 400) ? (
                    <AlertTriangle className="h-4 w-4 text-rose-500" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  )}
                  <span className="text-xs font-bold text-navy-900 dark:text-white">
                    {errorMsg ? 'Request Failed' : `HTTP ${responseStatus}`}
                  </span>
                </div>
                {latencyMs !== null && (
                  <span className="rounded-full bg-slate-100 dark:bg-navy-800 px-2.5 py-0.5 text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300">
                    {latencyMs} ms
                  </span>
                )}
              </div>

              {errorMsg ? (
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300">
                  {errorMsg}
                </div>
              ) : (
                <pre className="max-h-72 overflow-auto rounded-2xl bg-[#0B172A] p-4 font-mono text-xs leading-relaxed text-emerald-300">
                  <code>{responseBody}</code>
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
