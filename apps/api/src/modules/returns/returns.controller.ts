import { Controller, Post, Get, Body, Query, Param, Request, UseGuards } from '@nestjs/common';
import { ReturnsService } from './returns.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { JwtOrApiKeyGuard } from '../auth/guards/jwt-or-api-key.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { resolveOptionalScopedMerchant } from '../../common/utils/tenant-scope.util';
import { UserRole } from '@fulfillio/contracts';

@Controller('returns')
@UseGuards(JwtOrApiKeyGuard, RolesGuard)
export class ReturnsController {
  constructor(private readonly returnsService: ReturnsService) {}

  /**
   * List all returned orders / RTO records (strictly tenant-scoped for merchants)
   */
  @Get()
  async listReturns(
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
    @Request() req?: any,
  ) {
    const effectiveMerchant = resolveOptionalScopedMerchant(req, merchantId || merchantCode);
    return this.returnsService.listReturns(effectiveMerchant);
  }

  /**
   * List all cancelled orders from PostgreSQL with restock status (strictly tenant-scoped for merchants)
   */
  @Get('cancelled')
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
    @Body('binCode') binCode?: string,
    @Body('notes') notes?: string,
  ) {
    return this.returnsService.restockCancelledOrder(orderId, binCode || 'A-01-01', notes);
  }

  /**
   * List stock recovery ledger entries (strictly tenant-scoped for merchants)
   */
  @Get('ledger')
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
  async intakeReturn(
    @Body('orderId') orderId: string,
    @Body('isUndamaged') isUndamaged: boolean,
    @Body('reasonNotes') reasonNotes?: string,
  ) {
    return this.returnsService.processInboundRTO(orderId, isUndamaged, reasonNotes);
  }

  /**
   * Detailed item-by-item QC inspection (Staff / Admin only)
   */
  @Post('qc-inspect')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async qcInspect(
    @Body('orderId') orderId: string,
    @Body('decisions')
    decisions: Array<{
      variantId: string;
      restockGoodQty: number;
      quarantineDamageQty: number;
      notes?: string;
    }>,
  ) {
    return this.returnsService.processDetailedQc(orderId, decisions);
  }
}
