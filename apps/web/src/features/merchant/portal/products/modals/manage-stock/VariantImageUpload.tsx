'use client';

import React from 'react';
import { X, Upload, Image as ImageIcon } from 'lucide-react';
import { compressImage } from '../../utils/imageCompressor';

interface VariantImageUploadProps {
  imageUrl: string;
  onChange: (url: string) => void;
  onError: (msg: string | null) => void;
}

export function VariantImageUpload({
  imageUrl,
  onChange,
  onError,
}: VariantImageUploadProps) {
  return (
    <div className="pt-2 border-t border-orange-200/70 dark:border-orange-500/20">
      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
        Variant / Color Image (Optional)
      </label>
      <div className="flex items-center gap-3">
        {imageUrl ? (
          <div className="relative h-12 w-12 rounded-lg overflow-hidden border border-orange-300 dark:border-orange-500/40 bg-white shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt="Variant preview"
              className="h-full w-full object-cover"
            />
            <button
              type="button"
              onClick={() => onChange('')}
              className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-rose-600 text-white hover:bg-rose-500"
              title="Remove image"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </div>
        ) : (
          <div className="h-12 w-12 rounded-lg border border-dashed border-slate-300 dark:border-white/15 bg-white dark:bg-navy-900 flex items-center justify-center text-slate-400 shrink-0">
            <ImageIcon className="h-5 w-5 opacity-60" />
          </div>
        )}
        <div className="flex-1">
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-navy-900 hover:bg-slate-50 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-900 dark:text-white cursor-pointer transition-colors">
            <Upload className="h-3.5 w-3.5 text-orange-500" />
            <span>{imageUrl ? 'Change Variant Photo' : 'Upload Variant Photo'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const compressed = await compressImage(file);
                  onChange(compressed);
                } catch {
                  onError('Failed to process variant image.');
                }
              }}
            />
          </label>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
            Upload a photo for this color/variant (auto-compressed for fast sync).
          </p>
        </div>
      </div>
    </div>
  );
}
