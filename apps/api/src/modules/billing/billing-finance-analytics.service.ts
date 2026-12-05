import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AdminFinanceAnalyticsDto,
  AdminOperationsActivityDto,
  AdminOperationsCourierDto,
  AdminOperationsDashboardDto,
  AdminOperationsZoneCapacityDto,
  CompanyFinanceEntryDto,
  FinanceEntryCategory,
  FinanceEntryType,
  FinanceMerchantBreakdownDto,
  FinanceTimeframePreset,
  FinanceTimeSeriesBucketDto,
  OrderEarningStatus,
  PayoutRequestStatus,
  UserRole,
} from '@fulfillio/contracts';
import { PrismaService } from '../../prisma/prisma.service';
import { BillingRepository } from './billing.repository';
import { BillingEarningsService } from './billing-earnings.service';
import {
  DAY_MS,
  EXPENSE_CATEGORY_META,
  VALID_EXPENSE_CATEGORIES,
  VALID_FINANCE_TYPES,
  VALID_INCOME_CATEGORIES,
  computeBalances,
  round2,
} from './billing-helpers';

@Injectable()
export class BillingFinanceAnalyticsService {
  constructor(
    private readonly repository: BillingRepository,
    private readonly prisma: PrismaService,
    private readonly earningsService: BillingEarningsService,
  ) {}

  private mapFinanceEntryToDto(entry: any): CompanyFinanceEntryDto {
    return {
      id: entry.id,
      entryCode: entry.entryCode,
      type: entry.type as FinanceEntryType,
      category: entry.category as FinanceEntryCategory,
      title: entry.title,
      amount: round2(Number(entry.amount)),
      entryDate: new Date(entry.entryDate).toISOString(),
      merchantId: entry.merchantId || null,
      merchantCode: entry.merchant?.merchantCode || null,
      merchantName: entry.merchant?.businessName || null,
      paymentMethod: entry.paymentMethod || null,
      referenceNo: entry.referenceNo || null,
      notes: entry.notes || null,
      createdByAdminId: entry.createdByAdminId || null,
      createdByAdminName: entry.createdByAdminName || null,
      createdAt: new Date(entry.createdAt).toISOString(),
      updatedAt: new Date(entry.updatedAt).toISOString(),
    };
  }

  private resolveFinanceDateWindow(
    presetRaw?: string,
    startDateStr?: string,
    endDateStr?: string,
  ): {
    preset: FinanceTimeframePreset;
    start: Date;
    end: Date;
    isAllTime: boolean;
    label: string;
  } {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const normalized = String(presetRaw || 'THIS_MONTH').toUpperCase();

    if (normalized === 'TODAY') {
      return {
        preset: 'TODAY',
        start: todayStart,
        end: todayEnd,
        isAllTime: false,
        label: 'Today',
      };
    }

    if (normalized === 'LAST_7_DAYS') {
      const start = new Date(todayStart.getTime() - 6 * DAY_MS);
      return {
        preset: 'LAST_7_DAYS',
        start,
        end: todayEnd,
        isAllTime: false,
        label: 'Last 7 Days',
      };
    }

    if (normalized === 'LAST_30_DAYS') {
      const start = new Date(todayStart.getTime() - 29 * DAY_MS);
      return {
        preset: 'LAST_30_DAYS',
        start,
        end: todayEnd,
        isAllTime: false,
        label: 'Last 30 Days',
      };
    }

    if (normalized === 'ALL_TIME') {
      const fallbackStart = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0, 0);
      return {
        preset: 'ALL_TIME',
        start: fallbackStart,
        end: todayEnd,
        isAllTime: true,
        label: 'All Time',
      };
    }

    if (normalized === 'CUSTOM' && startDateStr && endDateStr) {
      const parsedStart = new Date(startDateStr);
      const parsedEnd = new Date(endDateStr);
      if (!Number.isNaN(parsedStart.getTime()) && !Number.isNaN(parsedEnd.getTime())) {
        const s = new Date(
          parsedStart.getFullYear(),
          parsedStart.getMonth(),
          parsedStart.getDate(),
          0,
          0,
          0,
          0,
        );
        const e = new Date(
          parsedEnd.getFullYear(),
          parsedEnd.getMonth(),
          parsedEnd.getDate(),
          23,
          59,
          59,
          999,
        );
        const [start, end] = s.getTime() <= e.getTime() ? [s, e] : [e, s];
        const fmt = (d: Date) =>
          d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        return {
          preset: 'CUSTOM',
          start,
          end,
          isAllTime: false,
          label: `${fmt(start)} – ${fmt(end)}`,
        };
      }
    }

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    return {
      preset: 'THIS_MONTH',
      start: monthStart,
      end: monthEnd,
      isAllTime: false,
      label: now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    };
  }

  private validateAndNormalizeFinancePayload(payload: {
    type?: string;
    category?: string;
    title?: string;
    amount?: number;
    entryDate?: string;
    paymentMethod?: string;
    referenceNo?: string;
    notes?: string;
  }) {
    const type = String(payload?.type || '').trim().toUpperCase();
    if (!VALID_FINANCE_TYPES.has(type)) {
      throw new BadRequestException("Entry type must be 'EXPENSE' or 'INCOME'.");
    }

    const category = String(payload?.category || '').trim().toUpperCase();
    if (type === FinanceEntryType.EXPENSE && !VALID_EXPENSE_CATEGORIES.has(category)) {
      throw new BadRequestException(
        `Invalid expense category '${category}'. Allowed: RENT, SALARY, COURIER_COST, PACKAGING_PURCHASE, UTILITY_MISC.`,
      );
    }
    if (type === FinanceEntryType.INCOME && !VALID_INCOME_CATEGORIES.has(category)) {
      throw new BadRequestException(
        `Invalid income category '${category}'. Allowed: STORAGE_FEE, OTHER_INCOME.`,
      );
    }

    const title = String(payload?.title || '').trim();
    if (!title || title.length < 2) {
      throw new BadRequestException('Title / description is required (minimum 2 characters).');
    }

    const amount = round2(Number(payload?.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Amount must be greater than zero.');
    }

    const entryDate = payload?.entryDate ? new Date(payload.entryDate) : new Date();
    if (Number.isNaN(entryDate.getTime())) {
      throw new BadRequestException('Invalid entryDate provided.');
    }

    return {
      type: type as FinanceEntryType,
      category: category as FinanceEntryCategory,
      title,
      amount,
      entryDate,
      paymentMethod: payload?.paymentMethod?.trim() || null,
      referenceNo: payload?.referenceNo?.trim() || null,
      notes: payload?.notes?.trim() || null,
    };
  }

  async createCompanyFinanceEntry(
    payload: {
      type: string;
      category: string;
      title: string;
      amount: number;
      entryDate?: string;
      merchantId?: string;
      paymentMethod?: string;
      referenceNo?: string;
      notes?: string;
    },
    adminCtx?: { adminId?: string; adminName?: string },
  ): Promise<CompanyFinanceEntryDto> {
    const normalized = this.validateAndNormalizeFinancePayload(payload);

    let resolvedMerchantId: string | null = null;
    if (payload?.merchantId && payload.merchantId !== 'ALL') {
      const merchant = await this.repository.resolveMerchant(payload.merchantId);
      if (!merchant) {
        throw new NotFoundException(`Merchant '${payload.merchantId}' not found.`);
      }
      resolvedMerchantId = merchant.id;
    }

    const entryCode = `FIN-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
    const created = await this.repository.createFinanceEntry({
      entryCode,
      ...normalized,
      merchantId: resolvedMerchantId,
      createdByAdminId: adminCtx?.adminId || null,
      createdByAdminName: adminCtx?.adminName || 'Super Admin',
    });

    return this.mapFinanceEntryToDto(created);
  }

  async updateCompanyFinanceEntry(
    id: string,
    payload: {
      type?: string;
      category?: string;
      title?: string;
      amount?: number;
      entryDate?: string;
      merchantId?: string | null;
      paymentMethod?: string | null;
      referenceNo?: string | null;
      notes?: string | null;
    },
  ): Promise<CompanyFinanceEntryDto> {
    const existing = await this.repository.findFinanceEntryById(id);
    if (!existing) {
      throw new NotFoundException(`Finance entry '${id}' not found.`);
    }

    const normalized = this.validateAndNormalizeFinancePayload({
      type: payload?.type ?? existing.type,
      category: payload?.category ?? existing.category,
      title: payload?.title ?? existing.title,
      amount: payload?.amount ?? Number(existing.amount),
      entryDate: payload?.entryDate ?? new Date(existing.entryDate).toISOString(),
      paymentMethod:
        payload?.paymentMethod !== undefined
          ? payload.paymentMethod ?? undefined
          : existing.paymentMethod ?? undefined,
      referenceNo:
        payload?.referenceNo !== undefined
          ? payload.referenceNo ?? undefined
          : existing.referenceNo ?? undefined,
      notes:
        payload?.notes !== undefined ? payload.notes ?? undefined : existing.notes ?? undefined,
    });

    let resolvedMerchantId: string | null = existing.merchantId || null;
    if (payload?.merchantId !== undefined) {
      if (!payload.merchantId || payload.merchantId === 'ALL') {
        resolvedMerchantId = null;
      } else {
        const merchant = await this.repository.resolveMerchant(payload.merchantId);
        if (!merchant) {
          throw new NotFoundException(`Merchant '${payload.merchantId}' not found.`);
        }
        resolvedMerchantId = merchant.id;
      }
    }

    const updated = await this.repository.updateFinanceEntry(existing.id, {
      ...normalized,
      merchantId: resolvedMerchantId,
    });

    return this.mapFinanceEntryToDto(updated);
  }

  async deleteCompanyFinanceEntry(id: string) {
    const existing = await this.repository.findFinanceEntryById(id);
    if (!existing) {
      throw new NotFoundException(`Finance entry '${id}' not found.`);
    }
    await this.repository.deleteFinanceEntry(existing.id);
    return { deleted: true, id: existing.id };
  }

  private buildFinanceTimeSeriesBuckets(
    window: {
      preset: FinanceTimeframePreset;
      start: Date;
      end: Date;
      isAllTime: boolean;
    },
    periodOrders: any[],
    periodActiveEarnings: any[],
    periodLedgerEntries: any[],
  ): FinanceTimeSeriesBucketDto[] {
    const toLocalDateKey = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const buckets: FinanceTimeSeriesBucketDto[] = [];

    if (window.preset === 'TODAY') {
      for (let slot = 0; slot < 8; slot++) {
        const startHour = slot * 3;
        const endHour = startHour + 3;
        const slotStart = new Date(
          window.start.getFullYear(),
          window.start.getMonth(),
          window.start.getDate(),
          startHour,
          0,
          0,
          0,
        );
        const slotEnd = new Date(
          window.start.getFullYear(),
          window.start.getMonth(),
          window.start.getDate(),
          endHour - 1,
          59,
          59,
          999,
        );

        const inSlot = (dt: any) => {
          const t = new Date(dt).getTime();
          return t >= slotStart.getTime() && t <= slotEnd.getTime();
        };

        const bOrders = periodOrders.filter((o) => inSlot(o.createdAt));
        const bEarn = periodActiveEarnings.filter((e) => inSlot(e.completedAt));
        const bLedger = periodLedgerEntries.filter((l) => inSlot(l.entryDate));

        const grossCod = round2(bEarn.reduce((s, e) => s + Number(e.grossAmount), 0));
        const autoFees = round2(bEarn.reduce((s, e) => s + Number(e.feeAmount), 0));
        const manualIncome = round2(
          bLedger.filter((l) => l.type === 'INCOME').reduce((s, l) => s + Number(l.amount), 0),
        );
        const expenses = round2(
          bLedger.filter((l) => l.type === 'EXPENSE').reduce((s, l) => s + Number(l.amount), 0),
        );
        const revenue3pl = round2(autoFees + manualIncome);

        const labelHour =
          startHour === 0
            ? '12AM'
            : startHour < 12
              ? `${startHour}AM`
              : startHour === 12
                ? '12PM'
                : `${startHour - 12}PM`;
        buckets.push({
          label: labelHour,
          dateKey: `${toLocalDateKey(window.start)}T${String(startHour).padStart(2, '0')}`,
          totalOrders: bOrders.length,
          deliveredOrders: bOrders.filter(
            (o) => o.status === 'DELIVERED' || o.status === 'PARTIAL_DELIVERED',
          ).length,
          returnedOrders: bOrders.filter((o) => o.status === 'RETURNED').length,
          cancelledOrders: bOrders.filter((o) => o.status === 'CANCELLED').length,
          grossCod,
          revenue3pl,
          expenses,
          netProfit: round2(revenue3pl - expenses),
        });
      }
      return buckets;
    }

    const diffDays = Math.max(
      1,
      Math.ceil((window.end.getTime() - window.start.getTime()) / DAY_MS),
    );

    if (!window.isAllTime && diffDays <= 45) {
      for (let i = 0; i < diffDays; i++) {
        const d = new Date(
          window.start.getFullYear(),
          window.start.getMonth(),
          window.start.getDate() + i,
          0,
          0,
          0,
          0,
        );
        if (d.getTime() > window.end.getTime()) break;
        const key = toLocalDateKey(d);

        const bOrders = periodOrders.filter((o) => toLocalDateKey(new Date(o.createdAt)) === key);
        const bEarn = periodActiveEarnings.filter(
          (e) => toLocalDateKey(new Date(e.completedAt)) === key,
        );
        const bLedger = periodLedgerEntries.filter(
          (l) => toLocalDateKey(new Date(l.entryDate)) === key,
        );

        const grossCod = round2(bEarn.reduce((s, e) => s + Number(e.grossAmount), 0));
        const autoFees = round2(bEarn.reduce((s, e) => s + Number(e.feeAmount), 0));
        const manualIncome = round2(
          bLedger.filter((l) => l.type === 'INCOME').reduce((s, l) => s + Number(l.amount), 0),
        );
        const expenses = round2(
          bLedger.filter((l) => l.type === 'EXPENSE').reduce((s, l) => s + Number(l.amount), 0),
        );
        const revenue3pl = round2(autoFees + manualIncome);

        buckets.push({
          label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          dateKey: key,
          totalOrders: bOrders.length,
          deliveredOrders: bOrders.filter(
            (o) => o.status === 'DELIVERED' || o.status === 'PARTIAL_DELIVERED',
          ).length,
          returnedOrders: bOrders.filter((o) => o.status === 'RETURNED').length,
          cancelledOrders: bOrders.filter((o) => o.status === 'CANCELLED').length,
          grossCod,
          revenue3pl,
          expenses,
          netProfit: round2(revenue3pl - expenses),
        });
      }
      return buckets;
    }

    const now = new Date();
    let earliest = window.start;
    if (window.isAllTime) {
      const dates: number[] = [
        ...periodOrders.map((o) => new Date(o.createdAt).getTime()),
        ...periodActiveEarnings.map((e) => new Date(e.completedAt).getTime()),
        ...periodLedgerEntries.map((l) => new Date(l.entryDate).getTime()),
      ].filter((t) => Number.isFinite(t));
      if (dates.length > 0) {
        earliest = new Date(Math.min(...dates));
      }
    }

    const startMonth = new Date(earliest.getFullYear(), earliest.getMonth(), 1);
    const endMonth = new Date(
      (window.isAllTime ? now : window.end).getFullYear(),
      (window.isAllTime ? now : window.end).getMonth(),
      1,
    );

    const monthList: Date[] = [];
    const cursor = new Date(startMonth);
    while (cursor.getTime() <= endMonth.getTime()) {
      monthList.push(new Date(cursor));
      cursor.setMonth(cursor.getMonth() + 1);
    }
    const cappedMonths = monthList.slice(-12);
    const toMonthKey = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

    for (const m of cappedMonths) {
      const mKey = toMonthKey(m);
      const bOrders = periodOrders.filter((o) => toMonthKey(new Date(o.createdAt)) === mKey);
      const bEarn = periodActiveEarnings.filter(
        (e) => toMonthKey(new Date(e.completedAt)) === mKey,
      );
      const bLedger = periodLedgerEntries.filter(
        (l) => toMonthKey(new Date(l.entryDate)) === mKey,
      );

      const grossCod = round2(bEarn.reduce((s, e) => s + Number(e.grossAmount), 0));
      const autoFees = round2(bEarn.reduce((s, e) => s + Number(e.feeAmount), 0));
      const manualIncome = round2(
        bLedger.filter((l) => l.type === 'INCOME').reduce((s, l) => s + Number(l.amount), 0),
      );
      const expenses = round2(
        bLedger.filter((l) => l.type === 'EXPENSE').reduce((s, l) => s + Number(l.amount), 0),
      );
      const revenue3pl = round2(autoFees + manualIncome);

      buckets.push({
        label: m.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        dateKey: mKey,
        totalOrders: bOrders.length,
        deliveredOrders: bOrders.filter(
          (o) => o.status === 'DELIVERED' || o.status === 'PARTIAL_DELIVERED',
        ).length,
        returnedOrders: bOrders.filter((o) => o.status === 'RETURNED').length,
        cancelledOrders: bOrders.filter((o) => o.status === 'CANCELLED').length,
        grossCod,
        revenue3pl,
        expenses,
        netProfit: round2(revenue3pl - expenses),
      });
    }

    return buckets;
  }

  /**
   * Admin: Overall 3PL Finance, COD Settlement, Profit & Loss, and Order Volume Analytics
   */

  async getAdminFinanceAnalytics(params?: {
    preset?: string;
    startDate?: string;
    endDate?: string;
    merchantIdentifier?: string;
  }): Promise<AdminFinanceAnalyticsDto> {
    let resolvedMerchant: any = null;
    if (params?.merchantIdentifier && params.merchantIdentifier !== 'ALL') {
      resolvedMerchant = await this.repository.resolveMerchant(params.merchantIdentifier);
      if (!resolvedMerchant) {
        throw new NotFoundException(`Merchant '${params.merchantIdentifier}' not found.`);
      }
    }

    await this.earningsService.syncMerchantEarnings(resolvedMerchant?.id);

    const raw = await this.repository.getFinanceAnalyticsRawData(resolvedMerchant?.id);
    const window = this.resolveFinanceDateWindow(
      params?.preset,
      params?.startDate,
      params?.endDate,
    );

    const inWindow = (dt: any) => {
      if (window.isAllTime) return true;
      const t = new Date(dt).getTime();
      return t >= window.start.getTime() && t <= window.end.getTime();
    };

    const activeEarnings = raw.earnings.filter((e: any) => e.status !== 'REFUNDED');
    const periodActiveEarnings = activeEarnings.filter((e: any) => inWindow(e.completedAt));

    const totalOrderBillCollected = round2(
      periodActiveEarnings.reduce((s: number, e: any) => s + Number(e.grossAmount), 0),
    );
    const deliveryFeesDeducted = round2(
      periodActiveEarnings.reduce((s: number, e: any) => s + Number(e.deliveryFee), 0),
    );
    const handlingAndPackagingDeducted = round2(
      periodActiveEarnings.reduce(
        (s: number, e: any) => s + Number(e.handlingFee) + Number(e.packagingFee),
        0,
      ),
    );
    const totalPlatformFeesDeducted = round2(
      periodActiveEarnings.reduce((s: number, e: any) => s + Number(e.feeAmount), 0),
    );
    const merchantNetPayable = round2(
      periodActiveEarnings.reduce((s: number, e: any) => s + Number(e.netAmount), 0),
    );

    const paidRequests = raw.payoutRequests.filter((r: any) => r.status === 'PAID');
    const paidLegacySettlements = raw.settlements.filter(
      (s: any) => s.isPaid && !s.payoutRequestId,
    );

    const totalPaidToMerchants = round2(
      paidRequests
        .filter((r: any) => inWindow(r.paidAt || r.updatedAt || r.requestedAt))
        .reduce((s: number, r: any) => s + Number(r.amount), 0) +
        paidLegacySettlements
          .filter((s: any) => inWindow(s.paidAt || s.createdAt))
          .reduce((sum: number, s: any) => sum + Number(s.netPayout), 0),
    );

    const allTimePaidToMerchants = round2(
      paidRequests.reduce((s: number, r: any) => s + Number(r.amount), 0) +
        paidLegacySettlements.reduce((sum: number, s: any) => sum + Number(s.netPayout), 0),
    );

    const scopedMerchants = resolvedMerchant ? [resolvedMerchant] : raw.merchants;
    let pendingReturnWindowHold = 0;
    let readyToClaimAndWalletBalance = 0;
    let pendingPayoutRequestsAmount = 0;

    for (const m of scopedMerchants) {
      const mEarnings = raw.earnings.filter((e: any) => e.merchantId === m.id);
      const mRequests = raw.payoutRequests.filter((r: any) => r.merchantId === m.id);
      const mSettlements = (raw.settlements || []).filter((s: any) => s.merchantId === m.id);
      const bal = computeBalances(mEarnings, mRequests, mSettlements);
      pendingReturnWindowHold = round2(pendingReturnWindowHold + bal.pendingEarnings);
      readyToClaimAndWalletBalance = round2(
        readyToClaimAndWalletBalance + bal.withdrawableTotal,
      );
      pendingPayoutRequestsAmount = round2(pendingPayoutRequestsAmount + bal.upcomingPayout);
    }

    const pendingPayoutRequestsCount = raw.payoutRequests.filter(
      (r: any) => r.status === 'PENDING' || r.status === 'ACCEPTED',
    ).length;

    const totalUnpaidMerchantLiability = round2(
      pendingReturnWindowHold + readyToClaimAndWalletBalance + pendingPayoutRequestsAmount,
    );

    const autoHandlingRevenue = round2(
      periodActiveEarnings.reduce((s: number, e: any) => s + Number(e.handlingFee), 0),
    );
    const autoPackagingRevenue = round2(
      periodActiveEarnings.reduce((s: number, e: any) => s + Number(e.packagingFee), 0),
    );
    const autoDeliveryFeeRevenue = deliveryFeesDeducted;
    const autoOrderFeeRevenue = round2(
      autoHandlingRevenue + autoPackagingRevenue + autoDeliveryFeeRevenue,
    );

    const periodLedgerEntries = raw.financeEntries.filter((entry: any) =>
      inWindow(entry.entryDate),
    );

    const manualStorageIncome = round2(
      periodLedgerEntries
        .filter((e: any) => e.type === 'INCOME' && e.category === 'STORAGE_FEE')
        .reduce((s: number, e: any) => s + Number(e.amount), 0),
    );
    const manualOtherIncome = round2(
      periodLedgerEntries
        .filter((e: any) => e.type === 'INCOME' && e.category === 'OTHER_INCOME')
        .reduce((s: number, e: any) => s + Number(e.amount), 0),
    );

    const gross3plRevenue = round2(
      autoOrderFeeRevenue + manualStorageIncome + manualOtherIncome,
    );

    const expenseEntries = periodLedgerEntries.filter((e: any) => e.type === 'EXPENSE');
    const totalOperatingExpenses = round2(
      expenseEntries.reduce((s: number, e: any) => s + Number(e.amount), 0),
    );

    const netProfit = round2(gross3plRevenue - totalOperatingExpenses);
    const netMarginPercentage =
      gross3plRevenue > 0
        ? round2((netProfit / gross3plRevenue) * 100)
        : totalOperatingExpenses > 0
          ? -100
          : 0;

    const revenueStreams = [
      {
        id: 'handling',
        label: 'Handling Fees (Delivered Orders)',
        source: 'AUTO_ORDER_FEE' as const,
        amount: autoHandlingRevenue,
        sharePercentage:
          gross3plRevenue > 0 ? round2((autoHandlingRevenue / gross3plRevenue) * 100) : 0,
      },
      {
        id: 'delivery',
        label: 'Delivery Charges Realized',
        source: 'AUTO_ORDER_FEE' as const,
        amount: autoDeliveryFeeRevenue,
        sharePercentage:
          gross3plRevenue > 0 ? round2((autoDeliveryFeeRevenue / gross3plRevenue) * 100) : 0,
      },
      {
        id: 'packaging',
        label: 'Packaging Fees (Materials)',
        source: 'AUTO_ORDER_FEE' as const,
        amount: autoPackagingRevenue,
        sharePercentage:
          gross3plRevenue > 0 ? round2((autoPackagingRevenue / gross3plRevenue) * 100) : 0,
      },
      {
        id: 'storage',
        label: 'Warehouse Storage Fees (Manual)',
        source: 'MANUAL_LEDGER' as const,
        amount: manualStorageIncome,
        sharePercentage:
          gross3plRevenue > 0 ? round2((manualStorageIncome / gross3plRevenue) * 100) : 0,
      },
      {
        id: 'other_income',
        label: 'Other 3PL Income (Manual)',
        source: 'MANUAL_LEDGER' as const,
        amount: manualOtherIncome,
        sharePercentage:
          gross3plRevenue > 0 ? round2((manualOtherIncome / gross3plRevenue) * 100) : 0,
      },
    ];

    const expensesByCategory = EXPENSE_CATEGORY_META.map((meta) => {
      const matching = expenseEntries.filter((e: any) => e.category === meta.category);
      const amount = round2(matching.reduce((s: number, e: any) => s + Number(e.amount), 0));
      return {
        category: meta.category,
        label: meta.label,
        amount,
        sharePercentage:
          totalOperatingExpenses > 0
            ? round2((amount / totalOperatingExpenses) * 100)
            : 0,
        entriesCount: matching.length,
      };
    });

    const periodOrders = raw.orders.filter((o: any) => inWindow(o.createdAt));
    const deliveredOrders = periodOrders.filter(
      (o: any) => o.status === 'DELIVERED' || o.status === 'PARTIAL_DELIVERED',
    );
    const dispatchedInTransitOrders = periodOrders.filter(
      (o: any) => o.status === 'DISPATCHED',
    );
    const returnedOrders = periodOrders.filter((o: any) => o.status === 'RETURNED');
    const cancelledOrders = periodOrders.filter((o: any) => o.status === 'CANCELLED');
    const pendingAndProcessingOrders = periodOrders.filter((o: any) =>
      ['PENDING', 'ON_HOLD_STOCK', 'ON_HOLD_FRAUD', 'ALLOCATED', 'PICKING', 'PACKED'].includes(
        o.status,
      ),
    );

    const terminalOrdersCount = deliveredOrders.length + returnedOrders.length;
    const deliverySuccessRate =
      terminalOrdersCount > 0
        ? round2((deliveredOrders.length / terminalOrdersCount) * 100)
        : 0;
    const returnRate =
      terminalOrdersCount > 0
        ? round2((returnedOrders.length / terminalOrdersCount) * 100)
        : 0;
    const returnedOrderValue = round2(
      returnedOrders.reduce(
        (s: number, o: any) => s + Number(o.totalAmount || o.codAmount || 0),
        0,
      ),
    );

    const buckets = this.buildFinanceTimeSeriesBuckets(
      window,
      periodOrders,
      periodActiveEarnings,
      periodLedgerEntries,
    );

    const merchantBreakdown: FinanceMerchantBreakdownDto[] = scopedMerchants.map((m: any) => {
      const mPeriodOrders = periodOrders.filter((o: any) => o.merchantId === m.id);
      const mPeriodEarn = periodActiveEarnings.filter((e: any) => e.merchantId === m.id);
      const mAllEarnings = raw.earnings.filter((e: any) => e.merchantId === m.id);
      const mAllRequests = raw.payoutRequests.filter((r: any) => r.merchantId === m.id);
      const mAllSettlements = (raw.settlements || []).filter((s: any) => s.merchantId === m.id);
      const mBal = computeBalances(mAllEarnings, mAllRequests, mAllSettlements);

      const mPeriodPaidReq = mAllRequests
        .filter(
          (r: any) =>
            r.status === 'PAID' && inWindow(r.paidAt || r.updatedAt || r.requestedAt),
        )
        .reduce((s: number, r: any) => s + Number(r.amount), 0);
      const mPeriodLegacy = raw.settlements
        .filter(
          (s: any) =>
            s.merchantId === m.id &&
            s.isPaid &&
            !s.payoutRequestId &&
            inWindow(s.paidAt || s.createdAt),
        )
        .reduce((s: number, st: any) => s + Number(st.netPayout), 0);

      const handlingFees = round2(
        mPeriodEarn.reduce((s: number, e: any) => s + Number(e.handlingFee), 0),
      );
      const packagingFees = round2(
        mPeriodEarn.reduce((s: number, e: any) => s + Number(e.packagingFee), 0),
      );
      const deliveryFees = round2(
        mPeriodEarn.reduce((s: number, e: any) => s + Number(e.deliveryFee), 0),
      );

      return {
        merchantId: m.id,
        merchantCode: m.merchantCode,
        merchantName: m.businessName,
        ownerName: m.ownerName || 'Store Owner',
        totalOrders: mPeriodOrders.length,
        deliveredOrders: mPeriodOrders.filter(
          (o: any) => o.status === 'DELIVERED' || o.status === 'PARTIAL_DELIVERED',
        ).length,
        returnedOrders: mPeriodOrders.filter((o: any) => o.status === 'RETURNED').length,
        cancelledOrders: mPeriodOrders.filter((o: any) => o.status === 'CANCELLED').length,
        grossCodCollected: round2(
          mPeriodEarn.reduce((s: number, e: any) => s + Number(e.grossAmount), 0),
        ),
        handlingFees,
        packagingFees,
        deliveryFees,
        total3plFees: round2(handlingFees + packagingFees + deliveryFees),
        merchantNetEarned: round2(
          mPeriodEarn.reduce((s: number, e: any) => s + Number(e.netAmount), 0),
        ),
        totalPaidOut: round2(mPeriodPaidReq + mPeriodLegacy),
        currentUnpaidDue: round2(
          mBal.pendingEarnings + mBal.withdrawableTotal + mBal.upcomingPayout,
        ),
        pendingPayoutCount: mAllRequests.filter(
          (r: any) => r.status === 'PENDING' || r.status === 'ACCEPTED',
        ).length,
      };
    });

    return {
      filter: {
        preset: window.preset,
        startDate: window.start.toISOString(),
        endDate: window.end.toISOString(),
        label: window.label,
        merchantId: resolvedMerchant?.id || null,
        merchantCode: resolvedMerchant?.merchantCode || null,
        merchantName: resolvedMerchant?.businessName || null,
      },
      merchantsList: raw.merchants.map((m: any) => ({
        id: m.id,
        merchantCode: m.merchantCode,
        businessName: m.businessName,
      })),
      codSettlement: {
        totalOrderBillCollected,
        totalPlatformFeesDeducted,
        deliveryFeesDeducted,
        handlingAndPackagingDeducted,
        merchantNetPayable,
        deliveredOrdersInPeriod: periodActiveEarnings.length,
        totalPaidToMerchants,
        allTimePaidToMerchants,
        pendingReturnWindowHold,
        readyToClaimAndWalletBalance,
        pendingPayoutRequestsAmount,
        pendingPayoutRequestsCount,
        totalUnpaidMerchantLiability,
      },
      companyProfitLoss: {
        isMerchantScoped: Boolean(resolvedMerchant),
        autoHandlingRevenue,
        autoPackagingRevenue,
        autoDeliveryFeeRevenue,
        autoOrderFeeRevenue,
        manualStorageIncome,
        manualOtherIncome,
        gross3plRevenue,
        totalOperatingExpenses,
        netProfit,
        netMarginPercentage,
        isProfitable: netProfit >= 0,
        revenueStreams,
        expensesByCategory,
      },
      orderVolume: {
        totalOrders: periodOrders.length,
        deliveredOrders: deliveredOrders.length,
        dispatchedInTransitOrders: dispatchedInTransitOrders.length,
        pendingAndProcessingOrders: pendingAndProcessingOrders.length,
        returnedOrders: returnedOrders.length,
        cancelledOrders: cancelledOrders.length,
        deliverySuccessRate,
        returnRate,
        returnedOrderValue,
        buckets,
      },
      merchantBreakdown,
      ledgerEntries: periodLedgerEntries.map((e: any) => this.mapFinanceEntryToDto(e)),
    };
  }

  /**
   * Admin: Live Operations Dashboard payload (orders pipeline, pending actions, couriers, bins, activity)
   */

  async getAdminOperationsDashboard(): Promise<AdminOperationsDashboardDto> {
    const raw = await this.repository.getOperationsDashboardRawData();
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

    const orders = raw.orders || [];
    const pendingCount = orders.filter((o: any) => o.status === 'PENDING').length;
    const onHoldCount = orders.filter(
      (o: any) => o.status === 'ON_HOLD_STOCK' || o.status === 'ON_HOLD_FRAUD',
    ).length;
    const pickingAndAllocatedCount = orders.filter(
      (o: any) => o.status === 'ALLOCATED' || o.status === 'PICKING',
    ).length;
    const pendingAndProcessingCount = pendingCount + onHoldCount + pickingAndAllocatedCount;
    const packedAndReadyCount = orders.filter((o: any) => o.status === 'PACKED').length;
    const dispatchedInTransitCount = orders.filter((o: any) => o.status === 'DISPATCHED').length;
    const deliveredAll = orders.filter(
      (o: any) => o.status === 'DELIVERED' || o.status === 'PARTIAL_DELIVERED',
    );
    const deliveredTodayCount = deliveredAll.filter((o: any) => {
      const dt = new Date(o.deliveredAt || o.updatedAt || o.createdAt);
      return dt.getTime() >= todayStart.getTime();
    }).length;
    const returnedCount = orders.filter((o: any) => o.status === 'RETURNED').length;
    const cancelledCount = orders.filter((o: any) => o.status === 'CANCELLED').length;
    const terminalCount = deliveredAll.length + returnedCount;
    const deliverySuccessRate =
      terminalCount > 0 ? round2((deliveredAll.length / terminalCount) * 100) : 0;

    const pendingPayouts = raw.pendingPayouts || [];
    const pendingPayoutRequestsAmount = round2(
      pendingPayouts.reduce((s: number, r: any) => s + Number(r.amount || 0), 0),
    );
    const totalActionItems =
      Number(raw.pendingMerchantsCount || 0) +
      Number(raw.pendingProductApprovalsCount || 0) +
      Number(raw.pendingRestockRequestsCount || 0) +
      pendingPayouts.length +
      Number(raw.pendingReturnRequestsCount || 0);

    const coreProviders: Array<{ key: string; label: string }> = [
      { key: 'STEADFAST', label: 'Steadfast Courier' },
      { key: 'PATHAO', label: 'Pathao Courier' },
      { key: 'REDX', label: 'RedX Logistics' },
    ];
    const extraProviders = new Set<string>(
      orders
        .map((o: any) => o.courierProvider)
        .filter((p: any) => p && !['STEADFAST', 'PATHAO', 'REDX'].includes(p)),
    );
    for (const p of extraProviders) {
      coreProviders.push({ key: p, label: p.charAt(0) + p.slice(1).toLowerCase() });
    }

    const totalAssignedParcels = orders.filter((o: any) => Boolean(o.courierProvider)).length;
    const couriers: AdminOperationsCourierDto[] = coreProviders.map((cp) => {
      const cOrders = orders.filter((o: any) => o.courierProvider === cp.key);
      const cDelivered = cOrders.filter(
        (o: any) => o.status === 'DELIVERED' || o.status === 'PARTIAL_DELIVERED',
      );
      const cInTransit = cOrders.filter((o: any) => o.status === 'DISPATCHED');
      const cReturned = cOrders.filter((o: any) => o.status === 'RETURNED');
      const cTerminal = cDelivered.length + cReturned.length;
      const rate = cTerminal > 0 ? round2((cDelivered.length / cTerminal) * 100) : 0;
      const rRate = cTerminal > 0 ? round2((cReturned.length / cTerminal) * 100) : 0;
      const codInTransitAmount = round2(
        cInTransit.reduce((s: number, o: any) => s + Number(o.codAmount || o.totalAmount || 0), 0),
      );
      const status: 'optimal' | 'healthy' | 'delayed' =
        cTerminal === 0 || rate >= 85 ? 'optimal' : rate >= 70 ? 'healthy' : 'delayed';

      return {
        provider: cp.key,
        label: cp.label,
        totalParcels: cOrders.length,
        sharePercentage:
          totalAssignedParcels > 0
            ? round2((cOrders.length / totalAssignedParcels) * 100)
            : 0,
        deliveredCount: cDelivered.length,
        inTransitCount: cInTransit.length,
        returnedCount: cReturned.length,
        deliverySuccessRate: rate,
        returnRate: rRate,
        codInTransitAmount,
        status,
      };
    });

    const zoneMap = new Map<
      string,
      {
        binCount: number;
        skuIds: Set<string>;
        availableUnits: number;
        reservedUnits: number;
        damagedUnits: number;
        reorderAlerts: number;
      }
    >();
    const allSkus = new Set<string>();
    let totalAvailableUnits = 0;
    let totalReservedUnits = 0;
    let totalDamagedUnits = 0;

    for (const loc of raw.inventoryLocations || []) {
      const zoneName = loc.zone || 'Primary Zone';
      if (!zoneMap.has(zoneName)) {
        zoneMap.set(zoneName, {
          binCount: 0,
          skuIds: new Set<string>(),
          availableUnits: 0,
          reservedUnits: 0,
          damagedUnits: 0,
          reorderAlerts: 0,
        });
      }
      const bucket = zoneMap.get(zoneName)!;
      bucket.binCount += 1;

      for (const item of loc.items || []) {
        const avail = Number(item.quantityAvailable || 0);
        const res = Number(item.quantityReserved || 0);
        const dmg = Number(item.quantityDamaged || 0);
        if (avail + res + dmg > 0) {
          bucket.skuIds.add(item.variantId);
          allSkus.add(item.variantId);
        }
        bucket.availableUnits += avail;
        bucket.reservedUnits += res;
        bucket.damagedUnits += dmg;
        if (avail <= Number(item.reorderPoint || 10)) {
          bucket.reorderAlerts += 1;
        }
        totalAvailableUnits += avail;
        totalReservedUnits += res;
        totalDamagedUnits += dmg;
      }
    }

    const zones: AdminOperationsZoneCapacityDto[] = Array.from(zoneMap.entries()).map(
      ([zone, info]) => ({
        zoneId: zone.toLowerCase().replace(/\s+/g, '-'),
        zone,
        binCount: info.binCount,
        skuCount: info.skuIds.size,
        availableUnits: info.availableUnits,
        reservedUnits: info.reservedUnits,
        damagedUnits: info.damagedUnits,
        totalUnits: info.availableUnits + info.reservedUnits + info.damagedUnits,
        reorderAlerts: info.reorderAlerts,
      }),
    );

    const logs = raw.recentActivityLogs || [];
    let recentActivity: AdminOperationsActivityDto[] = [];
    if (logs.length > 0) {
      recentActivity = logs.map((log: any) => {
        const entity = String(log.entityType || '').toLowerCase();
        const type: AdminOperationsActivityDto['type'] =
          entity.includes('payout') || entity.includes('earning')
            ? 'payout'
            : entity.includes('merchant')
              ? 'merchant'
              : entity.includes('inbound')
                ? 'inbound'
                : entity.includes('product') || entity.includes('inventory')
                  ? 'inventory'
                  : entity.includes('order')
                    ? 'order'
                    : 'system';
        return {
          id: log.id,
          title: String(log.action || 'SYSTEM_EVENT').replace(/_/g, ' '),
          details: log.notes || `${log.entityType} (${log.entityId}) updated.`,
          type,
          createdAt: new Date(log.createdAt).toISOString(),
        };
      });
    } else {
      recentActivity = orders.slice(0, 8).map((o: any) => ({
        id: o.id,
        title: `Order ${o.externalOrderId || o.id.slice(0, 8)} • ${o.status}`,
        details: `${o.merchant?.businessName || 'Merchant'} — ${o.customerName} (৳${Number(o.totalAmount || 0).toLocaleString()})`,
        type: 'order' as const,
        createdAt: new Date(o.updatedAt || o.createdAt).toISOString(),
      }));
    }

    return {
      generatedAt: now.toISOString(),
      pipeline: {
        pendingAndProcessingCount,
        pendingCount,
        onHoldCount,
        pickingAndAllocatedCount,
        packedAndReadyCount,
        dispatchedInTransitCount,
        deliveredTodayCount,
        totalDeliveredAllTime: deliveredAll.length,
        returnedAndCancelledCount: returnedCount + cancelledCount,
        returnedCount,
        cancelledCount,
        totalOrdersAllTime: orders.length,
        deliverySuccessRate,
      },
      actionCenter: {
        pendingMerchantsCount: Number(raw.pendingMerchantsCount || 0),
        pendingProductApprovalsCount: Number(raw.pendingProductApprovalsCount || 0),
        pendingRestockRequestsCount: Number(raw.pendingRestockRequestsCount || 0),
        pendingPayoutRequestsCount: pendingPayouts.length,
        pendingPayoutRequestsAmount,
        pendingReturnRequestsCount: Number(raw.pendingReturnRequestsCount || 0),
        totalActionItems,
      },
      couriers,
      warehouseCapacity: {
        totalBins: (raw.inventoryLocations || []).length,
        totalSkusInStock: allSkus.size,
        totalAvailableUnits,
        totalReservedUnits,
        totalDamagedUnits,
        zones,
      },
      recentActivity,
    };
  }
}
