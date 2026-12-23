'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Layers,
  Sparkles,
  CheckCircle2,
  Printer,
  Trash2,
  Upload,
  Image as ImageIcon,
  Copy,
  Check,
  X,
  Pencil,
} from 'lucide-react';
import { MerchantProfileData, ResellerMemo } from '../../types';
import { sanitizeSafeMediaSrc } from '@/lib/urlSafety';
import { UnifiedThermalSticker } from '@/features/shared/thermal-print/UnifiedThermalSticker';

interface PaperSizeSpec {
  id: string;
  label: string;
  shortLabel: string;
  dimensions: string;
  previewClass: string;
  pageCss: string;
  bodyWidthCss: string;
}

const PAPER_SIZE_CONFIG: Record<string, PaperSizeSpec> = {
  THERMAL_4X6: {
    id: 'THERMAL_4X6',
    label: '4x6 Inch Thermal Sticker',
    shortLabel: '4x6 Thermal',
    dimensions: '101.6 × 152.4 mm',
    previewClass: 'max-w-[340px] min-h-[440px] p-5 sm:p-6',
    pageCss: '4in 6in',
    bodyWidthCss: '4in',
  },
  POS_80MM: {
    id: 'POS_80MM',
    label: '80mm POS Slip',
    shortLabel: '80mm POS',
    dimensions: '80 × auto mm',
    previewClass: 'max-w-[250px] p-3.5 text-[11px]',
    pageCss: '80mm auto',
    bodyWidthCss: '76mm',
  },
  A5: {
    id: 'A5',
    label: 'A5 Invoice Slip',
    shortLabel: 'A5',
    dimensions: '148 × 210 mm',
    previewClass: 'max-w-[440px] min-h-[540px] p-6 sm:p-7',
    pageCss: 'A5',
    bodyWidthCss: '138mm',
  },
  A4: {
    id: 'A4',
    label: 'A4 Full Invoice',
    shortLabel: 'A4',
    dimensions: '210 × 297 mm',
    previewClass: 'max-w-[560px] min-h-[680px] p-7 sm:p-9',
    pageCss: 'A4',
    bodyWidthCss: '190mm',
  },
};

function getPaperSpec(size?: string): PaperSizeSpec {
  return PAPER_SIZE_CONFIG[size || 'THERMAL_4X6'] || PAPER_SIZE_CONFIG.THERMAL_4X6;
}

interface MerchantMemoDesignerTabProps {
  profile?: MerchantProfileData;
  memoList: ResellerMemo[];
  onSaveMemo: (memo: ResellerMemo) => Promise<boolean | void> | void;
  onUpdateMemo?: (id: string, memo: ResellerMemo) => Promise<boolean | void> | void;
  onSetDefaultMemo: (id: string) => Promise<boolean | void> | void;
  onDeleteMemo: (id: string) => Promise<boolean | void> | void;
  onTriggerToast: (msg: string) => void;
}

export function MerchantMemoDesignerTab({
  profile,
  memoList,
  onSaveMemo,
  onUpdateMemo,
  onSetDefaultMemo,
  onDeleteMemo,
  onTriggerToast,
}: MerchantMemoDesignerTabProps) {
  const defaultAddress = profile?.personalAddress?.trim() || profile?.location?.trim() || '';

  const [designerName, setDesignerName] = useState('Default Branded Slip');
  const [resellerStoreName, setResellerStoreName] = useState(profile?.storeName || '');
  const [resellerPhone, setResellerPhone] = useState(profile?.phone || '');
  const [resellerAddress, setResellerAddress] = useState(defaultAddress);
  const [resellerNote, setResellerNote] = useState('');
  const [resellerLogo, setResellerLogo] = useState<string>(profile?.logoUrl || '');
  const [paperSize, setPaperSize] = useState('THERMAL_4X6');
  const [editingMemo, setEditingMemo] = useState<ResellerMemo | null>(null);
  const [memoSavedAlert, setMemoSavedAlert] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Track whether user manually edited fields so async profile hydration pre-fills untouched fields
  const dirtyRef = useRef({
    storeName: false,
    phone: false,
    address: false,
    logo: false,
  });

  useEffect(() => {
    if (!profile || editingMemo) return;
    if (!dirtyRef.current.storeName && profile.storeName) {
      setResellerStoreName(profile.storeName);
    }
    if (!dirtyRef.current.phone && profile.phone) {
      setResellerPhone(profile.phone);
    }
    const addr = profile.personalAddress?.trim() || profile.location?.trim() || '';
    if (!dirtyRef.current.address && addr) {
      setResellerAddress(addr);
    }
    if (!dirtyRef.current.logo && profile.logoUrl) {
      setResellerLogo(profile.logoUrl);
    }
  }, [profile, editingMemo]);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const formSectionRef = useRef<HTMLDivElement>(null);
  const currentSpec = getPaperSpec(paperSize);

  const resetFormToCreateMode = () => {
    const addr = profile?.personalAddress?.trim() || profile?.location?.trim() || '';
    setEditingMemo(null);
    dirtyRef.current = {
      storeName: false,
      phone: false,
      address: false,
      logo: false,
    };
    setDesignerName('Default Branded Slip');
    setResellerStoreName(profile?.storeName || '');
    setResellerPhone(profile?.phone || '');
    setResellerAddress(addr);
    setResellerNote('');
    setResellerLogo(profile?.logoUrl || '');
    setPaperSize('THERMAL_4X6');
    if (logoInputRef.current) {
      logoInputRef.current.value = '';
    }
  };

  const handleStartEdit = (memo: ResellerMemo) => {
    setEditingMemo(memo);
    dirtyRef.current = {
      storeName: true,
      phone: true,
      address: true,
      logo: true,
    };
    setDesignerName(memo.name || '');
    setResellerStoreName(memo.resellerName || '');
    setResellerPhone(memo.phone || '');
    setResellerAddress(memo.address || '');
    setResellerNote(memo.note || '');
    setResellerLogo(memo.logoUrl || '');
    setPaperSize(memo.paperSize || 'THERMAL_4X6');
    if (logoInputRef.current) {
      logoInputRef.current.value = '';
    }
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    if (editingMemo && !memoList.some((m) => m.id === editingMemo.id)) {
      resetFormToCreateMode();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memoList, editingMemo]);

  const handlePrintMemo = (memoData: {
    storeName: string;
    phone: string;
    address: string;
    note: string;
    logoUrl?: string;
    paperSize: string;
    code?: string;
  }) => {
    const spec = getPaperSpec(memoData.paperSize);
    if (typeof window === 'undefined') return;
    const printWin = window.open('', '_blank', 'width=720,height=840');
    if (!printWin) {
      onTriggerToast(`Popup blocked — allow popups to print ${spec.shortLabel} slip.`);
      return;
    }
    const safeHtml = (val: string) =>
      String(val || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    const sanitizedLogo = sanitizeSafeMediaSrc(memoData.logoUrl);
    const safeLogoUrl = sanitizedLogo ? safeHtml(sanitizedLogo) : '';
    printWin.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>Invoice Preview - ${safeHtml(memoData.code || spec.shortLabel)}</title>
  <style>
    @page { size: ${spec.pageCss}; margin: 0mm; }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
    body { margin: 0; padding: 20px 12px; display: flex; flex-direction: column; align-items: center; background: #f5f5f5; color: #111827; font-size: ${memoData.paperSize === 'POS_80MM' ? '10.5px' : memoData.paperSize === 'A4' ? '13.5px' : memoData.paperSize === 'A5' ? '12.5px' : '11.5px'}; line-height: 1.45; }
    .controls { width: 100%; max-width: ${spec.bodyWidthCss}; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px; }
    .btn { width: 100%; padding: 8px 12px; border: 1px solid #9ca3af; border-radius: 3px; background: #ffffff; color: #111827; font-size: 12px; font-weight: 500; cursor: pointer; }
    .btn:hover { background: #f9fafb; }
    .slip { width: 100%; max-width: ${spec.bodyWidthCss}; background: #ffffff; color: #111827; padding: ${memoData.paperSize === 'POS_80MM' ? '12px 10px' : memoData.paperSize === 'A4' ? '30px 26px' : memoData.paperSize === 'A5' ? '22px 18px' : '16px 14px'}; border: 1px solid #e5e7eb; }
    .center { text-align: center; }
    .brand { font-weight: 700; font-size: ${memoData.paperSize === 'POS_80MM' ? '14px' : memoData.paperSize === 'A4' ? '20px' : memoData.paperSize === 'A5' ? '18px' : '16px'}; color: #000000; margin: 0 0 2px 0; }
    .sub { color: #1f2937; margin: 1px 0; word-break: break-word; }
    .divider { border: none; border-top: 1px dashed #6b7280; margin: 10px 0; }
    .kv { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin: 2px 0; }
    .kv-label { color: #374151; flex-shrink: 0; }
    .kv-val { color: #111827; text-align: right; word-break: break-word; font-variant-numeric: tabular-nums; }
    .bold { font-weight: 700; color: #000000; }
    .num { font-variant-numeric: tabular-nums; }
    .item-title { font-weight: 700; color: #000000; }
    .item-sku { color: #374151; margin-top: 1px; }
    .item-calc { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .total-row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; font-weight: 700; color: #000000; font-size: ${memoData.paperSize === 'POS_80MM' ? '12.5px' : memoData.paperSize === 'A4' ? '16px' : memoData.paperSize === 'A5' ? '14.5px' : '13.5px'}; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .footer-note { text-align: center; color: #1f2937; margin: 0 0 6px 0; white-space: pre-line; word-break: break-word; }
    .footer-lines { text-align: center; color: #374151; margin: 0; font-variant-numeric: tabular-nums; }
    @media print {
      body { background: #ffffff; padding: 0; }
      .controls { display: none !important; }
      .slip { border: none; max-width: 100%; width: ${spec.bodyWidthCss}; }
    }
  </style>
</head>
<body>
  <div class="controls">
    <button type="button" class="btn" onclick="window.print()">Print</button>
    <button type="button" class="btn" onclick="window.close()">Close</button>
  </div>
  <div class="slip">
    <div class="center">
      ${safeLogoUrl ? `<img src="${safeLogoUrl}" alt="Logo" style="max-height:40px;max-width:140px;object-fit:contain;margin:0 auto 6px auto;display:block;" />` : ''}
      <div class="brand">${safeHtml(memoData.storeName || 'Store Name')}</div>
      ${memoData.address ? `<div class="sub">${safeHtml(memoData.address)}</div>` : ''}
      ${memoData.phone ? `<div class="sub num">${safeHtml(memoData.phone)}</div>` : ''}
    </div>
    <hr class="divider" />
    <div class="kv"><span class="kv-label">Invoice</span><span class="kv-val bold">ORD-9824</span></div>
    <div class="kv"><span class="kv-label">Date</span><span class="kv-val">18 Dec 2026, 08:20 PM</span></div>
    ${memoData.code ? `<div class="kv"><span class="kv-label">Memo</span><span class="kv-val">${safeHtml(memoData.code)}</span></div>` : ''}
    <div class="kv"><span class="kv-label">Customer</span><span class="kv-val">Tariqul Islam</span></div>
    <div class="kv"><span class="kv-label">Phone</span><span class="kv-val">01711-234567</span></div>
    <div class="kv"><span class="kv-label">Address</span><span class="kv-val">Banani Block-D, Dhaka</span></div>
    <hr class="divider" />
    <div>
      <div class="item-title">Overcoat Caramel Olive — M</div>
      <div class="item-sku">03189-1</div>
      <div class="item-calc">
        <span>1 pcs × 3,050.00 (−900.00)</span>
        <span class="bold">2,150.00</span>
      </div>
    </div>
    <hr class="divider" />
    <div class="kv"><span class="kv-label">Subtotal</span><span class="kv-val">3,050.00</span></div>
    <div class="kv"><span class="kv-label">Discount</span><span class="kv-val">−900.00</span></div>
    <div class="total-row"><span>TOTAL (BDT)</span><span>2,150.00</span></div>
    <hr class="divider" />
    <div class="kv"><span class="kv-label">Cash on Delivery</span><span class="kv-val">2,150.00</span></div>
    <div class="kv"><span class="kv-label bold">COD Payable</span><span class="kv-val bold">2,150.00</span></div>
    <hr class="divider" />
    ${memoData.note ? `<p class="footer-note">${safeHtml(memoData.note)}</p>` : ''}
    <p class="footer-lines">1 line(s)</p>
  </div>
</body>
</html>`);
    printWin.document.close();
    onTriggerToast(`Opened ${spec.shortLabel} (${spec.dimensions}) print preview!`);
  };

  const handleCopyCode = (code: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
      onTriggerToast(`Copied ${code} to clipboard!`);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        onTriggerToast('Logo file size should be less than 2MB');
        return;
      }
      const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']);
      if (!allowedTypes.has((file.type || '').toLowerCase())) {
        onTriggerToast('Unsupported logo format. Please upload PNG, JPG, WEBP, or GIF.');
        return;
      }
      const reader = new FileReader();
      reader.onload = (uploadEvent) => {
        const result = uploadEvent.target?.result as string;
        const safeSrc = sanitizeSafeMediaSrc(result);
        if (!safeSrc) {
          onTriggerToast('Invalid or unsafe logo file blocked.');
          return;
        }
        dirtyRef.current.logo = true;
        setResellerLogo(safeSrc);
        onTriggerToast('Store logo uploaded successfully!');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (editingMemo && onUpdateMemo) {
      const updatedMemo: ResellerMemo = {
        ...editingMemo,
        id: editingMemo.id,
        code: editingMemo.code,
        name: designerName.trim() || 'Branded Slip',
        resellerName: resellerStoreName.trim() || 'Brand Store',
        phone: resellerPhone,
        address: resellerAddress,
        note: resellerNote,
        logoUrl: resellerLogo || undefined,
        paperSize,
        isDefault: editingMemo.isDefault,
        created: editingMemo.created,
        merchantCode: editingMemo.merchantCode,
        merchantName: editingMemo.merchantName,
      };

      setIsSaving(true);
      try {
        const ok = await onUpdateMemo(editingMemo.id, updatedMemo);
        if (ok !== false) {
          const updatedCode = editingMemo.code;
          resetFormToCreateMode();
          setMemoSavedAlert(`Reseller memo template ${updatedCode} updated successfully!`);
          setTimeout(() => setMemoSavedAlert(null), 4000);
        }
      } finally {
        setIsSaving(false);
      }
      return;
    }

    // Auto-generate unique memo code by system/backend
    const autoCode = `MEMO-${Math.floor(100000 + Math.random() * 900000)}`;

    const newMemo: ResellerMemo = {
      id: `memo-${Date.now()}`,
      code: autoCode,
      name: designerName.trim() || 'Branded Slip',
      resellerName: resellerStoreName.trim() || 'Brand Store',
      phone: resellerPhone,
      address: resellerAddress,
      note: resellerNote,
      logoUrl: resellerLogo || undefined,
      paperSize,
      isDefault: memoList.length === 0,
      created: new Date().toISOString().split('T')[0],
    };

    setIsSaving(true);
    try {
      const ok = await onSaveMemo(newMemo);
      if (ok !== false) {
        setMemoSavedAlert('Reseller memo template successfully saved and compiled for edge thermal printers!');
        setTimeout(() => setMemoSavedAlert(null), 4000);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-navy-900 dark:text-white flex items-center gap-2">
            <Layers className="h-6 w-6 text-indigo-400 shrink-0" />
            <span>Reseller Memo Designer (4x6 Thermal Focus)</span>
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Design custom branded slips for your dropshippers & resellers. Automatically prints on 4x6 thermal paper at the packing station.
          </p>
        </div>
      </div>

      {memoSavedAlert && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{memoSavedAlert}</span>
        </div>
      )}

      <div ref={formSectionRef} className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
        {/* Form Editor */}
        <div className="lg:col-span-6 space-y-4">
          <form onSubmit={handleSubmit} className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 shadow-xs space-y-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
              <h3 className="font-bold text-base text-navy-900 dark:text-white flex items-center gap-2">
                {editingMemo ? (
                  <Pencil className="h-4 w-4 text-orange-500 dark:text-indigo-400" />
                ) : (
                  <Sparkles className="h-4 w-4 text-indigo-400" />
                )}
                <span>{editingMemo ? 'Edit Reseller Memo' : 'Reseller Slip Configuration'}</span>
                {editingMemo && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-500/10 text-orange-600 dark:bg-indigo-500/15 dark:text-indigo-300 border border-orange-500/20 dark:border-indigo-500/30">
                    Editing
                  </span>
                )}
              </h3>
              {editingMemo && (
                <button
                  type="button"
                  onClick={resetFormToCreateMode}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950/70 border border-slate-200 dark:border-white/10 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="font-medium">Memo Code:</span>
                <span className="text-slate-400 text-[11px]">
                  {editingMemo ? '(Immutable — cannot be changed)' : '(Assigned automatically upon creation)'}
                </span>
              </div>
              <span className="font-mono text-xs font-bold text-orange-700 bg-orange-50 border border-orange-200 dark:text-indigo-300 dark:bg-indigo-950/60 dark:border-indigo-800/50 px-2.5 py-1 rounded">
                {editingMemo ? editingMemo.code : 'AUTO-ASSIGNED'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-400 block mb-1">
                  Template Purpose
                </label>
                <input
                  type="text"
                  value={designerName}
                  onChange={(e) => setDesignerName(e.target.value)}
                  placeholder="e.g. Festive Season Branded Slip"
                  required
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-sm text-navy-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-400 block mb-1">
                  Reseller Store / Brand Name
                </label>
                <input
                  type="text"
                  value={resellerStoreName}
                  onChange={(e) => {
                    dirtyRef.current.storeName = true;
                    setResellerStoreName(e.target.value);
                  }}
                  placeholder={profile?.storeName || 'e.g. Your Store Name'}
                  required
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-sm text-navy-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-400 block mb-1">
                  Reseller Contact Phone
                </label>
                <input
                  type="text"
                  value={resellerPhone}
                  onChange={(e) => {
                    dirtyRef.current.phone = true;
                    setResellerPhone(e.target.value);
                  }}
                  placeholder={profile?.phone || '+880 17XX-XXXXXX'}
                  required
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-sm text-navy-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-400 block mb-1">
                  Paper Size
                </label>
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-sm text-navy-900 dark:text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="THERMAL_4X6">4x6 Inch Thermal Sticker (101.6 × 152.4 mm)</option>
                  <option value="POS_80MM">80mm POS Receipt Slip (80 mm)</option>
                  <option value="A5">A5 Invoice Slip (148 × 210 mm)</option>
                  <option value="A4">A4 Full Invoice (210 × 297 mm)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-400 block mb-1">
                Reseller Return / Shop Address
              </label>
              <input
                type="text"
                value={resellerAddress}
                onChange={(e) => {
                  dirtyRef.current.address = true;
                  setResellerAddress(e.target.value);
                }}
                placeholder={defaultAddress || 'Enter return / shop address'}
                required
                className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-sm text-navy-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-400 block mb-1">
                Memo Bottom Note / Warranty Notice (Optional)
              </label>
              <input
                type="text"
                value={resellerNote}
                onChange={(e) => setResellerNote(e.target.value)}
                placeholder="e.g. Thank you for shopping! Return within 7 days with invoice."
                className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-lg text-sm text-navy-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* Store / Brand Logo Upload (Replaces Brand Color Picker) */}
            <div>
              <label className="text-xs font-semibold text-slate-400 block mb-1.5">
                Store / Brand Logo
              </label>
              <div className="flex items-center gap-3">
                {sanitizeSafeMediaSrc(resellerLogo) ? (
                  <div className="relative group w-20 h-16 rounded-xl bg-white border border-slate-200 dark:border-white/10 flex items-center justify-center p-1.5 overflow-hidden shrink-0 shadow-sm">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={sanitizeSafeMediaSrc(resellerLogo)!}
                      alt="Store Logo"
                      className="max-h-full max-w-full object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        dirtyRef.current.logo = true;
                        setResellerLogo('');
                      }}
                      className="absolute top-1 right-1 p-0.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white shadow"
                      title="Remove Logo"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ) : (
                  <div className="w-20 h-16 rounded-xl bg-slate-50 dark:bg-navy-950 border border-dashed border-slate-200/80 dark:border-white/10 flex flex-col items-center justify-center text-slate-500 shrink-0">
                    <ImageIcon className="h-5 w-5 mb-0.5 opacity-50" />
                    <span className="text-[9px]">No Logo</span>
                  </div>
                )}

                <div className="flex-1 space-y-1.5">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleLogoUpload}
                    className="hidden"
                    id="store-logo-upload"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-navy-900 dark:text-white text-xs font-medium flex items-center gap-1.5 border border-slate-200 dark:border-white/10 transition-colors"
                    >
                      <Upload className="h-3.5 w-3.5 text-indigo-400" />
                      <span>{resellerLogo ? 'Change Logo' : 'Upload Logo'}</span>
                    </button>
                    {resellerLogo && (
                      <button
                        type="button"
                        onClick={() => {
                          dirtyRef.current.logo = true;
                          setResellerLogo('');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-medium border border-rose-500/20 transition-colors"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Upload PNG, JPG, WEBP, or GIF. Shows at the top of the memo slip instead of or above text.
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row justify-end gap-2">
              {editingMemo && (
                <button
                  type="button"
                  onClick={resetFormToCreateMode}
                  disabled={isSaving}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 disabled:opacity-50 text-navy-900 dark:text-white font-semibold text-xs border border-slate-200 dark:border-white/10 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={isSaving}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-xs transition-colors flex items-center justify-center gap-1.5 shadow-md shadow-orange-500/20 dark:shadow-indigo-500/20 cursor-pointer"
              >
                {editingMemo ? <Pencil className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
                <span>
                  {isSaving
                    ? editingMemo
                      ? 'Updating...'
                      : 'Saving to Database...'
                    : editingMemo
                      ? 'Update Reseller Memo'
                      : 'Save Reseller Memo'}
                </span>
              </button>
            </div>
          </form>
        </div>

        {/* Live Slip Preview scaled to selected Paper Size */}
        <div className="lg:col-span-6 space-y-4">
          <div className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 shadow-xs space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-base text-navy-900 dark:text-white">
                    {currentSpec.shortLabel} Real Preview
                  </h3>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-indigo-500/10 text-indigo-500 dark:text-indigo-300 border border-indigo-500/20">
                    {currentSpec.dimensions}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Exact {currentSpec.label} layout used for printing at the packing station.
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  handlePrintMemo({
                    storeName: resellerStoreName,
                    phone: resellerPhone,
                    address: resellerAddress,
                    note: resellerNote,
                    logoUrl: resellerLogo,
                    paperSize,
                    code: editingMemo?.code,
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-sm shrink-0 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print {currentSpec.shortLabel} Test</span>
              </button>
            </div>

            {/* Dynamic Paper Size Simulation */}
            <div className="overflow-x-auto py-3 px-2 rounded-xl bg-neutral-100 border border-slate-200/80 dark:border-white/10">
              <UnifiedThermalSticker
                orderId="ORD-9824"
                memoCode={editingMemo?.code || 'MEMO-PREVIEW'}
                resellerName={resellerStoreName || 'Store Name'}
                resellerPhone={resellerPhone}
                resellerEmail={profile?.email}
                resellerAddress={resellerAddress}
                logoUrl={resellerLogo || undefined}
                customerName="Tariqul Islam"
                customerPhone="01711-234567"
                customerAddress="Banani Block-D"
                city="Dhaka"
                subtotal={3050}
                discount={900}
                totalAmount={2150}
                codAmount={2150}
                orderDate="2026-12-18T14:20:00Z"
                packagingType="POLY_SMALL"
                items={[
                  {
                    sku: '03189-1',
                    title: 'Overcoat Caramel Olive',
                    size: 'M',
                    qty: 1,
                    price: 3050,
                    discount: 900,
                  },
                ]}
                footerTerms={resellerNote}
                paperFormat={paperSize as 'THERMAL_4X6' | 'POS_80MM' | 'A5' | 'A4'}
              />
            </div>

            {/* Bottom Controls matching Screenshot_35.png */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-200/80 dark:border-white/10 text-xs text-slate-400">
              <span className="text-[11px]">
                Memo Code:{' '}
                <span className="text-orange-600 dark:text-indigo-400 font-mono font-semibold">
                  {editingMemo ? editingMemo.code : 'Auto-assigned upon save'}
                </span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handlePrintMemo({
                      storeName: resellerStoreName,
                      phone: resellerPhone,
                      address: resellerAddress,
                      note: resellerNote,
                      logoUrl: resellerLogo,
                      paperSize,
                      code: editingMemo?.code,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print Preview Test</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Active Reseller Memo Templates Grid */}
      <div className="space-y-4 pt-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h3 className="font-bold text-lg text-navy-900 dark:text-white flex items-center gap-2">
            <Layers className="h-5 w-5 text-indigo-400 shrink-0" />
            <span>Active Reseller Memo Templates ({memoList.length})</span>
          </h3>
          <span className="text-xs text-slate-400">
            Assigned to your manual orders and WooCommerce webhooks.
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {memoList.map((memo) => {
            const memoSpec = getPaperSpec(memo.paperSize);
            const isEditingThis = editingMemo?.id === memo.id;
            return (
            <div
              key={memo.id}
              className={`p-5 rounded-2xl bg-white dark:bg-navy-900 shadow-xs space-y-4 relative group transition-colors shadow-sm flex flex-col justify-between border ${
                isEditingThis
                  ? 'border-orange-500/70 dark:border-indigo-500/70 ring-2 ring-orange-500/20 dark:ring-indigo-500/20'
                  : 'border-slate-200/80 dark:border-white/10 hover:border-slate-200 dark:hover:border-white/20'
              }`}
            >
              {/* Card Header */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-indigo-300 bg-slate-50 dark:bg-navy-950 px-2 py-0.5 rounded border border-slate-200/80 dark:border-white/10 inline-block">
                      {memo.code}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-500/10 text-indigo-500 dark:text-indigo-300 border border-indigo-500/20">
                      {memoSpec.shortLabel}
                    </span>
                    {memo.isDefault && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                        Default
                      </span>
                    )}
                    {isEditingThis && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-500/10 text-orange-600 dark:bg-indigo-500/15 dark:text-indigo-300 border border-orange-500/20 dark:border-indigo-500/30">
                        Editing
                      </span>
                    )}
                  </div>
                  <h4 className="font-bold text-sm text-navy-900 dark:text-white mt-1.5">{memo.resellerName}</h4>
                  <span className="text-xs text-slate-400 block">{memo.name}</span>
                </div>

                <div className="flex items-center gap-1">
                  {!memo.isDefault && (
                    <button
                      type="button"
                      onClick={() => {
                        void onSetDefaultMemo(memo.id);
                      }}
                      className="px-2 py-1 rounded text-[11px] text-slate-400 hover:text-orange-600 dark:hover:text-orange-400 font-semibold transition-colors cursor-pointer"
                      title="Set as Default"
                    >
                      Set Default
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleStartEdit(memo)}
                    className="p-1.5 rounded hover:bg-indigo-500/10 text-slate-500 hover:text-orange-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                    title="Edit memo"
                    aria-label="Edit memo"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void onDeleteMemo(memo.id);
                    }}
                    className="p-1.5 rounded hover:bg-rose-500/10 text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                    title="Delete memo"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Receipt Preview matching Invoice Reference */}
              <div className="bg-white text-neutral-900 p-4 rounded-lg font-sans border border-neutral-200 text-[10.5px] leading-[1.4] text-left">
                {/* Centered Store Header */}
                <div className="text-center space-y-0.5">
                  {sanitizeSafeMediaSrc(memo.logoUrl) ? (
                    <div className="flex justify-center mb-1">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={sanitizeSafeMediaSrc(memo.logoUrl)!}
                        alt={memo.resellerName}
                        className="max-h-8 max-w-[120px] object-contain"
                      />
                    </div>
                  ) : null}
                  <h5 className="text-black font-bold text-[13px] leading-tight">
                    {memo.resellerName}
                  </h5>
                  {memo.address ? (
                    <p className="text-neutral-800 leading-snug break-words">{memo.address}</p>
                  ) : null}
                  {memo.phone ? (
                    <p className="text-neutral-800 tabular-nums">{memo.phone}</p>
                  ) : null}
                </div>

                <div className="border-t border-dashed border-neutral-500 my-2" />

                {/* Metadata */}
                <div className="space-y-0.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-700">Invoice</span>
                    <span className="font-bold text-black tabular-nums">ORD-9824</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-700">Customer</span>
                    <span className="text-neutral-900 text-right">Tariqul Islam</span>
                  </div>
                </div>

                <div className="border-t border-dashed border-neutral-500 my-2" />

                {/* Stacked Item */}
                <div className="space-y-0.5">
                  <div className="font-bold text-black leading-snug">
                    Overcoat Caramel Olive — M
                  </div>
                  <div className="text-neutral-700">03189-1</div>
                  <div className="flex justify-between gap-2 tabular-nums">
                    <span className="text-neutral-800">1 pcs × 3,050.00 (−900.00)</span>
                    <span className="font-bold text-black">2,150.00</span>
                  </div>
                </div>

                <div className="border-t border-dashed border-neutral-500 my-2" />

                {/* Totals */}
                <div className="space-y-0.5 tabular-nums">
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-800">Subtotal</span>
                    <span>3,050.00</span>
                  </div>
                  <div className="flex justify-between gap-2 pt-0.5 font-bold text-[12px] text-black">
                    <span>TOTAL (BDT)</span>
                    <span>2,150.00</span>
                  </div>
                </div>

                <div className="border-t border-dashed border-neutral-500 my-2" />

                {/* Payment */}
                <div className="space-y-0.5 tabular-nums">
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-800">Cash on Delivery</span>
                    <span>2,150.00</span>
                  </div>
                  <div className="flex justify-between gap-2 font-bold text-black">
                    <span>COD Payable</span>
                    <span>2,150.00</span>
                  </div>
                </div>

                <div className="border-t border-dashed border-neutral-500 my-2" />

                {/* Footer */}
                <div className="text-center space-y-1 text-neutral-800">
                  {memo.note ? (
                    <p className="leading-snug break-words">{memo.note}</p>
                  ) : null}
                  <p className="text-neutral-700 tabular-nums">1 line(s)</p>
                </div>
              </div>

              {/* Bottom Actions */}
              <div className="pt-2 flex items-center justify-between border-t border-slate-200/80 dark:border-white/10 text-xs">
                <span className="text-[11px] text-slate-500">
                  Created: <span className="text-slate-400">{memo.created || '2026-10-15'}</span>
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyCode(memo.code)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-navy-900 dark:text-white text-xs font-semibold flex items-center gap-1 transition-colors border border-slate-200 dark:border-white/10"
                  >
                    {copiedCode === memo.code ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-slate-400" />
                        <span>Copy Code</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handlePrintMemo({
                        storeName: memo.resellerName,
                        phone: memo.phone,
                        address: memo.address,
                        note: memo.note,
                        logoUrl: memo.logoUrl,
                        paperSize: memo.paperSize,
                        code: memo.code,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold flex items-center gap-1 transition-colors shadow-sm cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Print Test</span>
                  </button>
                </div>
              </div>
            </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
