import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EarningsChartPeriod,
  MerchantEarningsDashboardDto,
  UserRole,
} from '@fulfillio/contracts';
import { PrismaService } from '../../prisma/prisma.service';
import { BillingRepository } from './billing.repository';
import {
  DAY_MS,
  buildChartData,
  computeBalances,
  computeOrderEarningNumbers,
  getNextScheduledPayoutDate,
  mapEarningToDto,
  mapPayoutRequestToDto,
  round2,
} from './billing-helpers';

@Injectable()
export class BillingEarningsService {
  constructor(
    private readonly repository: BillingRepository,
    private readonly prisma: PrismaService,
  ) {}

  async recordCompletedOrderEarning(orderIdOrExternal: string, txClient?: any) {
    const db = txClient || this.prisma;
    const order = await this.repository.findOrderWithDetails(orderIdOrExternal, db);
    if (!order) return null;

    if (order.status !== 'DELIVERED' && order.status !== 'PARTIAL_DELIVERED') {
      return null;
    }

    if (
      order.earning &&
      (order.earning.status === 'CLAIMED' ||
        (order.earning.status === 'READY_TO_CLAIM' && order.earning.releasedByAdmin === true))
    ) {
      return order.earning;
    }

    const now = new Date();
    const completedAt = order.deliveredAt
      ? new Date(order.deliveredAt)
      : order.updatedAt
        ? new Date(order.updatedAt)
        : now;
    const returnWindowDays = Math.max(0, Number(order.merchant?.returnWindowDays ?? 3));
    const claimableAt = new Date(completedAt.getTime() + returnWindowDays * DAY_MS);
    const initialStatus: 'PENDING' | 'READY_TO_CLAIM' =
      now.getTime() >= claimableAt.getTime() ? 'READY_TO_CLAIM' : 'PENDING';

    const courierRates = await this.repository.getCourierRatesMap(db);
    const nums = computeOrderEarningNumbers(order, order.merchant, courierRates);

    return this.repository.upsertOrderEarning(
      {
        transactionRef: nums.transactionRef,
        merchantId: order.merchantId,
        orderId: order.id,
        orderNumber: nums.orderNumber,
        itemSummary: nums.itemSummary,
        grossAmount: nums.grossAmount,
        deliveryFee: nums.deliveryFee,
        handlingFee: nums.handlingFee,
        packagingFee: nums.packagingFee,
        feeAmount: nums.feeAmount,
        netAmount: nums.netAmount,
        status: initialStatus,
        returnWindowDays,
        completedAt,
        claimableAt,
        refundedAt: null,
        refundReason: null,
      },
      db,
    );
  }

  /**
   * Called automatically when a customer returns or cancels an order.
   * Reverses the earning into REFUNDED status so returned goods are not paid out.
   */

  async reverseOrderEarning(
    orderIdOrExternal: string,
    reason?: string,
    txClient?: any,
  ) {
    const db = txClient || this.prisma;
    const order = await this.repository.findOrderWithDetails(orderIdOrExternal, db);
    if (!order || !order.earning) return null;
    if (order.earning.status === 'REFUNDED') return order.earning;

    const finalReason =
      (reason || '').trim() ||
      (order.status === 'CANCELLED'
        ? order.cancelReason || 'Order cancelled — earning reversed'
        : 'Customer returned product — earning refunded');

    return this.repository.markEarningRefunded(
      order.earning.id,
      order.returnedAt ? new Date(order.returnedAt) : new Date(),
      finalReason,
      db,
    );
  }

  /**
   * Idempotently reconciles completed orders, returned orders, and matured return windows.
   */

  async syncMerchantEarnings(merchantId?: string, txClient?: any) {
    const db = txClient || this.prisma;
    const now = new Date();

    const missingOrders = await this.repository.findCompletedOrdersWithoutEarning(
      merchantId,
      db,
    );
    const courierRates =
      missingOrders.length > 0 ? await this.repository.getCourierRatesMap(db) : undefined;
    for (const order of missingOrders) {
      const completedAt = order.deliveredAt
        ? new Date(order.deliveredAt)
        : order.updatedAt
          ? new Date(order.updatedAt)
          : now;
      const returnWindowDays = Math.max(0, Number(order.merchant?.returnWindowDays ?? 3));
      const claimableAt = new Date(completedAt.getTime() + returnWindowDays * DAY_MS);
      const status: 'PENDING' | 'READY_TO_CLAIM' =
        now.getTime() >= claimableAt.getTime() ? 'READY_TO_CLAIM' : 'PENDING';
      const nums = computeOrderEarningNumbers(order, order.merchant, courierRates);

      await this.repository.upsertOrderEarning(
        {
          transactionRef: nums.transactionRef,
          merchantId: order.merchantId,
          orderId: order.id,
          orderNumber: nums.orderNumber,
          itemSummary: nums.itemSummary,
          grossAmount: nums.grossAmount,
          deliveryFee: nums.deliveryFee,
          handlingFee: nums.handlingFee,
          packagingFee: nums.packagingFee,
          feeAmount: nums.feeAmount,
          netAmount: nums.netAmount,
          status,
          returnWindowDays,
          completedAt,
          claimableAt,
        },
        db,
      );
    }

    const toRefund = await this.repository.findEarningsNeedingRefundSync(merchantId, db);
    for (const item of toRefund) {
      const ord = item.order;
      const reason =
        ord?.status === 'CANCELLED'
          ? ord.cancelReason || 'Order cancelled — earning reversed'
          : 'Customer returned product — earning refunded';
      const refundedAt = ord?.returnedAt || ord?.cancelledAt || ord?.updatedAt || now;
      await this.repository.markEarningRefunded(item.id, new Date(refundedAt), reason, db);
    }

    const reactivated = await this.repository.findRefundedEarningsReactivated(merchantId, db);
    for (const item of reactivated) {
      if (item.order) {
        await this.recordCompletedOrderEarning(item.order.id, db);
      }
    }

    await this.repository.promoteMaturePendingEarnings(now, merchantId, db);
  }

  /**
   * Returns complete dynamic Merchant Earnings & Payouts dashboard payload.
   */

  async getMerchantEarningsDashboard(
    merchantIdentifier?: string,
    period: EarningsChartPeriod = 'THIS_MONTH',
  ): Promise<MerchantEarningsDashboardDto> {
    const merchant = await this.repository.resolveMerchant(merchantIdentifier);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${merchantIdentifier || 'default'}' not found.`);
    }

    await this.syncMerchantEarnings(merchant.id);

    const [earnings, payoutRequests, settlements] = await Promise.all([
      this.repository.findMerchantEarnings(merchant.id),
      this.repository.findMerchantPayoutRequests(merchant.id),
      typeof this.repository.getMerchantSettlements === 'function'
        ? this.repository.getMerchantSettlements(merchant.id)
        : Promise.resolve([]),
    ]);

    const balances = computeBalances(earnings, payoutRequests, settlements);
    const activeEarnings = earnings.filter((e) => e.status !== 'REFUNDED');

    const totalGrossEarnings = round2(
      activeEarnings.reduce((s, e) => s + Number(e.grossAmount), 0),
    );
    const totalDeliveryFees = round2(
      activeEarnings.reduce((s, e) => s + Number(e.deliveryFee), 0),
    );
    const totalHandlingFees = round2(
      activeEarnings.reduce((s, e) => s + Number(e.handlingFee), 0),
    );
    const totalPackagingFees = round2(
      activeEarnings.reduce((s, e) => s + Number(e.packagingFee), 0),
    );
    const totalPlatformFees = round2(
      activeEarnings.reduce((s, e) => s + Number(e.feeAmount), 0),
    );
    const totalNetEarnings = round2(
      activeEarnings.reduce((s, e) => s + Number(e.netAmount), 0),
    );

    const payoutAccount = (merchant.payoutAccount as Record<string, any>) || null;
    const nowMs = Date.now();

    return {
      merchant: {
        id: merchant.id,
        merchantCode: merchant.merchantCode,
        businessName: merchant.businessName,
        ownerName: merchant.ownerName || 'Store Owner',
        returnWindowDays: Number(merchant.returnWindowDays) || 3,
        minPayoutAmount: Number(merchant.minPayoutAmount) || 100,
        baseHandlingFee: Number(merchant.baseHandlingFee) || 50,
        payoutAccount,
      },
      summary: {
        availableBalance: balances.availableBalance,
        readyToClaim: balances.readyToClaim,
        withdrawableTotal: balances.withdrawableTotal,
        pendingEarnings: balances.pendingEarnings,
        totalClaimed: balances.totalClaimed,
        upcomingPayout: balances.upcomingPayout,
        totalPaidOut: balances.totalPaidOut,
        totalRefunded: balances.totalRefunded,
        clawbackDeficit: balances.clawbackDeficit,
        totalGrossEarnings,
        totalDeliveryFees,
        totalHandlingFees,
        totalPackagingFees,
        totalPlatformFees,
        totalNetEarnings,
        completedOrdersCount: activeEarnings.length,
        pendingCount: earnings.filter((e) => e.status === 'PENDING').length,
        readyToClaimCount: earnings.filter((e) => e.status === 'READY_TO_CLAIM').length,
        claimedCount: earnings.filter((e) => e.status === 'CLAIMED').length,
        refundedCount: earnings.filter((e) => e.status === 'REFUNDED').length,
        paidPayoutsCount: balances.paidPayoutsCount,
        nextScheduledPayoutDate: getNextScheduledPayoutDate(payoutAccount?.frequency),
      },
      chart: buildChartData(earnings, period),
      earnings: earnings.map((e) => mapEarningToDto(e, nowMs)),
      payoutRequests: payoutRequests.map((r) => mapPayoutRequestToDto(r)),
    };
  }

  /**
   * Moves READY_TO_CLAIM order earnings into CLAIMED (Wallet Available Balance).
   */

  async claimEarnings(
    merchantIdentifier: string | undefined,
    payload: { earningIds?: string[]; claimAll?: boolean },
  ) {
    const merchant = await this.repository.resolveMerchant(merchantIdentifier);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${merchantIdentifier || 'default'}' not found.`);
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await this.repository.lockMerchantRow(tx, merchant.id);
      await this.syncMerchantEarnings(merchant.id, tx);

      const where: any = {
        merchantId: merchant.id,
        status: 'READY_TO_CLAIM',
      };
      if (!payload?.claimAll && Array.isArray(payload?.earningIds) && payload.earningIds.length > 0) {
        where.id = { in: payload.earningIds };
      }

      const targets = await tx.orderEarning.findMany({ where });
      if (targets.length === 0) {
        throw new BadRequestException(
          'No earnings are currently in the Ready to Claim stage.',
        );
      }

      const now = new Date();
      await tx.orderEarning.updateMany({
        where: { id: { in: targets.map((t: any) => t.id) } },
        data: { status: 'CLAIMED', claimedAt: now },
      });

      const claimedAmount = round2(
        targets.reduce((sum: number, t: any) => sum + Number(t.netAmount), 0),
      );

      await tx.activityLog.create({
        data: {
          action: 'EARNINGS_CLAIMED',
          entityType: 'Merchant',
          entityId: merchant.id,
          newValues: {
            claimedCount: targets.length,
            claimedAmount,
            earningIds: targets.map((t: any) => t.id),
          },
          notes: `Merchant ${merchant.merchantCode} claimed ${targets.length} order earning(s) totaling ৳${claimedAmount}`,
        },
      });

      return { claimedCount: targets.length, claimedAmount };
    });

    const dashboard = await this.getMerchantEarningsDashboard(merchant.id);
    return {
      ...result,
      summary: dashboard.summary,
    };
  }

  /**
   * Merchant submits a withdrawal / payout request from wallet or Claim stage.
   */

  async listAdminOrderEarnings(filters?: {
    merchantId?: string;
    merchantCode?: string;
    status?: string;
    search?: string;
  }) {
    let resolvedMerchantId: string | undefined;
    const rawIdentifier = (filters?.merchantId || filters?.merchantCode || '').trim();
    if (rawIdentifier && rawIdentifier.toUpperCase() !== 'ALL') {
      const m = await this.repository.resolveMerchant(rawIdentifier);
      if (!m) return [];
      resolvedMerchantId = m.id;
    }

    await this.syncMerchantEarnings(resolvedMerchantId);

    const rows = await this.repository.findAdminOrderEarnings({
      merchantId: resolvedMerchantId,
      status: filters?.status,
      search: filters?.search,
    });

    const nowMs = Date.now();
    return rows.map((e: any) => mapEarningToDto(e, nowMs));
  }

  /**
   * Admin: Early release of a PENDING order earning to READY_TO_CLAIM when return risk is cleared.
   */

  async releaseOrderEarningEarly(earningId: string, adminId?: string) {
    const lookup = await this.repository.findEarningById(earningId);
    if (!lookup) {
      throw new NotFoundException(`Order earning '${earningId}' not found.`);
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.repository.lockOrderEarningRow(tx, lookup.id);
      const existing = await this.repository.findEarningById(lookup.id, tx);
      if (!existing) {
        throw new NotFoundException(`Order earning '${earningId}' not found.`);
      }
      if (existing.status !== 'PENDING') {
        throw new BadRequestException(
          `Only PENDING earnings can be released early (current status: ${existing.status}).`,
        );
      }

      const row = await tx.orderEarning.update({
        where: { id: existing.id },
        data: {
          status: 'READY_TO_CLAIM',
          claimableAt: now,
          releasedByAdmin: true,
        },
        include: {
          merchant: { select: { id: true, merchantCode: true, businessName: true } },
          order: { select: { customerName: true, status: true } },
        },
      });

      await tx.activityLog.create({
        data: {
          userId: adminId,
          action: 'EARNING_EARLY_RELEASED',
          entityType: 'OrderEarning',
          entityId: row.id,
          previousValues: { status: 'PENDING', claimableAt: existing.claimableAt },
          newValues: { status: 'READY_TO_CLAIM', claimableAt: now, releasedByAdmin: true },
          notes: `Admin released order ${existing.orderNumber} earning early to Ready to Claim`,
        },
      });

      await tx.inAppNotification.create({
        data: {
          recipientRole: UserRole.MERCHANT,
          merchantId: existing.merchantId,
          title: 'Order Earning Ready to Claim',
          message: `Order ${existing.orderNumber} (৳${Number(existing.netAmount).toLocaleString()}) has been released to Ready to Claim.`,
          type: 'EARNING_RELEASED',
          linkUrl: '/merchant/billing',
        },
      });

      return row;
    });

    return mapEarningToDto(updated);
  }

  async updateMerchantBillingSettings(
    merchantIdentifier: string,
    payload: { returnWindowDays?: number; minPayoutAmount?: number },
  ) {
    const merchant = await this.repository.resolveMerchant(merchantIdentifier);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${merchantIdentifier}' not found.`);
    }

    const data: any = {};
    if (payload.returnWindowDays !== undefined) {
      const days = Math.round(Number(payload.returnWindowDays));
      if (!Number.isFinite(days) || days < 0 || days > 60) {
        throw new BadRequestException('Return window days must be between 0 and 60.');
      }
      data.returnWindowDays = days;
    }
    if (payload.minPayoutAmount !== undefined) {
      const min = round2(Number(payload.minPayoutAmount));
      if (!Number.isFinite(min) || min < 1) {
        throw new BadRequestException('Minimum payout amount must be at least ৳1.');
      }
      data.minPayoutAmount = min;
    }

    const updated = await this.prisma.merchant.update({
      where: { id: merchant.id },
      data,
    });

    return {
      id: updated.id,
      merchantCode: updated.merchantCode,
      businessName: updated.businessName,
      returnWindowDays: updated.returnWindowDays,
      minPayoutAmount: Number(updated.minPayoutAmount),
    };
  }

  async getBillingOverview(merchantIdentifier?: string) {
    let resolvedId: string | undefined;
    const cleanId = (merchantIdentifier || '').trim();
    if (cleanId && cleanId.toUpperCase() !== 'ALL') {
      const m = await this.repository.resolveMerchant(cleanId);
      if (!m) {
        throw new NotFoundException(`Merchant '${merchantIdentifier}' not found.`);
      }
      resolvedId = m.id;
    }

    await this.syncMerchantEarnings(resolvedId);
    return this.repository.getBillingAggregates(resolvedId);
  }
}
