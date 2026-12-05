import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { FulfillmentService, FulfillmentStatus } from './fulfillment.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { resolveOptionalScopedMerchant } from '../../common/utils/tenant-scope.util';
import { UserRole } from '@fulfillio/contracts';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('fulfillments')
export class FulfillmentController {
  constructor(private readonly fulfillmentService: FulfillmentService) {}

  @Get()
  getAll(@Request() req: any, @Query('status') status?: string) {
    const scopedMerchant = resolveOptionalScopedMerchant(req);
    return this.fulfillmentService.getAll(scopedMerchant, status);
  }

  @Get('order/:orderId')
  getByOrder(@Request() req: any, @Param('orderId') orderId: string) {
    const scopedMerchant = resolveOptionalScopedMerchant(req);
    return this.fulfillmentService.getByOrder(scopedMerchant, orderId);
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  initiate(@Request() req: any, @Body() body: { orderId: string; warehouseId: string; assignedTo?: string }) {
    const scopedMerchant = resolveOptionalScopedMerchant(req);
    return this.fulfillmentService.initiate(scopedMerchant, body);
  }

  @Patch(':id/status')
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  transition(
    @Request() req: any,
    @Param('id') id: string,
    @Body('status') status: FulfillmentStatus,
  ) {
    const scopedMerchant = resolveOptionalScopedMerchant(req);
    return this.fulfillmentService.transition(scopedMerchant, id, status);
  }
}
