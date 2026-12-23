import {
  Controller,
  Post,
  Get,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
  Request,
} from '@nestjs/common';
import { MerchantService } from './merchant.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { JwtOrApiKeyGuard } from '../auth/guards/jwt-or-api-key.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { requireScopedMerchant } from '../../common/utils/tenant-scope.util';
import { UserRole, MerchantStatus } from '@fulfillio/contracts';
import {
  ConfigureWebhookDto,
  ReviewMerchantVerificationDto,
  UpdateMerchantProfileDto,
  UpdateMerchantStatusAndRatesDto,
  UpdateMerchantStatusDto,
  UploadMerchantDocumentDto,
} from './dto/merchant.dto';

@Controller('merchants')
export class MerchantController {
  constructor(private readonly merchantService: MerchantService) {}

  /**
   * Staff/Admin directory of merchants (Protected: Admin & Warehouse Operator only)
   */
  @Get('public-directory')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async getPublicDirectory(@Request() req: any) {
    const isAdmin = req?.user?.role === UserRole.SUPER_ADMIN;
    return this.merchantService.listMerchants({ limit: 100 }, !isAdmin);
  }

  /**
   * Update merchant status (Approve / Suspend) — Super Admin only
   */
  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async updateStatus(
    @Param('id') merchantId: string,
    @Body() body: UpdateMerchantStatusDto,
  ) {
    return this.merchantService.updateMerchantStatusAndRates(merchantId, { status: body.status });
  }

  /**
   * Approve or Reject merchant payout account details — Super Admin only
   */
  @Patch(':id/payout-status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async updatePayoutStatus(
    @Param('id') merchantId: string,
    @Body() body: ReviewMerchantVerificationDto,
  ) {
    return this.merchantService.updatePayoutStatus(merchantId, body);
  }

  /**
   * Approve or Reject merchant KYC identity documents — Super Admin only
   */
  @Patch(':id/kyc-status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async updateKycStatus(
    @Param('id') merchantId: string,
    @Body() body: ReviewMerchantVerificationDto,
  ) {
    return this.merchantService.updateKycStatus(merchantId, body);
  }

  /**
   * Super Admin / Warehouse Staff: List all registered merchants with stats
   */
  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async listMerchants(
    @Request() req: any,
    @Query('status') status?: MerchantStatus,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const isAdmin = req?.user?.role === UserRole.SUPER_ADMIN;
    return this.merchantService.listMerchants(
      {
        status,
        search,
        page: page ? parseInt(page, 10) : 1,
        limit: limit ? parseInt(limit, 10) : 20,
      },
      !isAdmin,
    );
  }

  /**
   * Super Admin / Warehouse Staff: Get single merchant full details
   */
  @Get('detail/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async getMerchantDetail(@Request() req: any, @Param('id') id: string) {
    const isAdmin = req?.user?.role === UserRole.SUPER_ADMIN;
    return this.merchantService.getMerchantDetail(id, !isAdmin);
  }

  /**
   * Get merchant store profile.
   * - JWT sessions receive full profile (for Merchant Portal / Admin).
   * - Storefront API keys receive redacted store metadata (no raw NID, KYC docs, or bank account numbers).
   */
  @Get('profile')
  @UseGuards(JwtOrApiKeyGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async getProfile(
    @Request() req: any,
    @Query('merchantCode') merchantCode?: string,
  ) {
    const scopedMerchant = requireScopedMerchant(req, merchantCode);
    const fullProfile = await this.merchantService.getProfile(scopedMerchant);

    if (req?.authMethod === 'API_KEY') {
      return {
        id: fullProfile.id,
        merchantCode: fullProfile.merchantCode,
        businessName: fullProfile.businessName,
        storeName: fullProfile.storeName,
        status: fullProfile.status,
        verified: fullProfile.verified,
        kycStatus: fullProfile.kycData?.verificationStatus || 'UNVERIFIED',
        payoutStatus: fullProfile.payoutAccount?.status || 'UNVERIFIED',
        webhookUrl: fullProfile.webhookUrl,
        baseHandlingFee: fullProfile.baseHandlingFee,
        monthlyStorageFee: fullProfile.monthlyStorageFee,
      };
    }

    return fullProfile;
  }

  /**
   * Update merchant profile, KYC & payout info (JWT session only — never storefront API key)
   */
  @Patch('profile')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  async updateProfile(
    @Request() req: any,
    @Query('merchantCode') merchantCode: string | undefined,
    @Body() body: UpdateMerchantProfileDto,
  ) {
    const scopedMerchant = requireScopedMerchant(
      req,
      body?.merchantId || body?.merchantCode || merchantCode,
    );
    return this.merchantService.updateProfile(
      scopedMerchant,
      body,
      req?.user?.sub ? String(req.user.sub) : undefined,
    );
  }

  /**
   * Upload KYC/payout verification documents (JWT session only)
   */
  @Post('profile/upload')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  async uploadDocument(
    @Request() req: any,
    @Query('merchantCode') merchantCode: string | undefined,
    @Body() body: UploadMerchantDocumentDto,
  ) {
    const scopedMerchant = requireScopedMerchant(
      req,
      body?.merchantId || body?.merchantCode || merchantCode,
    );
    return this.merchantService.saveUploadedDocument(scopedMerchant, body);
  }

  @Patch(':id/status-and-rates')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async updateStatusAndRates(
    @Param('id') merchantId: string,
    @Body() body: UpdateMerchantStatusAndRatesDto,
  ) {
    return this.merchantService.updateMerchantStatusAndRates(merchantId, body);
  }

  /**
   * Get masked webhook configuration (JWT session only)
   */
  @Get('webhooks')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  async getWebhookConfig(
    @Request() req: any,
    @Query('merchantCode') merchantCode?: string,
  ) {
    const scopedMerchant = requireScopedMerchant(req, merchantCode);
    return this.merchantService.getWebhookConfig(scopedMerchant);
  }

  /**
   * Reveal webhook signing secret (JWT session only, rate-limited)
   */
  @Get('webhooks/secret')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  @RateLimit({ limit: 30, windowMs: 60_000, scope: 'merchants:webhook-secret' })
  async revealWebhookSecret(
    @Request() req: any,
    @Query('merchantCode') merchantCode?: string,
  ) {
    const scopedMerchant = requireScopedMerchant(req, merchantCode);
    return this.merchantService.revealWebhookSecret(scopedMerchant);
  }

  /**
   * Configure outbound webhook URL (JWT session only — protected against SSRF)
   */
  @Post('webhooks')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  async configureWebhook(@Request() req: any, @Body() body: ConfigureWebhookDto) {
    const scopedMerchant = requireScopedMerchant(req, body?.merchantId || body?.merchantCode);
    return this.merchantService.configureWebhook(
      scopedMerchant,
      body.webhookUrl,
      Boolean(body.rotateSecret),
    );
  }

  /**
   * Rotate webhook signing secret (JWT session only, rate-limited)
   */
  @Post('webhooks/rotate-secret')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  @RateLimit({ limit: 10, windowMs: 60_000, scope: 'merchants:webhook-rotate' })
  async rotateWebhookSecret(
    @Request() req: any,
    @Body() body?: { merchantId?: string; merchantCode?: string },
    @Query('merchantCode') merchantCode?: string,
  ) {
    const scopedMerchant = requireScopedMerchant(
      req,
      body?.merchantId || body?.merchantCode || merchantCode,
    );
    return this.merchantService.rotateWebhookSecret(scopedMerchant);
  }

  /**
   * List recent webhook delivery logs (JWT session only)
   */
  @Get('webhooks/logs')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  async listWebhookLogs(
    @Request() req: any,
    @Query('merchantCode') merchantCode?: string,
    @Query('limit') limit?: string,
  ) {
    const scopedMerchant = requireScopedMerchant(req, merchantCode);
    return this.merchantService.listWebhookLogs(
      scopedMerchant,
      limit ? parseInt(limit, 10) : 25,
    );
  }

  /**
   * Send a signed test ping to the configured webhook endpoint (JWT session only, rate-limited)
   */
  @Post('webhooks/test')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  @RateLimit({ limit: 10, windowMs: 60_000, scope: 'merchants:webhook-test' })
  async sendTestWebhookPing(
    @Request() req: any,
    @Body() body?: { merchantId?: string; merchantCode?: string },
    @Query('merchantCode') merchantCode?: string,
  ) {
    const scopedMerchant = requireScopedMerchant(
      req,
      body?.merchantId || body?.merchantCode || merchantCode,
    );
    return this.merchantService.sendTestWebhookPing(scopedMerchant);
  }

  @Get('dashboard')
  @UseGuards(JwtOrApiKeyGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async getDashboard(@Request() req: any, @Query('merchantCode') merchantCode?: string) {
    const scopedMerchant = requireScopedMerchant(req, merchantCode);
    return this.merchantService.getDashboardStats(scopedMerchant);
  }
}
