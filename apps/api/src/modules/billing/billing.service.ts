import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { BillingRepository } from './billing.repository';
import { BillingEarningsService } from './billing-earnings.service';
import { BillingPayoutsService } from './billing-payouts.service';
import { BillingFinanceAnalyticsService } from './billing-finance-analytics.service';

/**
 * Facade service delegating to focused billing domain services:
 * - BillingEarningsService: order earnings, return-window promotion, claims, merchant billing settings
 * - BillingPayoutsService: payout requests, approvals, digital-proof completion, legacy settlements
 * - BillingFinanceAnalyticsService: company finance ledger CRUD, P&L analytics, operations dashboard
 */
@Injectable()
export class BillingService {
  private readonly earningsService: BillingEarningsService;
  private readonly payoutsService: BillingPayoutsService;
  private readonly financeAnalyticsService: BillingFinanceAnalyticsService;

  constructor(
    private readonly repository: BillingRepository,
    private readonly prisma: PrismaService,
    @Optional() earningsService?: BillingEarningsService,
    @Optional() payoutsService?: BillingPayoutsService,
    @Optional() financeAnalyticsService?: BillingFinanceAnalyticsService,
  ) {
    this.earningsService = earningsService ?? new BillingEarningsService(repository, prisma);
    this.payoutsService =
      payoutsService ?? new BillingPayoutsService(repository, prisma, this.earningsService);
    this.financeAnalyticsService =
      financeAnalyticsService ??
      new BillingFinanceAnalyticsService(repository, prisma, this.earningsService);
  }

  recordCompletedOrderEarning(...args: Parameters<BillingEarningsService['recordCompletedOrderEarning']>): ReturnType<BillingEarningsService['recordCompletedOrderEarning']> {
    return (this.earningsService.recordCompletedOrderEarning as any)(...args);
  }

  reverseOrderEarning(...args: Parameters<BillingEarningsService['reverseOrderEarning']>): ReturnType<BillingEarningsService['reverseOrderEarning']> {
    return (this.earningsService.reverseOrderEarning as any)(...args);
  }

  syncMerchantEarnings(...args: Parameters<BillingEarningsService['syncMerchantEarnings']>): ReturnType<BillingEarningsService['syncMerchantEarnings']> {
    return (this.earningsService.syncMerchantEarnings as any)(...args);
  }

  getMerchantEarningsDashboard(...args: Parameters<BillingEarningsService['getMerchantEarningsDashboard']>): ReturnType<BillingEarningsService['getMerchantEarningsDashboard']> {
    return (this.earningsService.getMerchantEarningsDashboard as any)(...args);
  }

  claimEarnings(...args: Parameters<BillingEarningsService['claimEarnings']>): ReturnType<BillingEarningsService['claimEarnings']> {
    return (this.earningsService.claimEarnings as any)(...args);
  }

  listAdminOrderEarnings(...args: Parameters<BillingEarningsService['listAdminOrderEarnings']>): ReturnType<BillingEarningsService['listAdminOrderEarnings']> {
    return (this.earningsService.listAdminOrderEarnings as any)(...args);
  }

  releaseOrderEarningEarly(...args: Parameters<BillingEarningsService['releaseOrderEarningEarly']>): ReturnType<BillingEarningsService['releaseOrderEarningEarly']> {
    return (this.earningsService.releaseOrderEarningEarly as any)(...args);
  }

  updateMerchantBillingSettings(...args: Parameters<BillingEarningsService['updateMerchantBillingSettings']>): ReturnType<BillingEarningsService['updateMerchantBillingSettings']> {
    return (this.earningsService.updateMerchantBillingSettings as any)(...args);
  }

  getBillingOverview(...args: Parameters<BillingEarningsService['getBillingOverview']>): ReturnType<BillingEarningsService['getBillingOverview']> {
    return (this.earningsService.getBillingOverview as any)(...args);
  }

  createPayoutRequest(...args: Parameters<BillingPayoutsService['createPayoutRequest']>): ReturnType<BillingPayoutsService['createPayoutRequest']> {
    return (this.payoutsService.createPayoutRequest as any)(...args);
  }

  cancelPayoutRequest(...args: Parameters<BillingPayoutsService['cancelPayoutRequest']>): ReturnType<BillingPayoutsService['cancelPayoutRequest']> {
    return (this.payoutsService.cancelPayoutRequest as any)(...args);
  }

  listPayoutRequests(...args: Parameters<BillingPayoutsService['listPayoutRequests']>): ReturnType<BillingPayoutsService['listPayoutRequests']> {
    return (this.payoutsService.listPayoutRequests as any)(...args);
  }

  acceptPayoutRequest(...args: Parameters<BillingPayoutsService['acceptPayoutRequest']>): ReturnType<BillingPayoutsService['acceptPayoutRequest']> {
    return (this.payoutsService.acceptPayoutRequest as any)(...args);
  }

  rejectPayoutRequest(...args: Parameters<BillingPayoutsService['rejectPayoutRequest']>): ReturnType<BillingPayoutsService['rejectPayoutRequest']> {
    return (this.payoutsService.rejectPayoutRequest as any)(...args);
  }

  bulkUpdatePayoutRequests(...args: Parameters<BillingPayoutsService['bulkUpdatePayoutRequests']>): ReturnType<BillingPayoutsService['bulkUpdatePayoutRequests']> {
    return (this.payoutsService.bulkUpdatePayoutRequests as any)(...args);
  }

  completePayoutRequest(...args: Parameters<BillingPayoutsService['completePayoutRequest']>): ReturnType<BillingPayoutsService['completePayoutRequest']> {
    return (this.payoutsService.completePayoutRequest as any)(...args);
  }

  calculateMerchantSettlement(...args: Parameters<BillingPayoutsService['calculateMerchantSettlement']>): ReturnType<BillingPayoutsService['calculateMerchantSettlement']> {
    return (this.payoutsService.calculateMerchantSettlement as any)(...args);
  }

  recordDisbursement(...args: Parameters<BillingPayoutsService['recordDisbursement']>): ReturnType<BillingPayoutsService['recordDisbursement']> {
    return (this.payoutsService.recordDisbursement as any)(...args);
  }

  getSettlementHistory(...args: Parameters<BillingPayoutsService['getSettlementHistory']>): ReturnType<BillingPayoutsService['getSettlementHistory']> {
    return (this.payoutsService.getSettlementHistory as any)(...args);
  }

  markSettlementPaid(...args: Parameters<BillingPayoutsService['markSettlementPaid']>): ReturnType<BillingPayoutsService['markSettlementPaid']> {
    return (this.payoutsService.markSettlementPaid as any)(...args);
  }

  createCompanyFinanceEntry(...args: Parameters<BillingFinanceAnalyticsService['createCompanyFinanceEntry']>): ReturnType<BillingFinanceAnalyticsService['createCompanyFinanceEntry']> {
    return (this.financeAnalyticsService.createCompanyFinanceEntry as any)(...args);
  }

  updateCompanyFinanceEntry(...args: Parameters<BillingFinanceAnalyticsService['updateCompanyFinanceEntry']>): ReturnType<BillingFinanceAnalyticsService['updateCompanyFinanceEntry']> {
    return (this.financeAnalyticsService.updateCompanyFinanceEntry as any)(...args);
  }

  deleteCompanyFinanceEntry(...args: Parameters<BillingFinanceAnalyticsService['deleteCompanyFinanceEntry']>): ReturnType<BillingFinanceAnalyticsService['deleteCompanyFinanceEntry']> {
    return (this.financeAnalyticsService.deleteCompanyFinanceEntry as any)(...args);
  }

  getAdminFinanceAnalytics(...args: Parameters<BillingFinanceAnalyticsService['getAdminFinanceAnalytics']>): ReturnType<BillingFinanceAnalyticsService['getAdminFinanceAnalytics']> {
    return (this.financeAnalyticsService.getAdminFinanceAnalytics as any)(...args);
  }

  getAdminOperationsDashboard(...args: Parameters<BillingFinanceAnalyticsService['getAdminOperationsDashboard']>): ReturnType<BillingFinanceAnalyticsService['getAdminOperationsDashboard']> {
    return (this.financeAnalyticsService.getAdminOperationsDashboard as any)(...args);
  }
}
