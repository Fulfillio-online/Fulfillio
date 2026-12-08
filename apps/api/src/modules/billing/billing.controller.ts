import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { EarningsChartPeriod, UserRole } from '@fulfillio/contracts';
import { BillingService } from './billing.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { JwtOrApiKeyGuard } from '../auth/guards/jwt-or-api-key.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  requireScopedMerchant,
  resolveOptionalScopedMerchant,
} from '../../common/utils/tenant-scope.util';
import {
  BulkUpdatePayoutRequestsDto,
  CancelPayoutRequestDto,
  ClaimEarningsDto,
  CompletePayoutRequestDto,
  CreateFinanceEntryDto,
  CreatePayoutRequestDto,
  GenerateCycleDto,
  RecordDisbursementDto,
  RejectPayoutRequestDto,
  UpdateFinanceEntryDto,
  UpdateMerchantBillingSettingsDto,
} from './dto/billing.dto';

@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  private resolveAdminContext(req: any): { adminId?: string; adminName?: string } {
    return {
      adminId: req?.user?.id || req?.user?.sub,
      adminName: req?.user?.name || req?.user?.email || 'Super Admin',
    };
  }

  /**
   * Merchant Earnings & Payouts dynamic dashboard (Read-only: JWT or API Key)
   */
  @Get('earnings')
  @UseGuards(JwtOrApiKeyGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  async getMerchantEarnings(
    @Request() req: any,
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
    @Query('period') period?: EarningsChartPeriod,
  ) {
    const effectiveMerchant = requireScopedMerchant(req, merchantId || merchantCode);
    return this.billingService.getMerchantEarningsDashboard(
      effectiveMerchant,
      period || 'THIS_MONTH',
    );
  }

  /**
   * Merchant claims READY_TO_CLAIM earnings into wallet balance (JWT session only)
   */
  @Post('earnings/claim')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  async claimEarnings(
    @Request() req: any,
    @Query('merchantCode') merchantCode: string | undefined,
    @Body() body: ClaimEarningsDto,
  ) {
    const effectiveMerchant = requireScopedMerchant(
      req,
      body?.merchantId || body?.merchantCode || merchantCode,
    );
    return this.billingService.claimEarnings(effectiveMerchant, body || {});
  }

  /**
   * Admin: Release a PENDING order earning early to READY_TO_CLAIM
   */
  @Post('earnings/:id/release')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async releaseOrderEarning(@Request() req: any, @Param('id') id: string) {
    const { adminId } = this.resolveAdminContext(req);
    return this.billingService.releaseOrderEarningEarly(id, adminId);
  }

  /**
   * Admin: List all order earnings across merchants with status/search filters
   */
  @Get('admin/earnings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async listAdminOrderEarnings(
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    return this.billingService.listAdminOrderEarnings({
      merchantId,
      merchantCode,
      status,
      search,
    });
  }

  /**
   * Admin: Update merchant return window days & minimum payout amount
   */
  @Patch('merchants/:merchantId/settings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async updateMerchantBillingSettings(
    @Param('merchantId') merchantId: string,
    @Body() body: UpdateMerchantBillingSettingsDto,
  ) {
    return this.billingService.updateMerchantBillingSettings(merchantId, body || {});
  }

  /**
   * List payout requests (Admin sees all or filtered; Merchant strictly scoped to own requests)
   */
  @Get('payout-requests')
  @UseGuards(JwtOrApiKeyGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  async listPayoutRequests(
    @Request() req: any,
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
    @Query('status') status?: string,
    @Query('method') method?: string,
    @Query('search') search?: string,
  ) {
    const scopedMerchant = resolveOptionalScopedMerchant(req, merchantId || merchantCode);
    return this.billingService.listPayoutRequests({
      merchantId: scopedMerchant,
      status,
      method,
      search,
    });
  }

  /**
   * Merchant submits a withdrawal / payout request (JWT session only — never storefront API key)
   */
  @Post('payout-requests')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  async createPayoutRequest(
    @Request() req: any,
    @Query('merchantCode') merchantCode: string | undefined,
    @Body() body: CreatePayoutRequestDto,
  ) {
    const effectiveMerchant = requireScopedMerchant(
      req,
      body?.merchantId || body?.merchantCode || merchantCode,
    );
    return this.billingService.createPayoutRequest(effectiveMerchant, body);
  }

  /**
   * Merchant cancels own PENDING payout request (JWT session only)
   */
  @Post('payout-requests/:id/cancel')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  async cancelPayoutRequest(
    @Request() req: any,
    @Param('id') id: string,
    @Query('merchantCode') merchantCode?: string,
    @Body() body?: CancelPayoutRequestDto,
  ) {
    const effectiveMerchant = requireScopedMerchant(
      req,
      body?.merchantId || body?.merchantCode || merchantCode,
    );
    return this.billingService.cancelPayoutRequest(id, effectiveMerchant);
  }

  /**
   * Admin: Accept payout request
   */
  @Patch('payout-requests/:id/accept')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async acceptPayoutRequest(@Request() req: any, @Param('id') id: string) {
    const { adminId } = this.resolveAdminContext(req);
    return this.billingService.acceptPayoutRequest(id, adminId);
  }

  /**
   * Admin: Reject payout request with optional reason (restores wallet balance)
   */
  @Patch('payout-requests/:id/reject')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async rejectPayoutRequest(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body?: RejectPayoutRequestDto,
  ) {
    const { adminId } = this.resolveAdminContext(req);
    return this.billingService.rejectPayoutRequest(id, body?.rejectionReason, adminId);
  }

  /**
   * Admin: Bulk accept or reject payout requests
   */
  @Post('payout-requests/bulk-status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async bulkUpdatePayoutRequests(
    @Request() req: any,
    @Body() body: BulkUpdatePayoutRequestsDto,
  ) {
    const { adminId } = this.resolveAdminContext(req);
    return this.billingService.bulkUpdatePayoutRequests(
      body?.ids || [],
      body?.action,
      body?.rejectionReason,
      adminId,
    );
  }

  /**
   * Admin: Settle payout request with MANDATORY TrxID + Digital Proof receipt upload
   */
  @Post('payout-requests/:id/pay')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async completePayoutRequest(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: CompletePayoutRequestDto,
  ) {
    const { adminId, adminName } = this.resolveAdminContext(req);
    return this.billingService.completePayoutRequest(id, {
      ...body,
      paidByAdminId: adminId,
      paidByAdminName: body?.paidByAdminName || adminName,
    });
  }

  /**
   * Get billing settlements history / disbursement ledger (strictly tenant-scoped)
   */
  @Get('settlements')
  @UseGuards(JwtOrApiKeyGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  async getSettlements(
    @Request() req: any,
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
  ) {
    const effective = resolveOptionalScopedMerchant(req, merchantId || merchantCode);
    return this.billingService.getSettlementHistory(effective);
  }

  /**
   * Get billing KPIs and dynamic COD/earnings aggregate summary (strictly tenant-scoped)
   */
  @Get('overview')
  @UseGuards(JwtOrApiKeyGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  async getOverview(
    @Request() req: any,
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
  ) {
    const effective = resolveOptionalScopedMerchant(req, merchantId || merchantCode);
    return this.billingService.getBillingOverview(effective);
  }

  /**
   * Admin: Generate a periodic settlement cycle for a merchant
   */
  @Post('generate-cycle')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async generateCycle(@Body() body: GenerateCycleDto) {
    return this.billingService.calculateMerchantSettlement(
      body.merchantId,
      body.grossCod,
      body.ordersCount,
    );
  }

  /**
   * Admin: Record an on-demand / partial / installment disbursement
   */
  @Post('disburse')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async disburse(@Body() body: RecordDisbursementDto) {
    return this.billingService.recordDisbursement({
      merchantId: body.merchantId,
      amount: body.amount,
      paymentMethod: body.paymentMethod,
      paidAt: body.paidAt ? new Date(body.paidAt) : new Date(),
      notes: body.notes,
      trxId: body.trxId,
      proofDocumentUrl: body.proofDocumentUrl,
      proofDocumentName: body.proofDocumentName,
      proofDocumentMime: body.proofDocumentMime,
    });
  }

  /**
   * Admin: Overall Finance, COD Settlement, 3PL P&L, and Order Volume Analytics
   */
  @Get('admin/finance-analytics')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async getAdminFinanceAnalytics(
    @Query('preset') preset?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
  ) {
    return this.billingService.getAdminFinanceAnalytics({
      preset,
      startDate,
      endDate,
      merchantIdentifier: merchantId || merchantCode || 'ALL',
    });
  }

  /**
   * Admin: Create a Company Finance Entry (Operating Expense or Manual Income)
   */
  @Post('admin/finance-entries')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async createFinanceEntry(
    @Request() req: any,
    @Body() body: CreateFinanceEntryDto,
  ) {
    const adminCtx = this.resolveAdminContext(req);
    return this.billingService.createCompanyFinanceEntry(body, adminCtx);
  }

  /**
   * Admin: Update a Company Finance Entry
   */
  @Patch('admin/finance-entries/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async updateFinanceEntry(
    @Param('id') id: string,
    @Body() body: UpdateFinanceEntryDto,
  ) {
    return this.billingService.updateCompanyFinanceEntry(id, body || {});
  }

  /**
   * Admin: Delete a Company Finance Entry
   */
  @Delete('admin/finance-entries/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async deleteFinanceEntry(@Param('id') id: string) {
    return this.billingService.deleteCompanyFinanceEntry(id);
  }

  /**
   * Admin / Staff: Real-time Warehouse Operations Dashboard
   */
  @Get('admin/operations-dashboard')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async getAdminOperationsDashboard() {
    return this.billingService.getAdminOperationsDashboard();
  }

  /**
   * Admin: Mark a settlement cycle as paid
   */
  @Post(':id/mark-paid')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async markPaid(@Param('id') settlementId: string) {
    return this.billingService.markSettlementPaid(settlementId);
  }
}
