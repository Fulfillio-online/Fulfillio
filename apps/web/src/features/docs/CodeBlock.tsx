'use client';

import React, { useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import { CodeLang } from './types';

interface CodeBlockProps {
  code: string;
  label?: string;
  language?: string;
  languages?: { id: CodeLang; label: string }[];
  activeLang?: CodeLang;
  onChangeLang?: (lang: CodeLang) => void;
  maxHeight?: string;
}

export function CodeBlock({
  code,
  label,
  language = 'json',
  languages,
  activeLang,
  onChangeLang,
  maxHeight = 'max-h-[420px]',
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-navy-800/10 dark:border-white/10 bg-[#0B172A] text-slate-100 shadow-lg">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#081120] px-3.5 py-2.5">
        <div className="flex items-center gap-2 overflow-x-auto">
          {languages && activeLang && onChangeLang ? (
            <div className="flex items-center gap-1">
              {languages.map((lang) => {
                const isActive = lang.id === activeLang;
                return (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => onChangeLang(lang.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/30'
                        : 'text-slate-400 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    {lang.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
              <Terminal className="h-3.5 w-3.5 text-orange-400" />
              <span>{label || language.toUpperCase()}</span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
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
      </div>

      <pre className={`${maxHeight} overflow-auto p-4 text-[12.5px] leading-relaxed font-mono text-slate-100`}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
