import { Controller, Post, Get, Patch, Body, Query, Param, Request, UseGuards } from '@nestjs/common';
import { ReturnsService } from './returns.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { JwtOrApiKeyGuard } from '../auth/guards/jwt-or-api-key.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  isStaffRole,
  resolveOptionalScopedMerchant,
} from '../../common/utils/tenant-scope.util';
import { UserRole } from '@fulfillio/contracts';
import {
  AssignReturnCourierDto,
  CreateOrderReturnRequestDto,
  IntakeReturnDto,
  QcInspectDto,
  RestockCancelledOrderDto,
  UpdateReturnTransitStatusDto,
} from './dto/returns.dto';

@Controller('returns')
@UseGuards(JwtOrApiKeyGuard, RolesGuard)
export class ReturnsController {
  constructor(private readonly returnsService: ReturnsService) {}

  /**
   * List all returned orders / RTO records (strictly tenant-scoped for merchants)
   */
  @Get()
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
  async listReturns(
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
    @Request() req?: any,
  ) {
    const effectiveMerchant = resolveOptionalScopedMerchant(req, merchantId || merchantCode);
    return this.returnsService.listReturns(effectiveMerchant);
  }

  /**
   * List return requests (alias for /returns, strictly tenant-scoped for merchants/API keys)
   */
  @Get('requests')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
  async listReturnRequests(
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
    @Request() req?: any,
  ) {
    const effectiveMerchant = resolveOptionalScopedMerchant(req, merchantId || merchantCode);
    return this.returnsService.listReturns(effectiveMerchant);
  }

  /**
   * Create a return request from Merchant Portal or External API (e.g. Supplyro)
   */
  @Post('requests')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
  async createReturnRequest(
    @Body() body: CreateOrderReturnRequestDto,
    @Request() req?: any,
  ) {
    const effectiveMerchant = resolveOptionalScopedMerchant(
      req,
      body.merchantId || body.merchantCode,
    );
    const defaultSource =
      req?.authMethod === 'API_KEY'
        ? 'API'
        : isStaffRole(req?.user?.role)
        ? 'ADMIN_MANUAL'
        : 'MERCHANT_PORTAL';
    return this.returnsService.createReturnRequest({
      orderId: body.orderId,
      reason: body.reason,
      source: body.source || defaultSource,
      merchantId: effectiveMerchant,
    });
  }

  /**
   * Warehouse assigns a courier (Steadfast / Pathao / RedX / Custom) for return pickup
   */
  @Patch(':orderId/assign-courier')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async assignReturnCourier(
    @Param('orderId') orderId: string,
    @Body() body: AssignReturnCourierDto,
  ) {
    return this.returnsService.assignReturnCourier(orderId, body);
  }

  /**
   * Warehouse updates courier return-transit status manually (or syncs arrival at warehouse)
   */
  @Patch(':orderId/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async updateReturnTransitStatus(
    @Param('orderId') orderId: string,
    @Body() body: UpdateReturnTransitStatusDto,
  ) {
    return this.returnsService.updateReturnTransitStatus(orderId, body);
  }

  /**
   * List all cancelled orders from PostgreSQL with restock status (strictly tenant-scoped for merchants)
   */
  @Get('cancelled')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
  async listCancelledOrders(
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
    @Request() req?: any,
  ) {
    const effectiveMerchant = resolveOptionalScopedMerchant(req, merchantId || merchantCode);
    return this.returnsService.listCancelledOrders(effectiveMerchant);
  }

  /**
   * Manually restock a cancelled order back to a selected warehouse bin (Staff / Admin only)
   */
  @Post('cancelled/:orderId/restock')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async restockCancelledOrder(
    @Param('orderId') orderId: string,
    @Body() body: RestockCancelledOrderDto,
  ) {
    return this.returnsService.restockCancelledOrder(
      orderId,
      body?.binCode || 'A-01-01',
      body?.notes,
    );
  }

  /**
   * List stock recovery ledger entries (strictly tenant-scoped for merchants)
   */
  @Get('ledger')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
  async listRecoveryLedger(
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
    @Request() req?: any,
  ) {
    const effectiveMerchant = resolveOptionalScopedMerchant(req, merchantId || merchantCode);
    return this.returnsService.listRecoveryLedger(effectiveMerchant);
  }

  /**
   * List available warehouse bin codes for restock dropdowns (Staff / Admin only)
   */
  @Get('bins')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async listBins() {
    return this.returnsService.listWarehouseBins();
  }

  /**
   * Get KPI statistics for returns and reverse logistics (strictly tenant-scoped for merchants)
   */
  @Get('stats')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
  async getReturnStats(
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
    @Request() req?: any,
  ) {
    const effectiveMerchant = resolveOptionalScopedMerchant(req, merchantId || merchantCode);
    return this.returnsService.getReturnStats(effectiveMerchant);
  }

  /**
   * Quick RTO intake (Staff / Admin only)
   */
  @Post('intake')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async intakeReturn(@Body() body: IntakeReturnDto) {
    return this.returnsService.processInboundRTO(
      body.orderId,
      body.isUndamaged,
      body.reasonNotes,
    );
  }

  /**
   * Detailed item-by-item QC inspection (Staff / Admin only)
   */
  @Post('qc-inspect')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async qcInspect(@Body() body: QcInspectDto) {
    return this.returnsService.processDetailedQc(body.orderId, body.decisions, body.binCode);
  }
}
