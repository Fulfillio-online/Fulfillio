'use client';

import React, { useState } from 'react';
import { Play, Lock, Globe, Info, CheckCircle2, AlertTriangle, Copy, Check } from 'lucide-react';
import { ApiEndpointDoc, CodeLang, HttpMethod } from './types';
import { generateEndpointSnippet } from './docsData';
import { CodeBlock } from './CodeBlock';

const METHOD_STYLES: Record<HttpMethod, string> = {
  GET: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
  POST: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30',
  PUT: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30',
  PATCH: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
  DELETE: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
};

const CODE_LANGUAGES: { id: CodeLang; label: string }[] = [
  { id: 'curl', label: 'cURL' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'php', label: 'PHP' },
  { id: 'python', label: 'Python' },
];

interface EndpointCardProps {
  endpoint: ApiEndpointDoc;
  activeLang: CodeLang;
  onChangeLang: (lang: CodeLang) => void;
  baseUrl: string;
  onOpenPlayground: (endpoint: ApiEndpointDoc) => void;
}

export function EndpointCard({
  endpoint,
  activeLang,
  onChangeLang,
  baseUrl,
  onOpenPlayground,
}: EndpointCardProps) {
  const [responseTab, setResponseTab] = useState<'success' | 'error'>('success');
  const [copiedPath, setCopiedPath] = useState(false);

  const snippet = generateEndpointSnippet(endpoint, activeLang, baseUrl);
  const fullDisplayPath = `/api${endpoint.path}`;

  const handleCopyPath = async () => {
    try {
      await navigator.clipboard.writeText(`${baseUrl}${endpoint.path}`);
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <article
      id={endpoint.id}
      className="scroll-mt-24 rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900/70 p-6 sm:p-7 shadow-sm transition-all"
    >
      {/* Top Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-lg border px-2.5 py-0.5 text-[11px] font-extrabold tracking-wider font-mono select-none ${METHOD_STYLES[endpoint.method]}`}
            >
              {endpoint.method}
            </span>

            <button
              type="button"
              onClick={handleCopyPath}
              title="Copy full endpoint URL"
              className="group inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-navy-950 px-2.5 py-1 text-xs font-mono font-semibold text-navy-900 dark:text-slate-200 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
            >
              <span>{fullDisplayPath}</span>
              {copiedPath ? (
                <Check className="h-3 w-3 text-emerald-500" />
              ) : (
                <Copy className="h-3 w-3 opacity-40 group-hover:opacity-100" />
              )}
            </button>

            {endpoint.auth === 'PUBLIC' ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 select-none">
                <Globe className="h-3 w-3" />
                Public
              </span>
            ) : endpoint.auth === 'JWT' ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 select-none">
                <Lock className="h-3 w-3" />
                Bearer JWT Only
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-navy-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 select-none">
                <Lock className="h-3 w-3 text-orange-500" />
                {endpoint.auth === 'API_KEY' ? 'API Key' : 'API Key / Bearer'}
              </span>
            )}

            {endpoint.badge && (
              <span className="inline-flex items-center rounded-full border border-orange-500/30 bg-orange-500/10 px-2.5 py-0.5 text-[11px] font-bold text-orange-600 dark:text-orange-400 select-none">
                {endpoint.badge}
              </span>
            )}
          </div>

          <h3 className="text-xl font-bold tracking-tight text-navy-900 dark:text-white">
            {endpoint.title}
          </h3>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400 max-w-3xl">
            {endpoint.summary}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenPlayground(endpoint)}
          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-orange-600 hover:bg-orange-500 px-4 py-2 text-xs font-bold text-white shadow-md shadow-orange-500/20 active:scale-95 transition-all cursor-pointer"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          <span>Try it live</span>
        </button>
      </div>

      {/* Main 2-column content: Specs left, Code right on XL */}
      <div className="mt-6 grid gap-6 xl:grid-cols-12">
        {/* Parameters & Notes */}
        <div className="xl:col-span-6 space-y-5">
          {endpoint.params && endpoint.params.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
                Request Parameters
              </h4>
              <div className="overflow-hidden rounded-2xl border border-slate-200/80 dark:border-white/10">
                <div className="divide-y divide-slate-200/70 dark:divide-white/10">
                  {endpoint.params.map((p) => (
                    <div
                      key={`${p.in}-${p.name}`}
                      className="p-3.5 bg-slate-50/60 dark:bg-navy-950/50 hover:bg-white dark:hover:bg-navy-900/80 transition-colors"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="text-xs font-bold font-mono text-navy-900 dark:text-white">
                          {p.name}
                        </code>
                        <span className="rounded bg-slate-200/80 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-600 dark:text-slate-300">
                          {p.type}
                        </span>
                        <span className="rounded bg-slate-100 dark:bg-navy-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                          {p.in}
                        </span>
                        {p.required ? (
                          <span className="text-[10px] font-bold uppercase text-rose-600 dark:text-rose-400">
                            required
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-slate-400">optional</span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {p.description}
                      </p>
                      {p.example && (
                        <p className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          Example: <span className="text-orange-600 dark:text-orange-400">{p.example}</span>
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {endpoint.notes && endpoint.notes.length > 0 && (
            <div className="rounded-2xl border border-orange-500/20 bg-orange-500/5 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-orange-600 dark:text-orange-400">
                <Info className="h-4 w-4 shrink-0" />
                <span>Implementation Notes</span>
              </div>
              <ul className="space-y-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300 list-disc pl-4">
                {endpoint.notes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Request Snippet & Response JSON */}
        <div className="xl:col-span-6 space-y-4">
          <CodeBlock
            code={snippet}
            languages={CODE_LANGUAGES}
            activeLang={activeLang}
            onChangeLang={onChangeLang}
          />

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setResponseTab('success')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  responseTab === 'success'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                    : 'text-slate-500 hover:text-navy-900 dark:hover:text-white'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>200 OK Response</span>
              </button>
              {endpoint.errorExample && (
                <button
                  type="button"
                  onClick={() => setResponseTab('error')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    responseTab === 'error'
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30'
                      : 'text-slate-500 hover:text-navy-900 dark:hover:text-white'
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>
                    {endpoint.errorExample.statusCode
                      ? `${endpoint.errorExample.statusCode} Error Example`
                      : 'Alt / Error Example'}
                  </span>
                </button>
              )}
            </div>

            <CodeBlock
              code={JSON.stringify(
                responseTab === 'error' && endpoint.errorExample
                  ? endpoint.errorExample
                  : endpoint.responseExample,
                null,
                2,
              )}
              label={responseTab === 'error' ? 'Error JSON' : 'Response JSON'}
              maxHeight="max-h-[300px]"
            />
          </div>
        </div>
      </div>
    </article>
  );
}
