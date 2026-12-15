import {
  EarningsChartBucketDto,
  EarningsChartPeriod,
  FinanceEntryCategory,
  FinanceEntryType,
  OrderEarningDto,
  OrderEarningStatus,
  PayoutMethod,
  PayoutRequestDto,
  PayoutRequestStatus,
} from '@fulfillio/contracts';

export const DAY_MS = 24 * 60 * 60 * 1000;

export interface CourierRateConfig {
  insideDhakaRate: number;
  outsideDhakaRate: number;
  codChargePercent?: number;
}

export const DEFAULT_COURIER_RATES: CourierRateConfig = {
  insideDhakaRate: 60,
  outsideDhakaRate: 120,
  codChargePercent: 1,
};

export function resolveCourierDeliveryFee(
  order: any,
  courierRatesByProvider?: Map<string, CourierRateConfig> | Record<string, CourierRateConfig>,
): number {
  const customerDeliveryFee = round2(Math.max(0, Number(order?.deliveryFee) || 0));
  const providerKey = String(order?.courierProvider || '').trim().toUpperCase();
  const providerRates =
    courierRatesByProvider instanceof Map
      ? courierRatesByProvider.get(providerKey)
      : courierRatesByProvider?.[providerKey];

  const insideRate = round2(
    Math.max(0, Number(providerRates?.insideDhakaRate ?? DEFAULT_COURIER_RATES.insideDhakaRate)),
  );
  const outsideRate = round2(
    Math.max(0, Number(providerRates?.outsideDhakaRate ?? DEFAULT_COURIER_RATES.outsideDhakaRate)),
  );

  const cityText = String(order?.city || '').trim().toLowerCase();
  const addressText = String(order?.customerAddress || '').trim().toLowerCase();
  const isInsideDhaka = cityText
    ? cityText.includes('dhaka')
    : !addressText || addressText.includes('dhaka');
  const courierBaseRate = isInsideDhaka ? insideRate : outsideRate;

  return round2(Math.max(customerDeliveryFee, courierBaseRate));
}
export const VALID_PAYOUT_METHODS = new Set<string>(Object.values(PayoutMethod));
export const VALID_FINANCE_TYPES = new Set<string>(Object.values(FinanceEntryType));
export const VALID_EXPENSE_CATEGORIES = new Set<string>([
  FinanceEntryCategory.RENT,
  FinanceEntryCategory.SALARY,
  FinanceEntryCategory.COURIER_COST,
  FinanceEntryCategory.PACKAGING_PURCHASE,
  FinanceEntryCategory.UTILITY_MISC,
]);
export const VALID_INCOME_CATEGORIES = new Set<string>([
  FinanceEntryCategory.STORAGE_FEE,
  FinanceEntryCategory.OTHER_INCOME,
]);

export const EXPENSE_CATEGORY_META: Array<{
  category: FinanceEntryCategory;
  label: string;
}> = [
  { category: FinanceEntryCategory.RENT, label: 'Warehouse & Office Rent' },
  { category: FinanceEntryCategory.SALARY, label: 'Staff Payroll & Salaries' },
  { category: FinanceEntryCategory.COURIER_COST, label: 'Courier Bill Settlement' },
  { category: FinanceEntryCategory.PACKAGING_PURCHASE, label: 'Packaging Materials' },
  { category: FinanceEntryCategory.UTILITY_MISC, label: 'Utilities, Tech & Misc' },
];

export function round2(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function computeOrderEarningNumbers(
  order: any,
  merchant: any,
  courierRatesByProvider?: Map<string, CourierRateConfig> | Record<string, CourierRateConfig>,
) {
  const items = Array.isArray(order.items) ? order.items : [];
  const itemsSum = round2(
    items.reduce(
      (sum: number, item: any) =>
        sum + (Number(item.unitPrice) || 0) * (Number(item.quantity) || 1),
      0,
    ),
  );

  const customerDeliveryFee = round2(Math.max(0, Number(order.deliveryFee) || 0));
  const discount = round2(Math.max(0, Number(order.discount) || 0));
  const computedFromItems =
    itemsSum > 0 ? round2(Math.max(0, itemsSum + customerDeliveryFee - discount)) : 0;

  const rawTotal = Number(order.totalAmount) || 0;
  const hasExplicitCod =
    order.codAmount !== null &&
    order.codAmount !== undefined &&
    order.codAmount !== '' &&
    Number.isFinite(Number(order.codAmount));
  const rawCod = hasExplicitCod ? round2(Math.max(0, Number(order.codAmount))) : 0;
  const orderBill = round2(
    computedFromItems > 0 ? computedFromItems : rawTotal > 0 ? rawTotal : rawCod,
  );

  const advancePayment = round2(Math.max(0, Number(order.advancePayment) || 0));
  const normalizedPaymentStatus = String(order.paymentStatus || '').trim().toLowerCase();
  const normalizedPaymentMethod = String(order.paymentMethod || '').trim().toLowerCase();
  const isMarkedFullPrepaid =
    normalizedPaymentStatus === 'paid' ||
    normalizedPaymentStatus === 'prepaid' ||
    normalizedPaymentStatus === 'full paid' ||
    normalizedPaymentStatus === 'fully paid' ||
    normalizedPaymentMethod.includes('100% advance') ||
    normalizedPaymentMethod === 'full paid' ||
    normalizedPaymentMethod === 'prepaid';
  const isZeroCodPrepaid = hasExplicitCod && rawCod === 0 && orderBill > 0;

  const codCollected =
    advancePayment > 0
      ? round2(Math.max(0, orderBill - advancePayment))
      : isMarkedFullPrepaid || isZeroCodPrepaid
        ? 0
        : orderBill;
  const grossAmount = codCollected;

  const deliveryFee = resolveCourierDeliveryFee(order, courierRatesByProvider);
  const handlingFee = round2(Number(merchant?.baseHandlingFee) || 0);
  const packagingFee = round2(Number(order.packagingCost) || 0);
  const feeAmount = round2(deliveryFee + handlingFee + packagingFee);
  const netAmount = round2(grossAmount - feeAmount);

  const itemSummary =
    items.length > 0
      ? items
          .map((it: any) => {
            const title = it.productTitle || 'Order Item';
            const variant =
              it.variantLabel && it.variantLabel !== 'Standard'
                ? ` (${it.variantLabel})`
                : '';
            const unitPrice = Number(it.unitPrice) || 0;
            const priceSuffix =
              unitPrice > 0 ? ` (@৳${unitPrice.toLocaleString()})` : '';
            return `${title}${variant} x ${it.quantity || 1}${priceSuffix}`;
          })
          .join(', ')
      : `Order ${order.externalOrderId || order.id}`;

  const orderNumber = String(order.externalOrderId || order.id || '').replace(/^#/, '');
  const cleanRefBase = orderNumber.replace(/[^a-zA-Z0-9-]/g, '').toUpperCase();
  const compactOrderId = String(order.id || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const orderUniqueSuffix =
    compactOrderId.length > 10
      ? `${compactOrderId.slice(0, 6)}${compactOrderId.slice(-4)}`
      : compactOrderId || 'ORD';
  const merchantTag = String(merchant?.merchantCode || order.merchantId || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 8);
  const transactionRef = cleanRefBase && cleanRefBase !== compactOrderId
    ? `TXN-${merchantTag ? `${merchantTag}-` : ''}${cleanRefBase}-${orderUniqueSuffix}`
    : `TXN-${merchantTag ? `${merchantTag}-` : ''}${orderUniqueSuffix}`;

  return {
    transactionRef,
    orderNumber,
    itemSummary,
    grossAmount,
    deliveryFee,
    handlingFee,
    packagingFee,
    feeAmount,
    netAmount,
  };
}

export function mapEarningToDto(e: any, nowMs: number = Date.now()): OrderEarningDto {
  const claimableAtDate = new Date(e.claimableAt);
  const remainingMs = Math.max(0, claimableAtDate.getTime() - nowMs);
  return {
    id: e.id,
    transactionRef: e.transactionRef,
    merchantId: e.merchantId,
    merchantCode: e.merchant?.merchantCode,
    merchantName: e.merchant?.businessName,
    orderId: e.orderId,
    orderNumber: e.orderNumber,
    customerName: e.order?.customerName,
    itemSummary: e.itemSummary,
    grossAmount: Number(e.grossAmount),
    deliveryFee: Number(e.deliveryFee),
    handlingFee: Number(e.handlingFee),
    packagingFee: Number(e.packagingFee),
    feeAmount: Number(e.feeAmount),
    netAmount: Number(e.netAmount),
    status: e.status as OrderEarningStatus,
    returnWindowDays: Number(e.returnWindowDays) || 3,
    completedAt: new Date(e.completedAt).toISOString(),
    claimableAt: claimableAtDate.toISOString(),
    claimedAt: e.claimedAt ? new Date(e.claimedAt).toISOString() : undefined,
    refundedAt: e.refundedAt ? new Date(e.refundedAt).toISOString() : undefined,
    refundReason: e.refundReason || undefined,
    releasedByAdmin: Boolean(e.releasedByAdmin),
    remainingMs,
    isReturnWindowOver: remainingMs === 0,
  };
}

export function mapPayoutRequestToDto(r: any): PayoutRequestDto {
  return {
    id: r.id,
    requestCode: r.requestCode,
    merchantId: r.merchantId,
    merchantCode: r.merchant?.merchantCode || '',
    merchantName: r.merchant?.businessName || 'Merchant',
    ownerName: r.accountHolder || r.merchant?.ownerName || 'Store Owner',
    amount: Number(r.amount),
    method: r.method as PayoutMethod,
    provider: r.provider,
    accountNumber: r.accountNumber,
    accountHolder: r.accountHolder || undefined,
    branchName: r.branchName || undefined,
    routingNumber: r.routingNumber || undefined,
    remarks: r.remarks || undefined,
    status: r.status as PayoutRequestStatus,
    rejectionReason: r.rejectionReason || undefined,
    requestedAt: new Date(r.requestedAt).toISOString(),
    reviewedAt: r.reviewedAt ? new Date(r.reviewedAt).toISOString() : undefined,
    trxId: r.trxId || undefined,
    proofDocumentUrl: r.proofDocumentUrl || undefined,
    proofDocumentName: r.proofDocumentName || undefined,
    proofDocumentMime: r.proofDocumentMime || undefined,
    proofChannel: r.proofChannel || undefined,
    proofNotes: r.proofNotes || undefined,
    proofChecksum: r.proofChecksum || undefined,
    paidAt: r.paidAt ? new Date(r.paidAt).toISOString() : undefined,
    paidByAdminName: r.paidByAdminName || undefined,
  };
}

export function computeBalances(earnings: any[], payoutRequests: any[], settlements: any[] = []) {
  const pendingEarnings = round2(
    earnings
      .filter((e) => e.status === 'PENDING')
      .reduce((sum, e) => sum + Number(e.netAmount), 0),
  );
  const readyToClaim = round2(
    earnings
      .filter((e) => e.status === 'READY_TO_CLAIM')
      .reduce((sum, e) => sum + Number(e.netAmount), 0),
  );
  const totalClaimed = round2(
    earnings
      .filter((e) => e.status === 'CLAIMED')
      .reduce((sum, e) => sum + Number(e.netAmount), 0),
  );
  const totalRefunded = round2(
    earnings
      .filter((e) => e.status === 'REFUNDED')
      .reduce((sum, e) => sum + Number(e.netAmount), 0),
  );

  const upcomingPayout = round2(
    payoutRequests
      .filter((r) => r.status === 'PENDING' || r.status === 'ACCEPTED')
      .reduce((sum, r) => sum + Number(r.amount), 0),
  );
  const paidRequests = payoutRequests.filter((r) => r.status === 'PAID');
  const legacyPaidSettlements = (settlements || []).filter(
    (s) => s.isPaid && !s.payoutRequestId,
  );
  const legacyPaidTotal = round2(
    legacyPaidSettlements.reduce((sum, s) => sum + Number(s.netPayout), 0),
  );
  const totalPaidOut = round2(
    paidRequests.reduce((sum, r) => sum + Number(r.amount), 0) + legacyPaidTotal,
  );

  const reservedOrPaid = round2(upcomingPayout + totalPaidOut);
  const rawAvailable = round2(totalClaimed - reservedOrPaid);
  const availableBalance = round2(Math.max(0, rawAvailable));
  const clawbackDeficit = rawAvailable < 0 ? round2(Math.abs(rawAvailable)) : 0;
  const withdrawableTotal = round2(Math.max(0, rawAvailable + readyToClaim));

  return {
    pendingEarnings,
    readyToClaim,
    totalClaimed,
    totalRefunded,
    upcomingPayout,
    totalPaidOut,
    reservedOrPaid,
    rawAvailable,
    availableBalance,
    clawbackDeficit,
    withdrawableTotal,
    paidPayoutsCount: paidRequests.length + legacyPaidSettlements.length,
  };
}

export function getNextScheduledPayoutDate(frequency?: string): string {
  const freq = (frequency || 'Weekly').toLowerCase();
  const now = new Date();

  if (freq.includes('on-demand') || freq.includes('manual')) {
    return 'On-Demand (Request Anytime)';
  }

  if (freq.includes('monthly')) {
    const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return next.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }

  if (freq.includes('bi-weekly') || freq.includes('biweekly')) {
    const day = now.getDate();
    const target =
      day < 15
        ? new Date(now.getFullYear(), now.getMonth(), 15)
        : new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return target.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }

  // Weekly (Every Friday)
  const dayOfWeek = now.getDay(); // 0=Sun..5=Fri
  let daysUntilFriday = (5 - dayOfWeek + 7) % 7;
  if (daysUntilFriday === 0) daysUntilFriday = 7;
  const nextFriday = new Date(now.getTime() + daysUntilFriday * DAY_MS);
  return nextFriday.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function buildChartData(earnings: any[], period: EarningsChartPeriod) {
  const now = new Date();
  const active = earnings.filter((e) => e.status !== 'REFUNDED');
  const refunded = earnings.filter((e) => e.status === 'REFUNDED');

  const filterByWindow = (list: any[], start: Date, end: Date) =>
    list.filter((e) => {
      const d = new Date(e.completedAt);
      return d >= start && d <= end;
    });

  let periodEarnings = active;
  let periodRefundedRows = refunded;
  const buckets: EarningsChartBucketDto[] = [];

  if (period === 'THIS_MONTH') {
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    periodEarnings = filterByWindow(active, monthStart, monthEnd);
    periodRefundedRows = filterByWindow(refunded, monthStart, monthEnd);

    for (let w = 0; w < 4; w++) {
      const startDay = w * 7 + 1;
      const endDay = w === 3 ? 31 : (w + 1) * 7;
      const inWeek = periodEarnings.filter((e) => {
        const day = new Date(e.completedAt).getDate();
        return day >= startDay && day <= endDay;
      });
      buckets.push({
        label: `Week ${w + 1}`,
        grossAmount: round2(inWeek.reduce((s, e) => s + Number(e.grossAmount), 0)),
        feeAmount: round2(inWeek.reduce((s, e) => s + Number(e.feeAmount), 0)),
        netAmount: round2(inWeek.reduce((s, e) => s + Number(e.netAmount), 0)),
        ordersCount: inWeek.length,
      });
    }
  } else if (period === 'LAST_30_DAYS') {
    const start = new Date(now.getTime() - 29 * DAY_MS);
    start.setHours(0, 0, 0, 0);
    periodEarnings = filterByWindow(active, start, now);
    periodRefundedRows = filterByWindow(refunded, start, now);

    for (let w = 0; w < 4; w++) {
      const bucketEnd = new Date(now.getTime() - (3 - w) * 7 * DAY_MS);
      const bucketStart = new Date(bucketEnd.getTime() - 7 * DAY_MS);
      const inBucket = periodEarnings.filter((e) => {
        const d = new Date(e.completedAt);
        return d > bucketStart && d <= bucketEnd;
      });
      buckets.push({
        label: `${bucketStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
        grossAmount: round2(inBucket.reduce((s, e) => s + Number(e.grossAmount), 0)),
        feeAmount: round2(inBucket.reduce((s, e) => s + Number(e.feeAmount), 0)),
        netAmount: round2(inBucket.reduce((s, e) => s + Number(e.netAmount), 0)),
        ordersCount: inBucket.length,
      });
    }
  } else if (period === 'LAST_6_MONTHS') {
    const start = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0, 0);
    periodEarnings = filterByWindow(active, start, now);
    periodRefundedRows = filterByWindow(refunded, start, now);

    for (let m = 5; m >= 0; m--) {
      const target = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const inMonth = periodEarnings.filter((e) => {
        const d = new Date(e.completedAt);
        return d.getFullYear() === target.getFullYear() && d.getMonth() === target.getMonth();
      });
      buckets.push({
        label: target.toLocaleDateString('en-US', { month: 'short' }),
        grossAmount: round2(inMonth.reduce((s, e) => s + Number(e.grossAmount), 0)),
        feeAmount: round2(inMonth.reduce((s, e) => s + Number(e.feeAmount), 0)),
        netAmount: round2(inMonth.reduce((s, e) => s + Number(e.netAmount), 0)),
        ordersCount: inMonth.length,
      });
    }
  } else {
    // ALL_TIME: group by month over last 6 active months or current 6 months
    const monthKeys = new Map<string, { label: string; sortKey: number; rows: any[] }>();
    for (const e of periodEarnings) {
      const d = new Date(e.completedAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!monthKeys.has(key)) {
        monthKeys.set(key, {
          label: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
          sortKey: new Date(d.getFullYear(), d.getMonth(), 1).getTime(),
          rows: [],
        });
      }
      monthKeys.get(key)!.rows.push(e);
    }

    const sorted = Array.from(monthKeys.values())
      .sort((a, b) => a.sortKey - b.sortKey)
      .slice(-6);

    if (sorted.length === 0) {
      for (let m = 5; m >= 0; m--) {
        const target = new Date(now.getFullYear(), now.getMonth() - m, 1);
        buckets.push({
          label: target.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
          grossAmount: 0,
          feeAmount: 0,
          netAmount: 0,
          ordersCount: 0,
        });
      }
    } else {
      for (const entry of sorted) {
        buckets.push({
          label: entry.label,
          grossAmount: round2(entry.rows.reduce((s, e) => s + Number(e.grossAmount), 0)),
          feeAmount: round2(entry.rows.reduce((s, e) => s + Number(e.feeAmount), 0)),
          netAmount: round2(entry.rows.reduce((s, e) => s + Number(e.netAmount), 0)),
          ordersCount: entry.rows.length,
        });
      }
    }
  }

  const periodGross = round2(
    periodEarnings.reduce((s, e) => s + Number(e.grossAmount), 0),
  );
  const periodDeliveryFees = round2(
    periodEarnings.reduce((s, e) => s + Number(e.deliveryFee), 0),
  );
  const periodHandlingAndPackagingFees = round2(
    periodEarnings.reduce(
      (s, e) => s + Number(e.handlingFee) + Number(e.packagingFee),
      0,
    ),
  );
  const periodPlatformFees = round2(
    periodEarnings.reduce((s, e) => s + Number(e.feeAmount), 0),
  );
  const periodRefunded = round2(
    periodRefundedRows.reduce((s, e) => s + Number(e.netAmount), 0),
  );
  const periodNet = round2(
    periodEarnings.reduce((s, e) => s + Number(e.netAmount), 0),
  );

  return {
    period,
    buckets,
    periodGross,
    periodDeliveryFees,
    periodHandlingAndPackagingFees,
    periodPlatformFees,
    periodRefunded,
    periodNet,
  };
}

/**
 * Called automatically when an order transitions to DELIVERED or PARTIAL_DELIVERED.
 * Places net earnings into PENDING return-window hold (or READY_TO_CLAIM if window already elapsed).
 */
