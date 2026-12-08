import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { FulfillmentService } from './fulfillment.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { resolveOptionalScopedMerchant } from '../../common/utils/tenant-scope.util';
import { UserRole } from '@fulfillio/contracts';
import { InitiateFulfillmentDto, TransitionFulfillmentDto } from './dto/fulfillment.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('fulfillments')
export class FulfillmentController {
  constructor(private readonly fulfillmentService: FulfillmentService) {}

  @Get()
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
  getAll(
    @Request() req: any,
    @Query('status') status?: string,
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
  ) {
    const scopedMerchant = resolveOptionalScopedMerchant(req, merchantId || merchantCode);
    return this.fulfillmentService.getAll(scopedMerchant, status);
  }

  @Get('order/:orderId')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
  getByOrder(@Request() req: any, @Param('orderId') orderId: string) {
    const scopedMerchant = resolveOptionalScopedMerchant(req);
    return this.fulfillmentService.getByOrder(scopedMerchant, orderId);
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  initiate(@Request() req: any, @Body() body: InitiateFulfillmentDto) {
    const scopedMerchant = resolveOptionalScopedMerchant(req, body.merchantId);
    return this.fulfillmentService.initiate(scopedMerchant, body);
  }

  @Patch(':id/status')
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  transition(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: TransitionFulfillmentDto,
  ) {
    const scopedMerchant = resolveOptionalScopedMerchant(req);
    return this.fulfillmentService.transition(scopedMerchant, id, body.status);
  }
}
