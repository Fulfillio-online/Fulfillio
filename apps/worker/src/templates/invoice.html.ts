import { MemoPaperSize, MemoTemplateLayout } from '@fulfillio/contracts';
import { sanitizeInvoiceMediaUrl } from '../utils/url-safety';

/**
 * Strictly escape dynamic text before injecting into HTML or SVG to prevent XSS/SSRF in headless Chromium.
 */
export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeCssColor(raw?: string | null): string {
  const clean = String(raw || '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(clean) ? clean : '#1e3a8a';
}

/**
 * Generate a standalone SVG barcode for any alphanumeric text (Code 128 subset B)
 */
export function generateSvgBarcode(text: string, height = 45): string {
  // Basic Code 128B table for alphanumeric representation
  const patterns: { [key: number]: string } = {
    0: '212222', 1: '222122', 2: '222221', 3: '121223', 4: '121322', 5: '131222',
    6: '122213', 7: '122312', 8: '132212', 9: '221213', 10: '221312', 11: '231212',
    12: '112232', 13: '122132', 14: '122231', 15: '113222', 16: '123122', 17: '123221',
    18: '223211', 19: '221132', 20: '221231', 21: '213212', 22: '223112', 23: '312131',
    24: '311222', 25: '321122', 26: '321221', 27: '312212', 28: '322112', 29: '322211',
    30: '212123', 31: '212321', 32: '232121', 33: '111323', 34: '131123', 35: '131321',
    36: '112313', 37: '132113', 38: '132311', 39: '211313', 40: '231113', 41: '231311',
    42: '112133', 43: '112331', 44: '132131', 45: '113123', 46: '113321', 47: '133121',
    48: '313121', 49: '211331', 50: '231131', 51: '213113', 52: '213311', 53: '213131',
    54: '311123', 55: '311321', 56: '331121', 57: '312113', 58: '312311', 59: '332111',
    60: '314111', 61: '221411', 62: '431111', 63: '111224', 64: '111422', 65: '121124',
    66: '121421', 67: '141122', 68: '141221', 69: '112214', 70: '112412', 71: '122114',
    72: '122411', 73: '142112', 74: '142211', 75: '241211', 76: '221114', 77: '413111',
    78: '241112', 79: '134111', 80: '111242', 81: '121142', 82: '121241', 83: '114212',
    84: '124112', 85: '124211', 86: '411212', 87: '421112', 88: '421211', 89: '212141',
    90: '214121', 91: '412121', 92: '111143', 93: '111341', 94: '131141', 95: '114113',
    96: '114311', 97: '411113', 98: '411311', 99: '113141', 100: '114131', 101: '311141',
    102: '411131', 103: '211412', 104: '211214', 105: '211232', 106: '2331112'
  };

  const START_B = 104;
  const STOP = 106;
  const codes: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i) - 32;
    const validCode = code >= 0 && code <= 95 ? code : 0;
    codes.push(validCode);
    checksum += validCode * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(STOP);

  let barString = '';
  for (const c of codes) {
    const pat = patterns[c] || '212222';
    barString += pat;
  }

  let x = 10;
  let rects = '';
  for (let i = 0; i < barString.length; i++) {
    const width = parseInt(barString[i], 10);
    const isBar = i % 2 === 0;
    if (isBar) {
      rects += `<rect x="${x}" y="5" width="${width * 1.5}" height="${height}" fill="#000000" />`;
    }
    x += width * 1.5;
  }

  const totalWidth = x + 10;
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${height + 25}" width="100%" height="auto">
      ${rects}
      <text x="${totalWidth / 2}" y="${height + 18}" font-family="Courier, monospace" font-size="11" font-weight="bold" text-anchor="middle" fill="#111827">${escapeHtml(text)}</text>
    </svg>
  `;
}

export interface InvoiceTemplateData {
  orderId: string;
  memoCode: string;
  template: MemoTemplateLayout;
  merchant: {
    name: string;
    phone?: string;
    address?: string;
  };
  customer: {
    name: string;
    phone: string;
    address: string;
    city?: string;
  };
  items: Array<{
    productTitle: string;
    sku: string;
    quantity: number;
    unitPrice: string | number;
    total: number;
  }>;
  financials: {
    subtotal?: string | number;
    deliveryFee?: string | number;
    discount?: string | number;
    advancePayment?: string | number;
    totalAmount: string | number;
    codAmount: string | number;
    packagingCost?: string | number;
  };
  courier?: {
    provider?: string;
    trackingCode?: string;
    consignmentId?: string;
  };
  courierNote?: string;
  compiledAt: string;
}

export function compileInvoiceHtml(data: InvoiceTemplateData): string {
  const header = data.template?.header || ({} as any);
  const fields = data.template?.fields || ({ showBarcode: true, showSKU: true, showUnitPrice: true, showCourierSlip: true } as any);
  const footer = data.template?.footer || ({} as any);
  const paperSize = data.template?.paperSize || MemoPaperSize.A4;
  const isPos80 = paperSize === MemoPaperSize.POS_80MM;
  const isThermal4x6 = paperSize === MemoPaperSize.THERMAL_4X6;
  const isThermal = isThermal4x6 || isPos80;
  const pageSizeCss = isPos80
    ? '80mm auto'
    : isThermal4x6
      ? '4in 6in'
      : paperSize === MemoPaperSize.A5
        ? 'A5'
        : 'A4';
  const pageMarginCss = isPos80 ? '3mm' : isThermal4x6 ? '4mm' : paperSize === MemoPaperSize.A5 ? '10mm' : '12mm';
  const barcodeSvg = fields.showBarcode ? generateSvgBarcode(String(data.orderId || '').substring(0, 16), isPos80 ? 34 : 42) : '';
  const trackingBarcodeSvg = data.courier?.trackingCode ? generateSvgBarcode(String(data.courier.trackingCode), 32) : '';

  const brandColor = sanitizeCssColor(header.brandColor || (data.template as any)?.accentColor);
  const safeLogoUrl = header.showLogo !== false
    ? sanitizeInvoiceMediaUrl(header.logoUrl || (data.template as any)?.logoUrl)
    : '';
  const safeStoreName = escapeHtml(header.storeName || (data.template as any)?.resellerName || data.merchant?.name || 'Fulfillio Store');
  const safeContactPhone = escapeHtml(String(header.phone || (data.template as any)?.phone || data.merchant?.phone || '').trim());
  const safeContactEmail = escapeHtml(String(header.email || (data.template as any)?.email || '').trim());
  const safeContactAddress = escapeHtml(String(header.address || (data.template as any)?.address || data.merchant?.address || '').trim());
  const contactParts = [
    safeContactPhone ? `Tel: ${safeContactPhone}` : '',
    safeContactEmail,
    safeContactAddress,
  ].filter(Boolean);
  const safeOrderId = escapeHtml(data.orderId);
  const safeMemoCode = escapeHtml(data.memoCode);
  const formattedDate = escapeHtml(new Date(data.compiledAt).toLocaleDateString('en-GB'));
  const subtotalNum = Number(data.financials.subtotal ?? data.financials.totalAmount) || 0;
  const deliveryFeeNum = Number(data.financials.deliveryFee) || 0;
  const discountNum = Number(data.financials.discount) || 0;
  const advanceNum = Number(data.financials.advancePayment) || 0;
  const totalAmountNum = Number(data.financials.totalAmount) || 0;
  const packagingCostNum = Number(data.financials.packagingCost) || 0;
  const codAmountNum = Number(data.financials.codAmount) || 0;
  const isPaidInFull = codAmountNum <= 0;
  const safeCourierNote = data.courierNote?.trim() ? escapeHtml(data.courierNote.trim()) : '';
  const primaryNote = String(
    (data.template as any)?.note || footer.note || footer.thankYouMessage || '',
  ).trim();
  const secondaryTerms = String(footer.terms || '').trim();

  const totalsRowsHtml = `
    <tr>
      <td>Subtotal</td>
      <td class="text-right mono">৳${subtotalNum.toFixed(2)}</td>
    </tr>
    ${deliveryFeeNum > 0 ? `
    <tr>
      <td>Delivery Charge</td>
      <td class="text-right mono">৳${deliveryFeeNum.toFixed(2)}</td>
    </tr>
    ` : ''}
    ${discountNum > 0 ? `
    <tr>
      <td>Discount</td>
      <td class="text-right mono">-৳${discountNum.toFixed(2)}</td>
    </tr>
    ` : ''}
    ${packagingCostNum > 0 ? `
    <tr>
      <td>Packaging Handling</td>
      <td class="text-right mono">৳${packagingCostNum.toFixed(2)}</td>
    </tr>
    ` : ''}
    <tr class="totals-divider">
      <td><strong>Total</strong></td>
      <td class="text-right mono"><strong>৳${totalAmountNum.toFixed(2)}</strong></td>
    </tr>
    ${advanceNum > 0 ? `
    <tr>
      <td>Advance Paid</td>
      <td class="text-right mono">-৳${advanceNum.toFixed(2)}</td>
    </tr>
    ` : ''}
    <tr class="cod-highlight">
      <td>${isPaidInFull ? 'Status' : 'C.O.D Payable'}</td>
      <td class="text-right mono">${isPaidInFull ? 'PAID IN FULL' : `৳${codAmountNum.toFixed(2)}`}</td>
    </tr>
  `;

  const courierNoteHtml = safeCourierNote && fields.showCustomerNotes !== false ? `
    <div class="courier-note-box">
      <div class="courier-note-label">Courier Delivery Note</div>
      <div class="courier-note-text">${safeCourierNote}</div>
    </div>
  ` : '';

  const trackingSlipHtml = trackingBarcodeSvg && fields.showCourierSlip ? `
    <div class="tracking-box">
      <div class="tracking-label">Courier Tracking Code</div>
      <div class="tracking-barcode">${trackingBarcodeSvg}</div>
    </div>
  ` : '';

  const footerHtml = `
    <div class="footer">
      ${primaryNote ? `<p class="footer-primary">${escapeHtml(primaryNote)}</p>` : ''}
      ${secondaryTerms && secondaryTerms !== primaryNote ? `<p class="footer-terms">${escapeHtml(secondaryTerms)}</p>` : ''}
      <p class="footer-meta">Fulfillio WMS • fulfillio.online</p>
    </div>
  `;

  if (isPos80) {
    return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Receipt - ${safeOrderId}</title>
  <style>
    @page {
      size: ${pageSizeCss};
      margin: ${pageMarginCss};
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      margin: 0 auto;
      padding: 0;
      max-width: 78mm;
      color: #111827;
      font-size: 10.5px;
      line-height: 1.35;
      background: #ffffff;
    }
    .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .text-right { text-align: right; }
    .accent-bar {
      height: 3px;
      background: ${brandColor};
      border-radius: 2px;
      margin-bottom: 8px;
    }
    .pos-header {
      text-align: center;
      padding-bottom: 8px;
      border-bottom: 1px dashed #9ca3af;
      margin-bottom: 7px;
    }
    .pos-logo {
      max-height: 34px;
      max-width: 140px;
      object-fit: contain;
      display: block;
      margin: 0 auto 4px auto;
    }
    .brand-title {
      font-size: 14px;
      font-weight: 800;
      color: #111827;
      margin: 0;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }
    .brand-subtitle {
      font-size: 9.5px;
      color: #4b5563;
      margin-top: 2px;
      word-break: break-word;
    }
    .pos-meta-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
      padding: 4px 0 6px 0;
      border-bottom: 1px dashed #d1d5db;
      margin-bottom: 7px;
      font-size: 9.5px;
    }
    .pill {
      display: inline-block;
      padding: 1.5px 6px;
      border-radius: 4px;
      font-size: 9px;
      font-weight: 700;
      background: #111827;
      color: #ffffff;
      letter-spacing: 0.2px;
    }
    .courier-pill {
      display: inline-block;
      padding: 1.5px 5px;
      border-radius: 4px;
      font-size: 9px;
      font-weight: 700;
      background: #f3f4f6;
      color: #111827;
      border: 1px solid #d1d5db;
      margin-top: 3px;
    }
    .pos-cod-banner {
      background: #111827;
      color: #ffffff;
      border-radius: 6px;
      padding: 7px 9px;
      margin-bottom: 8px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .pos-cod-label {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #e5e7eb;
    }
    .pos-cod-city {
      font-size: 9px;
      color: #d1d5db;
      margin-top: 1px;
    }
    .pos-cod-amount {
      font-size: 15px;
      font-weight: 800;
      color: #ffffff;
      white-space: nowrap;
    }
    .pos-deliver-box {
      background: #f9fafb;
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      padding: 6px 8px;
      margin-bottom: 8px;
    }
    .micro-label {
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #6b7280;
      margin-bottom: 2px;
    }
    .pos-customer-name {
      font-size: 11px;
      font-weight: 700;
      color: #111827;
    }
    .pos-customer-phone {
      font-size: 10.5px;
      font-weight: 700;
      color: #111827;
      margin: 1px 0;
    }
    .pos-customer-addr {
      font-size: 10px;
      color: #374151;
      word-break: break-word;
    }
    .pos-barcode {
      max-width: 170px;
      margin: 0 auto 6px auto;
    }
    .pos-items-header {
      display: flex;
      justify-content: space-between;
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      color: #4b5563;
      background: #f3f4f6;
      padding: 4px 6px;
      border-radius: 4px;
      margin-bottom: 4px;
    }
    .pos-item-row {
      padding: 5px 2px;
      border-bottom: 1px dashed #e5e7eb;
    }
    .pos-item-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 6px;
      font-size: 10.5px;
      font-weight: 700;
      color: #111827;
    }
    .pos-item-title {
      word-break: break-word;
    }
    .pos-item-sub {
      display: flex;
      justify-content: space-between;
      gap: 6px;
      font-size: 9px;
      color: #4b5563;
      margin-top: 2px;
    }
    .totals-table {
      width: 100%;
      border-collapse: collapse;
      margin: 6px 0 8px 0;
    }
    .totals-table td {
      padding: 2.5px 2px;
      font-size: 10px;
      border: none;
    }
    .totals-divider td {
      border-top: 1px dashed #9ca3af;
      padding-top: 4px;
    }
    .cod-highlight td {
      border-top: 1px solid #111827;
      padding-top: 4px;
      font-size: 11.5px;
      font-weight: 800;
      color: #111827;
    }
    .courier-note-box {
      border-left: 3px solid #111827;
      background: #f8fafc;
      padding: 5px 7px;
      border-radius: 0 4px 4px 0;
      margin-bottom: 7px;
    }
    .courier-note-label {
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #334155;
      margin-bottom: 1px;
    }
    .courier-note-text {
      font-size: 10px;
      font-weight: 600;
      color: #111827;
      word-break: break-word;
    }
    .tracking-box {
      border: 1px dashed #9ca3af;
      border-radius: 4px;
      padding: 5px;
      margin-bottom: 7px;
      text-align: center;
    }
    .tracking-label {
      font-size: 9px;
      font-weight: 700;
      color: #4b5563;
      text-transform: uppercase;
    }
    .tracking-barcode {
      max-width: 170px;
      margin: 0 auto;
    }
    .footer {
      border-top: 1px dashed #9ca3af;
      padding-top: 6px;
      text-align: center;
      color: #4b5563;
    }
    .footer p { margin: 2px 0; }
    .footer-primary { font-size: 9.5px; font-weight: 600; color: #111827; }
    .footer-terms { font-size: 8.5px; color: #6b7280; }
    .footer-meta { font-size: 8px; color: #9ca3af; }
  </style>
</head>
<body>
  <div class="accent-bar"></div>
  <div class="pos-header">
    ${safeLogoUrl ? `<img src="${escapeHtml(safeLogoUrl)}" alt="${safeStoreName}" class="pos-logo" />` : ''}
    <h1 class="brand-title">${safeStoreName}</h1>
    ${contactParts.length > 0 ? `<div class="brand-subtitle">${contactParts.join(' · ')}</div>` : ''}
  </div>

  <div class="pos-meta-bar">
    <div>
      <strong class="mono">#${safeOrderId}</strong> · ${formattedDate}
      ${data.courier?.provider ? `<div><span class="courier-pill">${escapeHtml(data.courier.provider)}</span></div>` : ''}
    </div>
    <span class="pill">${safeMemoCode}</span>
  </div>

  ${barcodeSvg ? `<div class="pos-barcode">${barcodeSvg}</div>` : ''}

  <div class="pos-cod-banner">
    <div>
      <div class="pos-cod-label">${isPaidInFull ? 'PAID IN FULL' : 'CASH ON DELIVERY'}</div>
      ${data.customer.city ? `<div class="pos-cod-city">${escapeHtml(data.customer.city)} HUB</div>` : ''}
    </div>
    <div class="pos-cod-amount mono">${isPaidInFull ? 'PAID' : `৳${codAmountNum.toFixed(2)}`}</div>
  </div>

  <div class="pos-deliver-box">
    <div class="micro-label">Deliver To</div>
    <div class="pos-customer-name">${escapeHtml(data.customer.name)}</div>
    <div class="pos-customer-phone mono">${escapeHtml(data.customer.phone)}</div>
    <div class="pos-customer-addr">${escapeHtml(data.customer.address)}${data.customer.city ? `, ${escapeHtml(data.customer.city)}` : ''}</div>
    ${data.courier?.trackingCode ? `<div class="pos-customer-addr mono" style="margin-top:2px;">TRK: ${escapeHtml(data.courier.trackingCode)}</div>` : ''}
  </div>

  <div class="pos-items-header">
    <span>Items</span>
    <span>Amount</span>
  </div>
  <div>
    ${data.items.map(item => `
      <div class="pos-item-row">
        <div class="pos-item-top">
          <span class="pos-item-title">${escapeHtml(item.productTitle)}</span>
          <span class="mono">৳${(Number(item.total) || 0).toFixed(2)}</span>
        </div>
        <div class="pos-item-sub">
          <span class="mono">${fields.showSKU ? `SKU: ${escapeHtml(item.sku)}` : ''}</span>
          <span class="mono">${fields.showUnitPrice ? `${Number(item.quantity) || 0} × ৳${(Number(item.unitPrice) || 0).toFixed(2)}` : `Qty: ${Number(item.quantity) || 0}`}</span>
        </div>
      </div>
    `).join('')}
  </div>

  <table class="totals-table">
    ${totalsRowsHtml}
  </table>

  ${courierNoteHtml}
  ${trackingSlipHtml}
  ${footerHtml}
</body>
</html>
    `.trim();
  }

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${safeOrderId}</title>
  <style>
    @page {
      size: ${pageSizeCss};
      margin: ${pageMarginCss};
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      margin: 0;
      padding: 0;
      color: #111827;
      font-size: ${isThermal ? '10.5px' : '12.5px'};
      line-height: 1.4;
      background: #ffffff;
    }
    .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .accent-bar {
      height: 3px;
      background: ${brandColor};
      border-radius: 2px;
      margin-bottom: ${isThermal ? '8px' : '12px'};
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      border-bottom: 1px solid #e5e7eb;
      padding-bottom: ${isThermal ? '8px' : '10px'};
      margin-bottom: ${isThermal ? '8px' : '12px'};
    }
    .brand-title {
      font-size: ${isThermal ? '15px' : '20px'};
      font-weight: 800;
      color: #111827;
      margin: 0;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }
    .brand-subtitle {
      font-size: ${isThermal ? '9.5px' : '11px'};
      color: #4b5563;
      margin-top: 2px;
    }
    .pill-row {
      margin-top: 5px;
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      align-items: center;
    }
    .badge {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 9.5px;
      font-weight: 700;
      background: #111827;
      color: #ffffff;
    }
    .badge-courier {
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #fde68a;
    }
    .barcode-container {
      max-width: ${isThermal ? '155px' : '200px'};
      flex-shrink: 0;
    }
    .split-card {
      display: grid;
      grid-template-columns: 1.35fr 1fr;
      border: 1px solid #111827;
      border-radius: 8px;
      overflow: hidden;
      margin-bottom: ${isThermal ? '8px' : '12px'};
    }
    .delivery-pane {
      background: #f9fafb;
      padding: ${isThermal ? '7px 9px' : '10px 12px'};
    }
    .cod-hero-pane {
      background: #111827;
      color: #ffffff;
      padding: ${isThermal ? '7px 9px' : '10px 12px'};
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .micro-label {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #6b7280;
      margin: 0 0 3px 0;
    }
    .cod-hero-label {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #d1d5db;
    }
    .cod-hero-amount {
      font-size: ${isThermal ? '17px' : '22px'};
      font-weight: 800;
      color: #ffffff;
      margin: 2px 0;
    }
    .cod-hero-meta {
      font-size: 9.5px;
      color: #e5e7eb;
    }
    .hub-pill {
      display: inline-block;
      margin-top: 4px;
      padding: 1.5px 6px;
      border-radius: 4px;
      background: rgba(255, 255, 255, 0.14);
      color: #ffffff;
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
    }
    .delivery-pane p {
      margin: 1.5px 0;
      font-size: ${isThermal ? '10.5px' : '12px'};
    }
    .items-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: ${isThermal ? '8px' : '12px'};
    }
    .items-table thead th {
      background: #f3f4f6;
      border-bottom: 1px solid #d1d5db;
      padding: ${isThermal ? '5px 6px' : '6px 8px'};
      text-align: left;
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #374151;
    }
    .items-table thead th:first-child { border-radius: 4px 0 0 4px; }
    .items-table thead th:last-child { border-radius: 0 4px 4px 0; }
    .items-table td {
      padding: ${isThermal ? '5px 6px' : '6px 8px'};
      border-bottom: 1px solid #e5e7eb;
      font-size: ${isThermal ? '10px' : '12px'};
    }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .totals-section {
      display: flex;
      justify-content: flex-end;
      margin-bottom: ${isThermal ? '8px' : '12px'};
    }
    .totals-table {
      width: ${isThermal ? '68%' : '46%'};
      border-collapse: collapse;
    }
    .totals-table td {
      border: none;
      padding: 2.5px 6px;
      font-size: ${isThermal ? '10.5px' : '12px'};
    }
    .totals-divider td {
      border-top: 1px solid #d1d5db;
      padding-top: 4px;
    }
    .cod-highlight td {
      background: #111827;
      color: #ffffff;
      font-weight: 800;
      font-size: ${isThermal ? '11.5px' : '13px'};
      padding: 4px 6px;
    }
    .courier-note-box {
      border-left: 3px solid #111827;
      background: #f8fafc;
      border-radius: 0 4px 4px 0;
      padding: 6px 8px;
      margin-bottom: 8px;
    }
    .courier-note-label {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #334155;
      margin-bottom: 2px;
    }
    .courier-note-text {
      font-size: ${isThermal ? '10px' : '11px'};
      color: #111827;
      font-weight: 600;
    }
    .tracking-box {
      border: 1px dashed #9ca3af;
      border-radius: 4px;
      padding: 6px;
      margin-bottom: 8px;
      text-align: center;
    }
    .tracking-label {
      font-size: 9.5px;
      font-weight: 700;
      color: #4b5563;
      text-transform: uppercase;
    }
    .tracking-barcode {
      max-width: 190px;
      margin: 0 auto;
    }
    .footer {
      border-top: 1px solid #e5e7eb;
      padding-top: 7px;
      text-align: center;
      color: #6b7280;
    }
    .footer p { margin: 2px 0; }
    .footer-primary { font-size: ${isThermal ? '10px' : '11px'}; font-weight: 600; color: #111827; }
    .footer-terms { font-size: 9px; color: #6b7280; }
    .footer-meta { font-size: 8px; color: #9ca3af; }
  </style>
</head>
<body>
  <div class="accent-bar"></div>
  <div class="header">
    <div>
      ${safeLogoUrl ? `<img src="${escapeHtml(safeLogoUrl)}" alt="${safeStoreName}" style="max-height:34px;max-width:150px;object-fit:contain;display:block;margin-bottom:4px;" />` : ''}
      <h1 class="brand-title">${safeStoreName}</h1>
      ${contactParts.length > 0 ? `<div class="brand-subtitle">${contactParts.join(' · ')}</div>` : ''}
      <div class="pill-row">
        <span class="badge">Memo: ${safeMemoCode}</span>
        <span class="badge" style="background:#f3f4f6;color:#111827;border:1px solid #d1d5db;">#${safeOrderId} · ${formattedDate}</span>
        ${data.courier?.provider ? `<span class="badge badge-courier">${escapeHtml(data.courier.provider)}</span>` : ''}
      </div>
    </div>
    ${barcodeSvg ? `<div class="barcode-container">${barcodeSvg}</div>` : ''}
  </div>

  <div class="split-card">
    <div class="delivery-pane">
      <div class="micro-label">Delivery Details</div>
      <p><strong>${escapeHtml(data.customer.name)}</strong></p>
      <p class="mono"><strong>${escapeHtml(data.customer.phone)}</strong></p>
      <p>${escapeHtml(data.customer.address)}${data.customer.city ? `, ${escapeHtml(data.customer.city)}` : ''}</p>
      ${data.courier?.trackingCode ? `<p class="mono" style="font-size:9.5px;color:#4b5563;">Tracking: ${escapeHtml(data.courier.trackingCode)}</p>` : ''}
    </div>
    <div class="cod-hero-pane">
      <div>
        <div class="cod-hero-label">${isPaidInFull ? 'PAID IN FULL' : 'CASH ON DELIVERY'}</div>
        <div class="cod-hero-amount mono">${isPaidInFull ? 'PAID' : `৳${codAmountNum.toFixed(2)}`}</div>
      </div>
      <div>
        <div class="cod-hero-meta">Order: <span class="mono">#${safeOrderId}</span></div>
        ${data.customer.city ? `<span class="hub-pill">${escapeHtml(data.customer.city)} HUB</span>` : ''}
      </div>
    </div>
  </div>

  <table class="items-table">
    <thead>
      <tr>
        <th>Item Description</th>
        ${fields.showSKU ? '<th>SKU</th>' : ''}
        <th class="text-center">Qty</th>
        ${fields.showUnitPrice ? '<th class="text-right">Rate</th>' : ''}
        <th class="text-right">Total</th>
      </tr>
    </thead>
    <tbody>
      ${data.items.map(item => `
        <tr>
          <td><strong>${escapeHtml(item.productTitle)}</strong></td>
          ${fields.showSKU ? `<td class="mono">${escapeHtml(item.sku)}</td>` : ''}
          <td class="text-center mono">${Number(item.quantity) || 0}</td>
          ${fields.showUnitPrice ? `<td class="text-right mono">৳${(Number(item.unitPrice) || 0).toFixed(2)}</td>` : ''}
          <td class="text-right mono"><strong>৳${(Number(item.total) || 0).toFixed(2)}</strong></td>
        </tr>
      `).join('')}
    </tbody>
  </table>

  <div class="totals-section">
    <table class="totals-table">
      ${totalsRowsHtml}
    </table>
  </div>

  ${courierNoteHtml}
  ${trackingSlipHtml}
  ${footerHtml}
</body>
</html>
  `.trim();
}
