import {
  Controller,
  Post,
  Get,
  Put,
  Param,
  Body,
  Query,
  Req,
  Headers,
  HttpCode,
  UseGuards,
  Optional,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { ShippingService } from './shipping.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CourierProvider, UserRole } from '@fulfillio/contracts';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { JwtOrApiKeyGuard } from '../auth/guards/jwt-or-api-key.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import {
  isCourierRole,
  resolveOptionalScopedMerchant,
} from '../../common/utils/tenant-scope.util';
import {
  BookBulkConsignmentsDto,
  BookConsignmentDto,
  CourierReturnRequestDto,
  SimulateCourierStatusDto,
  UpsertCourierIntegrationDto,
} from './dto/shipping.dto';

@Controller('shipping')
export class ShippingController {
  constructor(
    private readonly shippingService: ShippingService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  // =========================================================================
  // COURIER INTEGRATIONS (DB-BACKED, ENCRYPTED — ADMIN / STAFF ONLY)
  // =========================================================================

  @Get('integrations')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async listIntegrations() {
    return this.shippingService.listIntegrations();
  }

  @Put('integrations/:provider')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async upsertIntegration(
    @Param('provider') provider: string,
    @Body() body: UpsertCourierIntegrationDto,
  ) {
    return this.shippingService.upsertIntegration(provider, body);
  }

  @Post('integrations/:provider/test')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async testConnection(@Param('provider') provider: string) {
    return this.shippingService.testConnection(provider);
  }

  @Get('integrations/:provider/balance')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async getBalance(@Param('provider') provider: string) {
    return this.shippingService.getCourierBalance(provider);
  }

  // =========================================================================
  // CONSIGNMENT BOOKING (SINGLE & BULK — STAFF / ADMIN ONLY)
  // =========================================================================

  private async extractActor(req: any, body?: any) {
    const u = req?.user;
    if (!u) return undefined;

    const jwtRole = u.role as string | undefined;
    const rawHId = req?.headers?.['x-staff-id'];
    const hId = Array.isArray(rawHId) ? rawHId[0] : rawHId;
    const requestedOverrideId =
      typeof body?.actorStaffId === 'string' && body.actorStaffId.trim()
        ? body.actorStaffId.trim()
        : typeof hId === 'string' && hId.trim()
          ? hId.trim()
          : undefined;

    if (
      jwtRole === UserRole.SUPER_ADMIN &&
      requestedOverrideId &&
      requestedOverrideId !== u.sub
    ) {
      if (typeof this.prisma?.user?.findUnique !== 'function') {
        throw new ForbiddenException(
          'Staff override verification is unavailable in this execution context.',
        );
      }
      const targetUser = await this.prisma.user.findUnique({
        where: { id: requestedOverrideId },
        select: {
          id: true,
          staffCode: true,
          name: true,
          role: true,
          isActive: true,
        },
      });
      const allowedStaffRoles = new Set<string>([
        UserRole.SUPER_ADMIN,
        UserRole.WAREHOUSE_OPERATOR,
        UserRole.COURIER_AGENT,
      ]);
      if (
        !targetUser ||
        targetUser.isActive === false ||
        !allowedStaffRoles.has(targetUser.role)
      ) {
        throw new BadRequestException(
          `Invalid or inactive staff override target '${requestedOverrideId}'.`,
        );
      }
      return {
        staffId: targetUser.id,
        staffCode: targetUser.staffCode || null,
        staffName: targetUser.name || 'Warehouse Staff',
      };
    }

    const staffId = u.sub ? String(u.sub) : null;
    const staffCode = u.staffCode ? String(u.staffCode) : null;
    const staffName =
      u.name || (jwtRole === UserRole.SUPER_ADMIN ? 'Super Admin' : u.email || null);
    if (!staffName && !staffId) return undefined;
    return {
      staffId,
      staffCode,
      staffName: String(staffName || 'Warehouse Staff'),
    };
  }

  @Post('book')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async book(@Req() req: any, @Body() body: BookConsignmentDto) {
    return this.shippingService.bookConsignment(body.orderId, body.provider, {
      note: body.note,
      deliveryType: body.deliveryType as 0 | 1 | undefined,
      exchange: body.exchange,
      alternativePhone: body.alternativePhone,
      recipientEmail: body.recipientEmail,
      forceRebook: body.forceRebook,
      actor: await this.extractActor(req, body),
    });
  }

  @Post('book/bulk')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async bookBulk(@Req() req: any, @Body() body: BookBulkConsignmentsDto) {
    return this.shippingService.bookBulkConsignments(
      body.orderIds || [],
      body.provider,
      await this.extractActor(req, body),
    );
  }

  // =========================================================================
  // LIVE STATUS SYNC, TRACKING HISTORY & RETURN REQUESTS
  // =========================================================================

  @Get('consignments')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async listConsignments(
    @Query('provider') provider?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ) {
    return this.shippingService.listHandedOverConsignments({
      provider,
      status,
      search,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post('orders/:orderId/simulate-status')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async simulateOrderCourierStatus(
    @Req() req: any,
    @Param('orderId') orderId: string,
    @Body() body: SimulateCourierStatusDto,
  ) {
    return this.shippingService.updateOrderCourierStatusFromSimulator(
      orderId,
      body,
      await this.extractActor(req, body),
    );
  }

  @Post('orders/:orderId/sync-status')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async syncOrderStatus(@Param('orderId') orderId: string) {
    return this.shippingService.syncOrderCourierStatus(orderId);
  }

  @Get('orders/:orderId/tracking-history')
  @UseGuards(JwtOrApiKeyGuard, RolesGuard)
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.COURIER_AGENT,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
  async getOrderTrackingHistory(@Req() req: any, @Param('orderId') orderId: string) {
    const scopedMerchantId = isCourierRole(req.user?.role)
      ? undefined
      : resolveOptionalScopedMerchant(req);
    return this.shippingService.getOrderTrackingHistory(orderId, scopedMerchantId);
  }

  @Post('orders/:orderId/return-request')
  @UseGuards(JwtOrApiKeyGuard, RolesGuard)
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.COURIER_AGENT,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
  async createReturnRequest(
    @Req() req: any,
    @Param('orderId') orderId: string,
    @Body() body: CourierReturnRequestDto,
  ) {
    const scopedMerchantId = isCourierRole(req.user?.role)
      ? undefined
      : resolveOptionalScopedMerchant(req);
    return this.shippingService.createCourierReturnRequest(
      orderId,
      body?.reason,
      scopedMerchantId,
    );
  }

  // =========================================================================
  // MANIFEST & PUBLIC TRACKING
  // =========================================================================

  @Get('manifest/:provider')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async getManifest(@Param('provider') provider: CourierProvider) {
    return this.shippingService.generateHandoverManifest(provider);
  }

  /**
   * Public tracking lookup (No JWT required, rate-limited, minimal non-PII response)
   */
  @Get('tracking/:code')
  @RateLimit({ limit: 60, windowMs: 60_000, scope: 'shipping:public-tracking' })
  async getTracking(@Param('code') code: string) {
    return this.shippingService.getPublicTracking(code);
  }

  // =========================================================================
  // WEBHOOK LOGS & INWARD WEBHOOK RECEIVER
  // =========================================================================

  @Get('webhooks/logs')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async getWebhookLogs(
    @Query('provider') provider?: string,
    @Query('limit') limit?: string,
  ) {
    return this.shippingService.listWebhookLogs(provider, limit ? Number(limit) : 30);
  }

  /**
   * Inward courier webhook receiver (Steadfast / Pathao / RedX)
   * Verifies X-Signature (HMAC-SHA256) / Bearer token + Idempotency-Key
   */
  @Post('webhooks/:provider')
  @HttpCode(200)
  @RateLimit({ limit: 300, windowMs: 60_000, scope: 'shipping:inward-webhook' })
  async handleWebhook(
    @Param('provider') provider: string,
    @Body() body: any,
    @Req() req: any,
    @Headers() headers: Record<string, string | string[] | undefined>,
  ) {
    return this.shippingService.processCourierWebhook(provider, body, req?.rawBody, headers);
  }
}
