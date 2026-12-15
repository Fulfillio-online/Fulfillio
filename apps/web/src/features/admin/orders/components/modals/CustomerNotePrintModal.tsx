'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Feather,
  ImagePlus,
  Palette,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Modal } from '@/components/admin/AdminModal';
import {
  CUSTOMER_NOTE_FONT_STACKS,
  CustomerNoteCard,
  CustomerNoteFont,
  CustomerNotePrintOptions,
} from '@/features/shared/thermal-print/CustomerNoteCard';
import {
  CustomerNoteBorderStyle,
  CustomerNoteDesignPreset,
  useCustomerNoteDesigns,
} from '@/features/shared/thermal-print/customerNoteDesigns';
import { WarehousePipelineOrder } from '../../types';

interface CustomerNotePrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: WarehousePipelineOrder | null;
  onPrintNote: (order: WarehousePipelineOrder, options: CustomerNotePrintOptions) => void;
}

const FONT_KEYS: CustomerNoteFont[] = ['signature', 'natural', 'calligraphy'];

const BORDER_STYLES: Array<{ value: CustomerNoteBorderStyle; label: string }> = [
  { value: 'botanical', label: 'Botanical Flourish' },
  { value: 'editorial', label: 'Editorial Ticks' },
  { value: 'thermal', label: 'Thermal Dashed' },
  { value: 'double', label: 'Classic Double' },
  { value: 'minimal', label: 'Clean Minimal' },
];

const COLOR_PRESETS: Array<{
  label: string;
  bgColor: string;
  outerBorderColor: string;
  innerBorderColor: string;
  accentColor: string;
  textColor: string;
  mutedColor: string;
  sealBgColor: string;
}> = [
  {
    label: 'Ivory Gold',
    bgColor: '#FFFDF7',
    outerBorderColor: '#C7A27C',
    innerBorderColor: '#DEC4A5',
    accentColor: '#A67346',
    textColor: '#231B15',
    mutedColor: '#7B6756',
    sealBgColor: '#F6ECE0',
  },
  {
    label: 'Blush Rose',
    bgColor: '#FFF7F8',
    outerBorderColor: '#D98A9B',
    innerBorderColor: '#F0C4CE',
    accentColor: '#B85D72',
    textColor: '#3A1F28',
    mutedColor: '#8B5E6C',
    sealBgColor: '#FDECEF',
  },
  {
    label: 'Sage Botanical',
    bgColor: '#F7FAF7',
    outerBorderColor: '#7C9A82',
    innerBorderColor: '#BDD0C0',
    accentColor: '#4F7056',
    textColor: '#1E2D22',
    mutedColor: '#5B7260',
    sealBgColor: '#E9F2EA',
  },
  {
    label: 'Royal Navy',
    bgColor: '#F8FAFC',
    outerBorderColor: '#1E3A5F',
    innerBorderColor: '#94A3B8',
    accentColor: '#1E40AF',
    textColor: '#0F172A',
    mutedColor: '#475569',
    sealBgColor: '#EFF6FF',
  },
  {
    label: 'Thermal B&W',
    bgColor: '#FFFFFF',
    outerBorderColor: '#000000',
    innerBorderColor: '#000000',
    accentColor: '#000000',
    textColor: '#000000',
    mutedColor: '#111111',
    sealBgColor: '#FFFFFF',
  },
];

const INITIAL_DRAFT: Omit<CustomerNoteDesignPreset, 'id' | 'isCustom'> = {
  name: '',
  subtitle: 'Custom note card design',
  font: 'signature',
  borderStyle: 'botanical',
  eyebrowText: 'With Love & Care',
  headingText: 'A Note For You',
  signoffLabel: 'Warmly,',
  bgColor: '#FFF7F8',
  outerBorderColor: '#D98A9B',
  innerBorderColor: '#F0C4CE',
  accentColor: '#B85D72',
  textColor: '#3A1F28',
  mutedColor: '#8B5E6C',
  sealBgColor: '#FDECEF',
  backgroundImageUrl: undefined,
  showRecipient: true,
  showSender: true,
  showOrderRef: true,
};

export function CustomerNotePrintModal({
  isOpen,
  onClose,
  order,
  onPrintNote,
}: CustomerNotePrintModalProps) {
  const { designs, activeDesignId, activeDesign, selectDesign, addDesign, removeDesign } =
    useCustomerNoteDesigns();

  const [isCreatingDesign, setIsCreatingDesign] = useState(false);
  const [draft, setDraft] = useState<Omit<CustomerNoteDesignPreset, 'id' | 'isCustom'>>(
    INITIAL_DRAFT
  );
  const [draftError, setDraftError] = useState<string | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement>(null);

  const previewDesign: CustomerNoteDesignPreset = useMemo(() => {
    if (isCreatingDesign) {
      return {
        ...draft,
        id: 'draft-preview',
        name: draft.name.trim() || 'New Custom Design',
        isCustom: true,
      };
    }
    return activeDesign;
  }, [isCreatingDesign, draft, activeDesign]);

  const noteText = (order?.personalNote || '').trim();
  const hasOrderNote = Boolean(order && noteText.length > 0);
  const previewNoteText =
    noteText || 'Wishing you joy and warmth with this special package. Thank you for ordering!';
  const previewOrderId = order?.id || 'ORD-SAMPLE';
  const previewRecipient = order?.customerName || 'Ayesha Rahman';
  const previewSender = order?.resellerName || order?.merchantName || 'Your Store Name';
  const previewOrderDate = order?.createdAtIso
    ? new Date(order.createdAtIso).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : undefined;

  const handleClose = () => {
    setIsCreatingDesign(false);
    setDraftError(null);
    onClose();
  };

  const handleStartCreate = () => {
    setDraft(INITIAL_DRAFT);
    setDraftError(null);
    setIsCreatingDesign(true);
  };

  const handleUploadBgImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      setDraftError('Background image should be under 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraft((prev) => ({ ...prev, backgroundImageUrl: reader.result as string }));
        setDraftError(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveCustomDesign = () => {
    const cleanName = draft.name.trim();
    if (!cleanName) {
      setDraftError('Please enter a design name.');
      return;
    }
    addDesign(
      {
        ...draft,
        name: cleanName,
        subtitle:
          draft.subtitle.trim() ||
          `${CUSTOMER_NOTE_FONT_STACKS[draft.font].label} · Custom`,
      },
      true
    );
    setIsCreatingDesign(false);
    setDraftError(null);
  };

  const handleReprintOrderNote = () => {
    if (!order || !hasOrderNote) return;
    onPrintNote(order, {
      noteText,
      recipientName: order.customerName || '',
      showRecipient: activeDesign.showRecipient && Boolean(order.customerName),
      senderName: order.resellerName || order.merchantName || '',
      showSender: activeDesign.showSender,
      showOrderRef: activeDesign.showOrderRef,
      theme: activeDesign.baseTheme || 'botanical',
      font: activeDesign.font,
      design: activeDesign,
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={
        order
          ? `Personal Note Print & Design · ${order.id}`
          : 'Customer Personal Note Card Designs'
      }
      subtitle="Print 4x6&quot; personal note cards separately from thermal memos — choose or add a custom card design"
      size="xl"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        {/* LEFT: Separate Print Info + Design Picker / Add Custom Design */}
        <div className="lg:col-span-6 space-y-4">
          {/* Separate Personal Note Print Info Banner */}
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-500/30 p-3 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold text-emerald-800 dark:text-emerald-200">
                Separate Personal Note Card Printing
              </div>
              <p className="text-[11px] text-emerald-700/90 dark:text-emerald-300/90 leading-relaxed">
                Personal notes print separately from the 4×6&quot; thermal memo so you can place a branded note card inside the parcel using the active design below.
              </p>
            </div>
          </div>

          {!isCreatingDesign ? (
            <>
              {/* Design List Header + Add Design Button */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-navy-900 dark:text-white">
                  <Palette className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                  <span>Active Note Card Design</span>
                </div>
                <button
                  type="button"
                  onClick={handleStartCreate}
                  className="px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer active:scale-95 transition-all"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Custom Design</span>
                </button>
              </div>

              {/* Design Cards Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[300px] overflow-y-auto pr-1">
                {designs.map((design) => {
                  const isActive = design.id === activeDesignId;
                  return (
                    <div
                      key={design.id}
                      onClick={() => selectDesign(design.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          selectDesign(design.id);
                        }
                      }}
                      className={`group relative p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        isActive
                          ? 'bg-orange-500/10 border-orange-500 text-navy-900 dark:text-white shadow-xs'
                          : 'bg-white dark:bg-navy-950 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-orange-500/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center"
                            style={{
                              backgroundColor: design.bgColor,
                              borderColor: design.outerBorderColor,
                            }}
                          >
                            {isActive && (
                              <Check
                                className="w-3 h-3"
                                style={{ color: design.textColor }}
                              />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="font-bold text-xs truncate text-navy-900 dark:text-white">
                              {design.name}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {design.subtitle}
                            </div>
                          </div>
                        </div>

                        {design.isCustom && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeDesign(design.id);
                            }}
                            title="Delete custom design"
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-1.5">
                        <span
                          className="text-sm leading-none truncate"
                          style={{
                            fontFamily: CUSTOMER_NOTE_FONT_STACKS[design.font].family,
                            color: design.textColor === '#000000' ? undefined : design.accentColor,
                          }}
                        >
                          {design.headingText}
                        </span>
                        {isActive && (
                          <span className="text-[9px] uppercase font-extrabold px-1.5 py-0.5 rounded-full bg-orange-600 text-white shrink-0">
                            Default
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Order Note Summary (Read-only, auto-sourced from order) */}
              {order && (
                <div className="rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 p-3 space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Feather className="w-3.5 h-3.5 text-orange-500" />
                      Order Personal Note (Auto-Synced)
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {order.customerName}
                    </span>
                  </div>
                  <p className="text-xs text-navy-900 dark:text-slate-100 leading-relaxed whitespace-pre-line">
                    {hasOrderNote ? noteText : 'No personal note attached to this order.'}
                  </p>
                </div>
              )}

              {/* Footer Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer transition-colors"
                >
                  Done
                </button>
                {hasOrderNote && (
                  <button
                    type="button"
                    onClick={handleReprintOrderNote}
                    className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold flex items-center gap-2 shadow-lg shadow-orange-600/25 cursor-pointer active:scale-[0.98] transition-all"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print Note Card Only</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            /* ADD CUSTOM DESIGN FORM */
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-navy-900 dark:text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-orange-500" />
                  Create Custom Note Design
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsCreatingDesign(false);
                    setDraftError(null);
                  }}
                  className="text-[11px] font-semibold text-slate-500 hover:text-navy-900 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
              </div>

              {draftError && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] font-semibold">
                  {draftError}
                </div>
              )}

              {/* Design Name */}
              <div className="space-y-1">
                <label className="block font-bold text-navy-900 dark:text-white">
                  Design Name *
                </label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => {
                    setDraft((prev) => ({ ...prev, name: e.target.value }));
                    if (draftError) setDraftError(null);
                  }}
                  placeholder="e.g. Eid Gift Edition, Rose Gold Boutique, Brand Minimal"
                  className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-3 py-2 text-xs text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
                />
              </div>

              {/* Quick Color Palettes */}
              <div className="space-y-1.5">
                <span className="block font-bold text-navy-900 dark:text-white">
                  Color Palette
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          bgColor: preset.bgColor,
                          outerBorderColor: preset.outerBorderColor,
                          innerBorderColor: preset.innerBorderColor,
                          accentColor: preset.accentColor,
                          textColor: preset.textColor,
                          mutedColor: preset.mutedColor,
                          sealBgColor: preset.sealBgColor,
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-950 hover:border-orange-500/50 inline-flex items-center gap-1.5 text-[11px] font-semibold text-navy-800 dark:text-slate-200 cursor-pointer"
                    >
                      <span
                        className="w-3 h-3 rounded-full border"
                        style={{
                          backgroundColor: preset.bgColor,
                          borderColor: preset.outerBorderColor,
                        }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <label className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-[11px] font-semibold">
                    <span>Paper</span>
                    <input
                      type="color"
                      value={draft.bgColor}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, bgColor: e.target.value }))
                      }
                      className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-[11px] font-semibold">
                    <span>Border</span>
                    <input
                      type="color"
                      value={draft.outerBorderColor}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          outerBorderColor: e.target.value,
                          innerBorderColor: e.target.value,
                          accentColor: e.target.value,
                        }))
                      }
                      className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-[11px] font-semibold">
                    <span>Ink</span>
                    <input
                      type="color"
                      value={draft.textColor}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          textColor: e.target.value,
                          mutedColor: e.target.value,
                        }))
                      }
                      className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent"
                    />
                  </label>
                </div>
              </div>

              {/* Font & Frame Style */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block font-bold text-navy-900 dark:text-white">
                    Handwriting Style
                  </label>
                  <select
                    value={draft.font}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        font: e.target.value as CustomerNoteFont,
                      }))
                    }
                    className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-3 py-2 text-xs font-semibold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500 cursor-pointer"
                  >
                    {FONT_KEYS.map((key) => (
                      <option key={key} value={key}>
                        {CUSTOMER_NOTE_FONT_STACKS[key].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-navy-900 dark:text-white">
                    Frame / Border Style
                  </label>
                  <select
                    value={draft.borderStyle}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        borderStyle: e.target.value as CustomerNoteBorderStyle,
                      }))
                    }
                    className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-3 py-2 text-xs font-semibold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500 cursor-pointer"
                  >
                    {BORDER_STYLES.map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Header & Sign-off Text */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Top Tagline
                  </label>
                  <input
                    type="text"
                    value={draft.eyebrowText}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, eyebrowText: e.target.value }))
                    }
                    className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Card Heading
                  </label>
                  <input
                    type="text"
                    value={draft.headingText}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, headingText: e.target.value }))
                    }
                    className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Sign-off Label
                  </label>
                  <input
                    type="text"
                    value={draft.signoffLabel}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, signoffLabel: e.target.value }))
                    }
                    className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              {/* Optional Background Artwork Upload + Auto-field toggles */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <input
                    ref={bgFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadBgImage}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => bgFileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-navy-800 dark:text-slate-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-orange-500" />
                    <span>
                      {draft.backgroundImageUrl ? 'Change Artwork' : 'Add Card Background'}
                    </span>
                  </button>
                  {draft.backgroundImageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({ ...prev, backgroundImageUrl: undefined }))
                      }
                      className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.showRecipient}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, showRecipient: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-orange-600 cursor-pointer"
                    />
                    <span>Dear ...</span>
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.showSender}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, showSender: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-orange-600 cursor-pointer"
                    />
                    <span>Store Sign-off</span>
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.showOrderRef}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, showOrderRef: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-orange-600 cursor-pointer"
                    />
                    <span>Order #</span>
                  </label>
                </div>
              </div>

              {/* Save Design Action Bar */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreatingDesign(false);
                    setDraftError(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleSaveCustomDesign}
                  className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold flex items-center gap-1.5 shadow-lg shadow-orange-600/25 cursor-pointer active:scale-[0.98] transition-all"
                >
                  <Check className="w-4 h-4" />
                  <span>Save &amp; Set as Default Design</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT: Live 4x6" Print Preview */}
        <div className="lg:col-span-6 flex flex-col items-center justify-center rounded-2xl bg-slate-100/90 dark:bg-navy-950/90 border border-slate-200/80 dark:border-white/10 p-4">
          <div className="w-full flex items-center justify-between mb-3 px-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Sparkles className="w-3.5 h-3.5 text-orange-500" />
              Live 4×6&quot; Note Card Preview
            </span>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
              {previewDesign.name}
            </span>
          </div>

          <div className="w-full flex justify-center overflow-x-auto py-1">
            <div className="origin-top scale-[0.82] sm:scale-[0.88] -mb-20 sm:-mb-14">
              <CustomerNoteCard
                orderId={previewOrderId}
                noteText={previewNoteText}
                recipientName={previewRecipient}
                showRecipient={previewDesign.showRecipient}
                senderName={previewSender}
                showSender={previewDesign.showSender}
                storeName={previewSender}
                logoUrl={order?.resellerLogo}
                showOrderRef={previewDesign.showOrderRef}
                orderDate={previewOrderDate}
                design={previewDesign}
              />
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
