'use client';

import React, { useEffect, useState } from 'react';
import { Feather, Printer, RotateCcw, Sparkles } from 'lucide-react';
import { Modal } from '@/components/admin/AdminModal';
import {
  CUSTOMER_NOTE_FONT_STACKS,
  CUSTOMER_NOTE_THEMES,
  CustomerNoteCard,
  CustomerNoteFont,
  CustomerNotePrintOptions,
  CustomerNoteTheme,
} from '@/features/shared/thermal-print/CustomerNoteCard';
import { WarehousePipelineOrder } from '../../types';

interface CustomerNotePrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: WarehousePipelineOrder | null;
  onPrintNote: (order: WarehousePipelineOrder, options: CustomerNotePrintOptions) => void;
}

const FONT_KEYS: CustomerNoteFont[] = ['signature', 'natural', 'calligraphy'];
const THEME_KEYS: CustomerNoteTheme[] = ['botanical', 'editorial', 'thermal'];

export function CustomerNotePrintModal({
  isOpen,
  onClose,
  order,
  onPrintNote,
}: CustomerNotePrintModalProps) {
  const [noteText, setNoteText] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [showRecipient, setShowRecipient] = useState(true);
  const [senderName, setSenderName] = useState('');
  const [showSender, setShowSender] = useState(true);
  const [showOrderRef, setShowOrderRef] = useState(true);
  const [theme, setTheme] = useState<CustomerNoteTheme>('botanical');
  const [font, setFont] = useState<CustomerNoteFont>('signature');

  useEffect(() => {
    if (!order || !isOpen) return;
    setNoteText((order.notes || '').trim());
    setRecipientName(order.customerName || '');
    setShowRecipient(Boolean(order.customerName));
    setSenderName(order.resellerName || order.merchantName || '');
    setShowSender(true);
    setShowOrderRef(true);
  }, [order, isOpen]);

  if (!order) return null;

  const originalNote = (order.notes || '').trim();
  const canPrint = noteText.trim().length > 0;
  const orderDate = order.createdAtIso
    ? new Date(order.createdAtIso).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : undefined;

  const handlePrint = () => {
    if (!canPrint) return;
    onPrintNote(order, {
      noteText: noteText.trim(),
      recipientName: recipientName.trim(),
      showRecipient,
      senderName: senderName.trim(),
      showSender,
      showOrderRef,
      theme,
      font,
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Customer Handwritten Note · ${order.id}`}
      subtitle="Separate 4x6&quot; handwritten note card to include inside the parcel during packing"
      size="xl"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        {/* LEFT: Note Editor & Styling Controls */}
        <div className="lg:col-span-6 space-y-4">
          {/* Customer Note Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="customer-note-textarea"
                className="font-bold text-navy-900 dark:text-white flex items-center gap-1.5"
              >
                <Feather className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                <span>Customer&apos;s Note Message</span>
              </label>
              <div className="flex items-center gap-2">
                {originalNote && noteText.trim() !== originalNote && (
                  <button
                    type="button"
                    onClick={() => setNoteText(originalNote)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset to order note
                  </button>
                )}
                <span className="font-mono text-[11px] text-slate-400">
                  {noteText.length}/360
                </span>
              </div>
            </div>

            <textarea
              id="customer-note-textarea"
              rows={4}
              maxLength={360}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Write or paste the customer's personal gift note here (supports English & বাংলা)..."
              className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-xs sm:text-sm text-navy-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-orange-500 resize-none leading-relaxed"
            />
            {!originalNote && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                No note was attached to this order yet — you can type the customer&apos;s note above to print a custom card.
              </p>
            )}
          </div>

          {/* Handwriting Style Selector */}
          <div className="space-y-1.5">
            <span className="block font-bold text-navy-900 dark:text-white">
              Handwriting Style
            </span>
            <div className="grid grid-cols-3 gap-2">
              {FONT_KEYS.map((key) => {
                const spec = CUSTOMER_NOTE_FONT_STACKS[key];
                const isActive = font === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFont(key)}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      isActive
                        ? 'bg-orange-500/10 border-orange-500 text-navy-900 dark:text-white shadow-xs'
                        : 'bg-white dark:bg-navy-950 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-orange-500/40'
                    }`}
                  >
                    <div
                      className="text-base leading-tight text-navy-900 dark:text-white truncate"
                      style={{ fontFamily: spec.family }}
                    >
                      With love
                    </div>
                    <div className="text-[11px] font-bold mt-1 truncate">
                      {spec.label}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {spec.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Card Design Theme Selector */}
          <div className="space-y-1.5">
            <span className="block font-bold text-navy-900 dark:text-white">
              Card Design Theme
            </span>
            <div className="grid grid-cols-3 gap-2">
              {THEME_KEYS.map((key) => {
                const spec = CUSTOMER_NOTE_THEMES[key];
                const isActive = theme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTheme(key)}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      isActive
                        ? 'bg-orange-500/10 border-orange-500 text-navy-900 dark:text-white shadow-xs'
                        : 'bg-white dark:bg-navy-950 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-orange-500/40'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      <span
                        className="w-3.5 h-3.5 rounded-full border shrink-0"
                        style={{
                          backgroundColor:
                            key === 'botanical'
                              ? '#FFFDF7'
                              : key === 'editorial'
                              ? '#FFFFFF'
                              : '#000000',
                          borderColor:
                            key === 'botanical'
                              ? '#C7A27C'
                              : key === 'editorial'
                              ? '#334155'
                              : '#000000',
                        }}
                      />
                      <span className="text-[11px] font-bold truncate">{spec.label}</span>
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                      {spec.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Salutation & Sign-off Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showRecipient}
                  onChange={(e) => setShowRecipient(e.target.checked)}
                  className="rounded border-slate-300 dark:border-white/20 text-orange-600 cursor-pointer"
                />
                <span>Include &ldquo;Dear ...&rdquo;</span>
              </label>
              <input
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                disabled={!showRecipient}
                placeholder="Recipient name"
                className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-3 py-2 text-xs text-navy-900 dark:text-white disabled:opacity-45 focus:outline-none focus:border-orange-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showSender}
                  onChange={(e) => setShowSender(e.target.checked)}
                  className="rounded border-slate-300 dark:border-white/20 text-orange-600 cursor-pointer"
                />
                <span>Include Sign-off</span>
              </label>
              <input
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                disabled={!showSender}
                placeholder="Sender or store name"
                className="w-full rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 px-3 py-2 text-xs text-navy-900 dark:text-white disabled:opacity-45 focus:outline-none focus:border-orange-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showOrderRef}
                onChange={(e) => setShowOrderRef(e.target.checked)}
                className="rounded border-slate-300 dark:border-white/20 text-orange-600 cursor-pointer"
              />
              <span>Show subtle order reference (#{order.id.replace(/^#/, '')})</span>
            </label>
          </div>

          {/* Print Action Bar */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer transition-colors"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={!canPrint}
              className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold flex items-center gap-2 shadow-lg shadow-orange-600/25 cursor-pointer active:scale-[0.98] transition-all"
            >
              <Printer className="w-4 h-4" />
              <span>Print Customer Note Card</span>
            </button>
          </div>
        </div>

        {/* RIGHT: Live 4x6" Print Preview */}
        <div className="lg:col-span-6 flex flex-col items-center justify-center rounded-2xl bg-slate-100/90 dark:bg-navy-950/90 border border-slate-200/80 dark:border-white/10 p-4">
          <div className="w-full flex items-center justify-between mb-3 px-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Sparkles className="w-3.5 h-3.5 text-orange-500" />
              Live 4×6&quot; Card Preview
            </span>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
              {CUSTOMER_NOTE_THEMES[theme].label}
            </span>
          </div>

          <div className="w-full flex justify-center overflow-x-auto py-1">
            <div className="origin-top scale-[0.82] sm:scale-[0.88] -mb-20 sm:-mb-14">
              <CustomerNoteCard
                orderId={order.id}
                noteText={noteText}
                recipientName={recipientName}
                showRecipient={showRecipient}
                senderName={senderName}
                showSender={showSender}
                storeName={order.resellerName || order.merchantName}
                showOrderRef={showOrderRef}
                orderDate={orderDate}
                theme={theme}
                font={font}
              />
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
