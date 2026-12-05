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
  HttpException,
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
import { OrderStatus, PackagingType, UserRole } from '@fulfillio/contracts';
import {
  AssignStaffDto,
  BatchPrintLockDto,
  BulkAssignStaffDto,
  BulkCreateOrdersDto,
  CancelOrderDto,
  CreateOrderDto,
  UpdateOrderCourierDto,
  UpdateOrderNotesDto,
  UpdateOrderStatusDto,
  VerifyOrderItemDto,
  WavePickDto,
} from './dto/order.dto';

@Controller('orders')
@UseGuards(JwtOrApiKeyGuard, RolesGuard)
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  private extractActorFromRequest(req: any, body?: any) {
    const jwtPayload = req?.user;
    const isStaff = isStaffRole(jwtPayload?.role);
    const headerStaffId = isStaff ? req?.headers?.['x-staff-id'] : undefined;
    const headerStaffCode = isStaff ? req?.headers?.['x-staff-code'] : undefined;
    const headerStaffName = isStaff ? req?.headers?.['x-staff-name'] : undefined;
    const headerActorRole = isStaff ? req?.headers?.['x-actor-role'] : undefined;

    const staffId =
      (isStaff ? body?.actorStaffId : undefined) ||
      (Array.isArray(headerStaffId) ? headerStaffId[0] : headerStaffId) ||
      jwtPayload?.sub ||
      undefined;
    const staffCode =
      (isStaff ? body?.actorStaffCode : undefined) ||
      (Array.isArray(headerStaffCode) ? headerStaffCode[0] : headerStaffCode) ||
      jwtPayload?.staffCode ||
      undefined;
    const name =
      (isStaff ? body?.actorName : undefined) ||
      (Array.isArray(headerStaffName) ? headerStaffName[0] : headerStaffName) ||
      jwtPayload?.name ||
      (jwtPayload?.role === 'SUPER_ADMIN' ? 'Super Admin' : undefined);
    const role =
      (isStaff ? body?.actorRole : undefined) ||
      (Array.isArray(headerActorRole) ? headerActorRole[0] : headerActorRole) ||
      jwtPayload?.role ||
      undefined;

    if (!staffId && !staffCode && !name) return undefined;
    return {
      userId: jwtPayload?.sub,
      staffId: staffId ? String(staffId) : undefined,
      staffCode: staffCode ? String(staffCode) : undefined,
      name: name ? String(name) : undefined,
      role: role ? String(role) : undefined,
    };
  }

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
    @Query('assignedStaffId') assignedStaffId?: string,
    @Query('handledByStaffId') handledByStaffId?: string,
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
      assignedStaffId,
      handledByStaffId,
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
   * Bulk assign or unassign warehouse staff across multiple orders (Staff / Admin only)
   */
  @Post('bulk-assign')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async bulkAssignStaff(
    @Request() req: any,
    @Body() body: BulkAssignStaffDto,
  ) {
    return this.orderService.bulkAssignOrderStaff(body.orderIds || [], body.staffId ?? null, {
      notes: body.notes,
      actor: this.extractActorFromRequest(req, body),
    });
  }

  /**
   * Get single order by ID with line items, fulfillments, and staff attribution (tenant-isolated)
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
   * Assign or unassign a staff member to manage an order (Staff / Admin only)
   */
  @Patch(':id/assign')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async assignStaff(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: AssignStaffDto,
  ) {
    return this.orderService.assignOrderStaff(id, body.staffId ?? null, {
      notes: body.notes,
      actor: this.extractActorFromRequest(req, body),
    });
  }

  /**
   * Get full staff handling activity log for an order (Staff / Admin only)
   */
  @Get(':id/staff-activity')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async getStaffActivity(@Param('id') id: string) {
    return this.orderService.getOrderStaffActivities(id);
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
    @Body('notes') notes?: string,
    @Body() body?: UpdateOrderStatusDto,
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

    return this.orderService.updateOrderStatus(id, status, effectiveMerchantId, {
      ...(isStaff && isMemoPrinted !== undefined ? { isMemoPrinted: Boolean(isMemoPrinted) } : {}),
      notes,
      actor: this.extractActorFromRequest(req, body),
    });
  }

  /**
   * Update order courier provider (Admin / Warehouse Staff only)
   */
  @Patch(':id/courier')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async updateCourier(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: UpdateOrderCourierDto,
  ) {
    return this.orderService.updateOrderCourier(
      id,
      body?.courierProvider,
      this.extractActorFromRequest(req, body),
    );
  }

  /**
   * Update optional personalNote / courierNote on an order (Admin / Warehouse Staff only)
   */
  @Patch(':id/notes')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async updateNotes(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: UpdateOrderNotesDto,
  ) {
    return this.orderService.updateOrderNotes(
      id,
      {
        ...(body.personalNote !== undefined ? { personalNote: body.personalNote } : {}),
        ...(body.courierNote !== undefined ? { courierNote: body.courierNote } : {}),
      },
      this.extractActorFromRequest(req, body),
    );
  }

  /**
   * Packing station line item barcode scan verification (Staff / Admin only)
   */
  @Post(':id/items/:itemId/verify')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async verifyItem(
    @Param('id') orderId: string,
    @Param('itemId') itemId: string,
    @Body() body: VerifyOrderItemDto,
  ) {
    return this.orderService.verifyOrderItem(orderId, itemId, body?.isVerified ?? true);
  }

  /**
   * External store ingestion endpoint (WooCommerce / Shopify / Custom REST API / Merchant Portal)
   */
  @Post()
  async ingestOrder(@Request() req: any, @Body() body: CreateOrderDto) {
    try {
      const effectiveMerchant = requireScopedMerchant(
        req,
        body?.merchantId || body?.merchantCode,
      );
      const rawIdemHeader = req?.headers?.['idempotency-key'];
      const headerIdempotencyKey = Array.isArray(rawIdemHeader)
        ? rawIdemHeader[0]
        : rawIdemHeader;
      const enrichedBody: CreateOrderDto =
        headerIdempotencyKey && !body?.idempotencyKey
          ? { ...body, idempotencyKey: String(headerIdempotencyKey) }
          : body;
      return await this.orderService.createOrder(effectiveMerchant, enrichedBody);
    } catch (err: any) {
      if (err instanceof HttpException) {
        throw err;
      }
      throw err;
    }
  }

  /**
   * Bulk CSV / Excel Order Import endpoint (max 500 orders per request)
   */
  @Post('bulk')
  async bulkCreateOrders(@Request() req: any, @Body() body: BulkCreateOrdersDto) {
    const effectiveMerchant = requireScopedMerchant(
      req,
      body?.merchantId || body?.merchantCode,
    );
    const ordersList = body?.orders || [];
    if (!Array.isArray(ordersList) || ordersList.length === 0) {
      throw new BadRequestException('Provide a non-empty orders array.');
    }
    if (ordersList.length > 500) {
      throw new BadRequestException('Bulk order import is limited to a maximum of 500 orders per request.');
    }
    return this.orderService.bulkCreateOrders(effectiveMerchant, ordersList as any);
  }

  /**
   * Lock 4x6 Thermal Memo Print & assign Packaging Material cost (Staff / Admin only)
   */
  @Post('batch-print-lock')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async batchPrintLock(
    @Request() req: any,
    @Body() body: BatchPrintLockDto,
  ) {
    return this.orderService.lockBatchMemoPrintAndPack(
      body.orderIds,
      body.packagingType,
      this.extractActorFromRequest(req, body),
    );
  }

  /**
   * Cancel order pre-dispatch (strictly scoped to requesting merchant unless Staff/Admin)
   */
  @Post(':id/cancel')
  async cancelOrder(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body?: CancelOrderDto,
  ) {
    const rawMerchant = resolveOptionalScopedMerchant(req);
    let effectiveMerchantId: string | undefined = undefined;
    if (rawMerchant) {
      const merchant = await this.orderService.resolveMerchant(rawMerchant);
      if (merchant) effectiveMerchantId = merchant.id;
    }
    return this.orderService.cancelOrder(
      id,
      body?.reason,
      effectiveMerchantId,
      this.extractActorFromRequest(req, body),
    );
  }

  /**
   * Warehouse wave pick list generation (Staff / Admin only)
   */
  @Post('wave-pick')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async generateWavePick(@Body() body?: WavePickDto) {
    return this.orderService.generateWavePickList(body?.orderIds);
  }
}
