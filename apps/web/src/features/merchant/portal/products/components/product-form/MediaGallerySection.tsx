'use client';

import React from 'react';
import { UploadCloud, Plus, Trash2, Star, Link as LinkIcon } from 'lucide-react';
import { SAMPLE_PRODUCT_PRESETS } from '../../utils/imageCompressor';
import { ImageInputMode } from './types';

interface MediaGallerySectionProps {
  imageUrl: string;
  galleryImages: string[];
  imageInputMode: ImageInputMode;
  onImageInputModeChange: (mode: ImageInputMode) => void;
  urlInput: string;
  onUrlInputChange: (val: string) => void;
  urlError: string | null;
  onClearUrlError: () => void;
  onAddUrlImage: () => void;
  onApplyPreset: (url: string) => void;
  onSetAsMainPhoto: (url: string) => void;
  onRemovePhoto: (url: string) => void;
  onTriggerMainUpload: () => void;
  onTriggerGalleryUpload: () => void;
}

export function MediaGallerySection({
  imageUrl,
  galleryImages,
  imageInputMode,
  onImageInputModeChange,
  urlInput,
  onUrlInputChange,
  urlError,
  onClearUrlError,
  onAddUrlImage,
  onApplyPreset,
  onSetAsMainPhoto,
  onRemovePhoto,
  onTriggerMainUpload,
  onTriggerGalleryUpload,
}: MediaGallerySectionProps) {
  return (
    <section className="bg-white dark:bg-navy-900/90 rounded-2xl border border-slate-200/80 dark:border-white/10 p-6 sm:p-8 shadow-[0_1px_3px_rgba(0,0,0,0.04)] space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-white/5 pb-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Photos &amp; Media Gallery
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            The primary photo appears on packing slips, order tables, and invoice headers.
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-navy-950 rounded-xl border border-slate-200/80 dark:border-white/5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => onImageInputModeChange('UPLOAD')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              imageInputMode === 'UPLOAD'
                ? 'bg-white dark:bg-navy-800 text-orange-600 dark:text-orange-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Upload File
          </button>
          <button
            type="button"
            onClick={() => onImageInputModeChange('URL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              imageInputMode === 'URL'
                ? 'bg-white dark:bg-navy-800 text-orange-600 dark:text-orange-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Image URL
          </button>
          <button
            type="button"
            onClick={() => onImageInputModeChange('PRESET')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              imageInputMode === 'PRESET'
                ? 'bg-white dark:bg-navy-800 text-orange-600 dark:text-orange-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Presets
          </button>
        </div>
      </div>

      {/* URL Input Drawer */}
      {imageInputMode === 'URL' && (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/80 dark:border-white/10 space-y-2">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <LinkIcon className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
              <input
                type="url"
                value={urlInput}
                onChange={(e) => {
                  onUrlInputChange(e.target.value);
                  onClearUrlError();
                }}
                placeholder="https://images.unsplash.com/... or direct image CDN URL"
                className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-xl text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 shadow-xs"
              />
            </div>
            <button
              type="button"
              onClick={onAddUrlImage}
              className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold shadow-xs shrink-0 cursor-pointer"
            >
              Add URL
            </button>
          </div>
          {urlError && <p className="text-xs text-rose-500 font-medium">{urlError}</p>}
        </div>
      )}

      {/* Presets Grid */}
      {imageInputMode === 'PRESET' && (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/80 dark:border-white/10 space-y-3">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Click a sample preset image to populate instantly:
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
            {SAMPLE_PRODUCT_PRESETS.map((preset, pIdx) => (
              <button
                key={pIdx}
                type="button"
                onClick={() => onApplyPreset(preset.url)}
                className="group flex flex-col items-center gap-1.5 p-2 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 hover:border-orange-500 transition-all text-left cursor-pointer"
              >
                <div className="h-16 w-full rounded-lg overflow-hidden bg-slate-100 dark:bg-navy-950 relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={preset.url}
                    alt={preset.name}
                    className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                  />
                </div>
                <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate w-full text-center">
                  {preset.name}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Photos Matrix */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
        {/* Primary Featured Photo */}
        <div className="relative group rounded-2xl bg-slate-50/70 dark:bg-navy-950/50 border-2 border-orange-500/40 p-2.5 flex flex-col justify-between shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-600 text-white text-[10px] font-bold">
              <Star className="h-2.5 w-2.5 fill-current" />
              Primary Photo
            </span>
            {imageUrl && (
              <button
                type="button"
                onClick={() => onRemovePhoto(imageUrl)}
                className="p-1 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-navy-900 transition-colors cursor-pointer"
                title="Remove"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="h-36 rounded-xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 overflow-hidden flex items-center justify-center">
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageUrl} alt="Primary" className="h-full w-full object-cover" />
            ) : (
              <div
                onClick={onTriggerMainUpload}
                className="h-full w-full flex flex-col items-center justify-center text-slate-400 hover:text-orange-500 cursor-pointer transition-colors p-4 text-center"
              >
                <UploadCloud className="h-8 w-8 mb-1.5 opacity-60" />
                <span className="text-xs font-semibold">Upload Photo</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onTriggerMainUpload}
            className="mt-2.5 w-full py-2 px-3 rounded-xl bg-white dark:bg-navy-800 hover:bg-slate-100 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-slate-200 dark:border-white/10 shadow-xs"
          >
            <UploadCloud className="h-3.5 w-3.5 text-orange-500" />
            <span>{imageUrl ? 'Replace' : 'Upload'}</span>
          </button>
        </div>

        {/* Gallery Photos */}
        {galleryImages.map((gUrl, gIdx) => (
          <div
            key={gIdx}
            className="relative group rounded-2xl bg-white dark:bg-navy-900/60 border border-slate-200/80 dark:border-white/10 p-2.5 flex flex-col justify-between hover:border-slate-300 transition-all shadow-xs"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold text-slate-400">
                Photo #{gIdx + 2}
              </span>
              <button
                type="button"
                onClick={() => onRemovePhoto(gUrl)}
                className="p-1 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-navy-900 transition-colors cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="h-36 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200/80 dark:border-white/10 overflow-hidden flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={gUrl} alt={`Gallery ${gIdx + 2}`} className="h-full w-full object-cover" />
            </div>

            <button
              type="button"
              onClick={() => onSetAsMainPhoto(gUrl)}
              className="mt-2.5 w-full py-2 px-3 rounded-xl bg-orange-500/10 hover:bg-orange-500/20 text-orange-600 dark:text-orange-400 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Star className="h-3.5 w-3.5" />
              <span>Set as Main</span>
            </button>
          </div>
        ))}

        {/* Add More Dropzone */}
        {galleryImages.length < 8 && (
          <div
            onClick={onTriggerGalleryUpload}
            className="h-full min-h-[210px] rounded-2xl border-2 border-dashed border-slate-200 dark:border-white/10 hover:border-orange-500 bg-slate-50/50 dark:bg-navy-950/40 hover:bg-orange-50/20 flex flex-col items-center justify-center text-slate-400 hover:text-orange-600 cursor-pointer transition-all p-4 text-center group"
          >
            <div className="h-10 w-10 rounded-full bg-slate-100 dark:bg-navy-900 group-hover:bg-orange-500/10 flex items-center justify-center mb-2 transition-colors">
              <Plus className="h-5 w-5 group-hover:text-orange-500" />
            </div>
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 group-hover:text-orange-600">
              Add Photo
            </span>
            <span className="text-[11px] text-slate-400 mt-0.5">
              Angles &amp; details
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
