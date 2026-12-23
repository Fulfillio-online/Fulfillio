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

function formatReceiptAmount(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDateToReceipt(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  const hours24 = date.getHours();
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = String(hours24 % 12 || 12).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hours12}:${minutes} ${period}`;
}

function formatReceiptDateTime(raw?: string): string {
  if (!raw || !raw.trim()) {
    return formatDateToReceipt(new Date());
  }
  const trimmed = raw.trim();
  const looksIso = /^\d{4}-\d{2}-\d{2}([T\s].*)?$/.test(trimmed);
  if (!looksIso) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed;
  }
  return formatDateToReceipt(parsed);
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
    variantLabel?: string;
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
    advancePaymentMethod?: string;
    paymentMethod?: string;
    paymentStatus?: string;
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
  orderDate?: string;
  compiledAt: string;
}

export function compileInvoiceHtml(data: InvoiceTemplateData): string {
  const header = data.template?.header || ({} as any);
  const fields = data.template?.fields || ({ showBarcode: true, showSKU: true, showUnitPrice: true, showCourierSlip: true } as any);
  const footer = data.template?.footer || ({} as any);
  const paperSize = data.template?.paperSize || MemoPaperSize.A4;
  const isPos80 = paperSize === MemoPaperSize.POS_80MM;
  const isThermal4x6 = paperSize === MemoPaperSize.THERMAL_4X6;
  const isA5 = paperSize === MemoPaperSize.A5;

  const pageSizeCss = isPos80
    ? '80mm auto'
    : isThermal4x6
      ? '4in 6in'
      : isA5
        ? 'A5'
        : 'A4';
  const pageMarginCss = isPos80 ? '3mm' : isThermal4x6 ? '4mm' : isA5 ? '10mm' : '12mm';
  const maxWidthCss = isPos80 ? '78mm' : isThermal4x6 ? '4in' : isA5 ? '148mm' : '560px';
  const bodyFontSize = isPos80 ? '10.5px' : isThermal4x6 ? '11.5px' : isA5 ? '12.5px' : '13.5px';
  const brandFontSize = isPos80 ? '14px' : isThermal4x6 ? '16px' : isA5 ? '18px' : '20px';
  const totalFontSize = isPos80 ? '12.5px' : isThermal4x6 ? '13.5px' : isA5 ? '14.5px' : '16px';
  const bodyPadding = isPos80 ? '8px 6px' : isThermal4x6 ? '12px 10px' : isA5 ? '16px 14px' : '20px 18px';

  const brandColor = sanitizeCssColor(header.brandColor || (data.template as any)?.accentColor);
  const safeLogoUrl = header.showLogo !== false
    ? sanitizeInvoiceMediaUrl(header.logoUrl || (data.template as any)?.logoUrl)
    : '';
  const safeStoreName = escapeHtml(
    header.storeName || (data.template as any)?.resellerName || data.merchant?.name || 'Fulfillio Store',
  );
  const rawAddress = String(header.address || (data.template as any)?.address || data.merchant?.address || '').trim();
  const rawPhone = String(header.phone || (data.template as any)?.phone || data.merchant?.phone || '').trim();
  const rawEmail = String(header.email || (data.template as any)?.email || '').trim();

  const rawOrderId = String(data.orderId || '').replace(/^#/, '').trim();
  const safeOrderId = escapeHtml(rawOrderId);
  const safeMemoCode = escapeHtml(String(data.memoCode || '').trim());
  const formattedDate = escapeHtml(formatReceiptDateTime(data.orderDate || data.compiledAt));

  const cleanCity = String(data.customer?.city || '').trim();
  const cleanCustomerAddress = String(data.customer?.address || '').trim();
  const displayCustomerAddress =
    cleanCity &&
    cleanCustomerAddress &&
    !cleanCustomerAddress.toLowerCase().includes(cleanCity.toLowerCase())
      ? `${cleanCustomerAddress}, ${cleanCity}`
      : cleanCustomerAddress || cleanCity;

  const cleanCourierProvider =
    data.courier?.provider &&
    data.courier.provider.trim() &&
    data.courier.provider.trim().toUpperCase() !== 'STANDARD'
      ? data.courier.provider.trim()
      : '';
  const cleanTrackingCode =
    data.courier?.trackingCode &&
    data.courier.trackingCode.trim() &&
    data.courier.trackingCode.trim().toUpperCase() !== 'PENDING'
      ? data.courier.trackingCode.trim()
      : '';
  const courierLine = [cleanCourierProvider, cleanTrackingCode].filter(Boolean).join(' · ');

  const barcodeSvg = fields.showBarcode
    ? generateSvgBarcode(rawOrderId.substring(0, 16), isPos80 ? 30 : 38)
    : '';
  const trackingBarcodeSvg = cleanTrackingCode
    ? generateSvgBarcode(cleanTrackingCode, isPos80 ? 28 : 32)
    : '';

  const subtotalNum = Number(data.financials.subtotal ?? data.financials.totalAmount) || 0;
  const deliveryFeeNum = Number(data.financials.deliveryFee) || 0;
  const discountNum = Number(data.financials.discount) || 0;
  const packagingCostNum = Number(data.financials.packagingCost) || 0;
  const advanceNum = Number(data.financials.advancePayment) || 0;
  const totalAmountNum = Number(data.financials.totalAmount) || 0;
  const codAmountNum = Number(data.financials.codAmount) || 0;

  const isPaidInFull =
    data.financials.paymentStatus === 'Paid' ||
    (codAmountNum <= 0 && totalAmountNum > 0);
  const isPartialAdvance = !isPaidInFull && advanceNum > 0 && codAmountNum > 0;

  const safeCourierNote = data.courierNote?.trim() ? escapeHtml(data.courierNote.trim()) : '';
  const primaryNote = String(
    (data.template as any)?.note || footer.note || footer.thankYouMessage || '',
  ).trim();
  const secondaryTerms = String(footer.terms || '').trim();

  const itemsList = Array.isArray(data.items) ? data.items : [];
  const itemsHtml = itemsList.length > 0
    ? itemsList.map((item) => {
        const cleanVariant = String(item.variantLabel || '').trim();
        const showVariant =
          cleanVariant &&
          cleanVariant.toLowerCase() !== 'standard' &&
          cleanVariant.toUpperCase() !== 'STD' &&
          cleanVariant.toUpperCase() !== 'FREE';
        const displayTitle = showVariant
          ? `${escapeHtml(item.productTitle)} — ${escapeHtml(cleanVariant)}`
          : escapeHtml(item.productTitle);
        const qty = Number(item.quantity) || 0;
        const unitPrice = Number(item.unitPrice) || 0;
        const lineTotal = Number(item.total) || 0;
        return `
      <div class="pos-item-row item-block">
        <div class="item-title">${displayTitle}</div>
        ${fields.showSKU && item.sku ? `<div class="item-sku">${escapeHtml(item.sku)}</div>` : ''}
        <div class="item-calc">
          <span>${fields.showUnitPrice ? `${qty} pcs × ${formatReceiptAmount(unitPrice)}` : `${qty} pcs`}</span>
          <span class="bold">${formatReceiptAmount(lineTotal)}</span>
        </div>
      </div>
        `;
      }).join('')
    : '<p class="empty-items">No line items recorded</p>';

  const paymentHtml = isPaidInFull
    ? `
      <div class="kv">
        <span class="kv-label">${escapeHtml(data.financials.advancePaymentMethod || data.financials.paymentMethod || 'Paid')}</span>
        <span class="kv-val">${formatReceiptAmount(totalAmountNum)}</span>
      </div>
      <div class="kv">
        <span class="kv-label bold">Paid</span>
        <span class="kv-val bold">${formatReceiptAmount(totalAmountNum)}</span>
      </div>
    `
    : isPartialAdvance
      ? `
      <div class="kv">
        <span class="kv-label">Advance${data.financials.advancePaymentMethod ? ` (${escapeHtml(data.financials.advancePaymentMethod)})` : ''}</span>
        <span class="kv-val">${formatReceiptAmount(advanceNum)}</span>
      </div>
      <div class="kv">
        <span class="kv-label bold">COD Payable</span>
        <span class="kv-val bold">${formatReceiptAmount(codAmountNum)}</span>
      </div>
      `
      : `
      <div class="kv">
        <span class="kv-label">Cash on Delivery</span>
        <span class="kv-val">${formatReceiptAmount(codAmountNum)}</span>
      </div>
      <div class="kv">
        <span class="kv-label bold">COD Payable</span>
        <span class="kv-val bold">${formatReceiptAmount(codAmountNum)}</span>
      </div>
      `;

  const courierNoteHtml = safeCourierNote && fields.showCustomerNotes !== false ? `
    <hr class="divider" />
    <div class="courier-note">
      <span class="bold">Courier Delivery Note:</span> ${safeCourierNote}
    </div>
  ` : '';

  const trackingSlipHtml = trackingBarcodeSvg && fields.showCourierSlip ? `
    <hr class="divider" />
    <div class="barcode-wrap">${trackingBarcodeSvg}</div>
  ` : '';

  const docTitle = isPos80 ? `Receipt - ${safeOrderId}` : `Invoice - ${safeOrderId}`;

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${docTitle}</title>
  <style>
    :root {
      --brand-accent: ${brandColor};
    }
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
      padding: ${bodyPadding};
      max-width: ${maxWidthCss};
      color: #111827;
      font-size: ${bodyFontSize};
      line-height: 1.45;
      background: #ffffff;
    }
    .header {
      text-align: center;
      padding-bottom: 2px;
    }
    .logo {
      max-height: 40px;
      max-width: 140px;
      object-fit: contain;
      display: block;
      margin: 0 auto 6px auto;
    }
    .brand-title {
      font-size: ${brandFontSize};
      font-weight: 700;
      color: #000000;
      margin: 0 0 2px 0;
      line-height: 1.25;
    }
    .brand-line {
      color: #1f2937;
      margin: 1px 0;
      word-break: break-word;
      font-variant-numeric: tabular-nums;
    }
    .divider {
      border: none;
      border-top: 1px dashed #6b7280;
      margin: 10px 0;
    }
    .kv {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      margin: 2px 0;
    }
    .kv-label {
      color: #374151;
      flex-shrink: 0;
    }
    .kv-val {
      color: #111827;
      text-align: right;
      word-break: break-word;
      font-variant-numeric: tabular-nums;
    }
    .bold {
      font-weight: 700;
      color: #000000;
    }
    .item-block {
      margin-bottom: 8px;
    }
    .item-block:last-child {
      margin-bottom: 0;
    }
    .item-title {
      font-weight: 700;
      color: #000000;
      line-height: 1.35;
      word-break: break-word;
    }
    .item-sku {
      color: #374151;
      margin-top: 1px;
      word-break: break-all;
    }
    .item-calc {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      margin-top: 2px;
      font-variant-numeric: tabular-nums;
    }
    .empty-items {
      text-align: center;
      color: #4b5563;
      margin: 4px 0;
    }
    .total-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
      font-size: ${totalFontSize};
      font-weight: 700;
      color: #000000;
      margin-top: 4px;
      font-variant-numeric: tabular-nums;
    }
    .courier-note {
      color: #111827;
      line-height: 1.35;
      word-break: break-word;
    }
    .barcode-wrap {
      max-width: ${isPos80 ? '170px' : '210px'};
      margin: 6px auto 0 auto;
    }
    .footer {
      text-align: center;
      color: #1f2937;
    }
    .footer p {
      margin: 3px 0;
      word-break: break-word;
    }
    .footer-note {
      white-space: pre-line;
      line-height: 1.35;
    }
    .footer-lines {
      color: #374151;
      font-variant-numeric: tabular-nums;
    }
  </style>
</head>
<body>
  <div class="header">
    ${safeLogoUrl ? `<img src="${escapeHtml(safeLogoUrl)}" alt="${safeStoreName}" class="logo" />` : ''}
    <h1 class="brand-title">${safeStoreName}</h1>
    ${rawAddress ? `<div class="brand-line">${escapeHtml(rawAddress)}</div>` : ''}
    ${rawPhone ? `<div class="brand-line">${escapeHtml(rawPhone)}</div>` : ''}
    ${rawEmail ? `<div class="brand-line">${escapeHtml(rawEmail)}</div>` : ''}
  </div>

  <hr class="divider" />

  <div class="pos-deliver-box">
    <div class="kv"><span class="kv-label">Invoice</span><span class="kv-val bold">${safeOrderId}</span></div>
    <div class="kv"><span class="kv-label">Date</span><span class="kv-val">${formattedDate}</span></div>
    ${safeMemoCode ? `<div class="kv"><span class="kv-label">Memo</span><span class="kv-val">${safeMemoCode}</span></div>` : ''}
    ${courierLine ? `<div class="kv"><span class="kv-label">Courier</span><span class="kv-val">${escapeHtml(courierLine)}</span></div>` : ''}
    <div class="kv"><span class="kv-label">Customer</span><span class="kv-val">${escapeHtml(data.customer.name)}</span></div>
    ${data.customer.phone ? `<div class="kv"><span class="kv-label">Phone</span><span class="kv-val">${escapeHtml(data.customer.phone)}</span></div>` : ''}
    ${displayCustomerAddress ? `<div class="kv"><span class="kv-label">Address</span><span class="kv-val">${escapeHtml(displayCustomerAddress)}</span></div>` : ''}
    ${barcodeSvg ? `<div class="barcode-wrap">${barcodeSvg}</div>` : ''}
  </div>

  <hr class="divider" />

  <div>
    ${itemsHtml}
  </div>

  <hr class="divider" />

  <div>
    <div class="kv"><span class="kv-label">Subtotal</span><span class="kv-val">${formatReceiptAmount(subtotalNum)}</span></div>
    ${deliveryFeeNum > 0 ? `<div class="kv"><span class="kv-label">Delivery</span><span class="kv-val">${formatReceiptAmount(deliveryFeeNum)}</span></div>` : ''}
    ${discountNum > 0 ? `<div class="kv"><span class="kv-label">Discount</span><span class="kv-val">−${formatReceiptAmount(discountNum)}</span></div>` : ''}
    ${packagingCostNum > 0 ? `<div class="kv"><span class="kv-label">Packaging</span><span class="kv-val">${formatReceiptAmount(packagingCostNum)}</span></div>` : ''}
    <div class="total-row"><span>TOTAL (BDT)</span><span>${formatReceiptAmount(totalAmountNum)}</span></div>
  </div>

  <hr class="divider" />

  <div>
    ${paymentHtml}
  </div>

  ${courierNoteHtml}
  ${trackingSlipHtml}

  <hr class="divider" />

  <div class="footer">
    ${primaryNote ? `<p class="footer-note">${escapeHtml(primaryNote)}</p>` : ''}
    ${secondaryTerms && secondaryTerms !== primaryNote ? `<p class="footer-note">${escapeHtml(secondaryTerms)}</p>` : ''}
    <p class="footer-lines">${itemsList.length} line(s)</p>
  </div>
</body>
</html>
  `.trim();
}
