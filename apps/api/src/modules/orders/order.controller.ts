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
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { OrderService } from './order.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { JwtOrApiKeyGuard } from '../auth/guards/jwt-or-api-key.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  isStaffRole,
  requireScopedMerchant,
  resolveOptionalScopedMerchant,
} from '../../common/utils/tenant-scope.util';
import { PackagingType, OrderStatus, UserRole } from '@fulfillio/contracts';

@Controller('orders')
@UseGuards(JwtOrApiKeyGuard, RolesGuard)
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  /**
   * List orders with pagination, search, status filtering, and strict multi-tenant isolation
   */
  @Get()
  async listOrders(
    @Request() req: any,
    @Query('status') status?: OrderStatus,
    @Query('search') search?: string,
    @Query('merchantId') merchantIdQuery?: string,
    @Query('merchantCode') merchantCodeQuery?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('courier') courier?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const rawMerchant = resolveOptionalScopedMerchant(
      req,
      merchantIdQuery || merchantCodeQuery,
    );

    let effectiveMerchantId: string | undefined = undefined;
    if (rawMerchant) {
      const merchant = await this.orderService.resolveMerchant(rawMerchant);
      if (merchant) {
        effectiveMerchantId = merchant.id;
      }
    }

    return this.orderService.listOrders({
      merchantId: effectiveMerchantId,
      status,
      search,
      dateFrom,
      dateTo,
      courier,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 50,
    });
  }

  /**
   * Check customer phone number against BD Courier Fraud & Delivery Ratio Shield
   * (Declared before :id route to ensure clean route matching)
   */
  @Get('fraud-check/:phone')
  async checkFraudRatio(@Param('phone') phone: string) {
    return this.orderService.evaluateCustomerFraudRatio(phone);
  }

  /**
   * Get single order by ID with line items and fulfillments (tenant-isolated)
   */
  @Get(':id')
  async getOrderById(@Request() req: any, @Param('id') id: string) {
    const rawMerchant = resolveOptionalScopedMerchant(req);
    let effectiveMerchantId: string | undefined = undefined;
    if (rawMerchant) {
      const merchant = await this.orderService.resolveMerchant(rawMerchant);
      if (merchant) effectiveMerchantId = merchant.id;
    }
    return this.orderService.getOrderById(id, effectiveMerchantId);
  }

  /**
   * Update order status (Merchants restricted to CANCELLED on own orders; warehouse transitions require Staff/Admin)
   */
  @Patch(':id/status')
  async updateStatus(
    @Request() req: any,
    @Param('id') id: string,
    @Body('status') status: OrderStatus,
    @Body('isMemoPrinted') isMemoPrinted?: boolean,
  ) {
    const isStaff = isStaffRole(req.user?.role);

    if (!isStaff) {
      const merchantAllowedStatuses: OrderStatus[] = [OrderStatus.CANCELLED];
      if (!merchantAllowedStatuses.includes(status) || isMemoPrinted !== undefined) {
        throw new ForbiddenException(
          'Merchants cannot directly set warehouse or delivery statuses. Use POST /api/orders/:id/cancel to cancel pre-dispatch orders.',
        );
      }
    }

    const rawMerchant = resolveOptionalScopedMerchant(req);
    let effectiveMerchantId: string | undefined = undefined;
    if (rawMerchant) {
      const merchant = await this.orderService.resolveMerchant(rawMerchant);
      if (merchant) effectiveMerchantId = merchant.id;
    }
    return this.orderService.updateOrderStatus(
      id,
      status,
      effectiveMerchantId,
      isStaff && isMemoPrinted !== undefined ? { isMemoPrinted: Boolean(isMemoPrinted) } : undefined,
    );
  }

  /**
   * Update order courier provider (Admin / Warehouse Staff only)
   */
  @Patch(':id/courier')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async updateCourier(
    @Param('id') id: string,
    @Body('courierProvider') courierProvider?: string | null,
  ) {
    return this.orderService.updateOrderCourier(id, courierProvider);
  }

  /**
   * Packing station line item barcode scan verification (Staff / Admin only)
   */
  @Post(':id/items/:itemId/verify')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async verifyItem(
    @Param('id') orderId: string,
    @Param('itemId') itemId: string,
    @Body('isVerified') isVerified?: boolean,
  ) {
    return this.orderService.verifyOrderItem(orderId, itemId, isVerified ?? true);
  }

  /**
   * External store ingestion endpoint (WooCommerce / Shopify / Custom REST API / Merchant Portal)
   */
  @Post()
  async ingestOrder(@Request() req: any, @Body() body: any) {
    try {
      const effectiveMerchant = requireScopedMerchant(
        req,
        body?.merchantId || body?.merchantCode,
      );
      return await this.orderService.createOrder(effectiveMerchant, body);
    } catch (err: any) {
      if (err instanceof ForbiddenException) throw err;
      console.error('[OrderController] Failed to ingest order:', err);
      throw new BadRequestException(err?.message || 'Database error occurred while saving order');
    }
  }

  /**
   * Bulk CSV / Excel Order Import endpoint (max 500 orders per request)
   */
  @Post('bulk')
  async bulkCreateOrders(@Request() req: any, @Body() body: any) {
    const effectiveMerchant = requireScopedMerchant(
      req,
      body?.merchantId || body?.merchantCode,
    );
    const ordersList = Array.isArray(body) ? body : body?.orders || [];
    if (!Array.isArray(ordersList) || ordersList.length === 0) {
      throw new BadRequestException('Provide a non-empty orders array.');
    }
    if (ordersList.length > 500) {
      throw new BadRequestException('Bulk order import is limited to a maximum of 500 orders per request.');
    }
    return this.orderService.bulkCreateOrders(effectiveMerchant, ordersList);
  }

  /**
   * Lock 4x6 Thermal Memo Print & assign Packaging Material cost (Staff / Admin only)
   */
  @Post('batch-print-lock')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async batchPrintLock(
    @Body() body: { orderIds: string[]; packagingType?: PackagingType },
  ) {
    return this.orderService.lockBatchMemoPrintAndPack(body.orderIds, body.packagingType);
  }

  /**
   * Cancel order pre-dispatch (strictly scoped to requesting merchant unless Staff/Admin)
   */
  @Post(':id/cancel')
  async cancelOrder(
    @Request() req: any,
    @Param('id') id: string,
    @Body('reason') reason?: string,
  ) {
    const rawMerchant = resolveOptionalScopedMerchant(req);
    let effectiveMerchantId: string | undefined = undefined;
    if (rawMerchant) {
      const merchant = await this.orderService.resolveMerchant(rawMerchant);
      if (merchant) effectiveMerchantId = merchant.id;
    }
    return this.orderService.cancelOrder(id, reason, effectiveMerchantId);
  }

  /**
   * Warehouse wave pick list generation (Staff / Admin only)
   */
  @Post('wave-pick')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async generateWavePick(@Body('orderIds') orderIds?: string[]) {
    return this.orderService.generateWavePickList(orderIds);
  }
}
