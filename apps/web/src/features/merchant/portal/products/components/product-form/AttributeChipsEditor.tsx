'use client';

import React from 'react';

interface AttributeChipsEditorProps {
  title: string;
  items: string[];
  inputValue: string;
  placeholder: string;
  onInputChange: (val: string) => void;
  onAdd: () => void;
  onRemove: (item: string) => void;
}

export function AttributeChipsEditor({
  title,
  items,
  inputValue,
  placeholder,
  onInputChange,
  onAdd,
  onRemove,
}: AttributeChipsEditorProps) {
  return (
    <div className="space-y-4 pt-2">
      <span className="text-xs font-bold text-slate-900 dark:text-white block">
        {title}
      </span>
      <div className="flex items-center gap-2 flex-wrap">
        {items.map((item) => (
          <span
            key={item}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-mono font-bold text-slate-800 dark:text-slate-200"
          >
            <span>{item}</span>
            <button
              type="button"
              onClick={() => onRemove(item)}
              className="text-slate-400 hover:text-rose-500 ml-1 cursor-pointer"
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2 max-w-xs">
        <input
          type="text"
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-xl text-xs font-medium focus:outline-none focus:border-orange-500"
        />
        <button
          type="button"
          onClick={onAdd}
          className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
        >
          Add
        </button>
      </div>
    </div>
  );
}
