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
  Optional,
} from '@nestjs/common';
import { OrderService } from './order.service';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { JwtOrApiKeyGuard } from '../auth/guards/jwt-or-api-key.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import {
  isStaffRole,
  requireScopedMerchant,
  resolveOptionalScopedMerchant,
} from '../../common/utils/tenant-scope.util';
import { OrderStatus, UserRole } from '@fulfillio/contracts';
import {
  AssignStaffDto,
  BatchPrintLockDto,
  BulkAssignStaffDto,
  BulkCreateOrdersDto,
  CancelOrderDto,
  CreateOrderDto,
  PickOrderItemDto,
  RevertOrderToPendingDto,
  UpdateOrderCourierDto,
  UpdateOrderNotesDto,
  UpdateOrderStatusDto,
  VerifyOrderItemDto,
  WavePickDto,
} from './dto/order.dto';

function EnforceBodyDto(dtoClass: any, paramIndex: number): MethodDecorator {
  return (target, propertyKey) => {
    const existing = Reflect.getMetadata('design:paramtypes', target, propertyKey) || [];
    const updated = [...existing];
    updated[paramIndex] = dtoClass;
    Reflect.defineMetadata('design:paramtypes', updated, target, propertyKey);
  };
}

@Controller('orders')
@UseGuards(JwtOrApiKeyGuard, RolesGuard)
export class OrderController {
  constructor(
    private readonly orderService: OrderService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  private async extractActorFromRequest(req: any, body?: any) {
    const jwtPayload = req?.user;
    if (!jwtPayload) return undefined;

    const jwtRole = jwtPayload.role as string | undefined;
    const rawHeaderStaffId = req?.headers?.['x-staff-id'];
    const headerStaffId = Array.isArray(rawHeaderStaffId) ? rawHeaderStaffId[0] : rawHeaderStaffId;
    const requestedOverrideId =
      typeof body?.actorStaffId === 'string' && body.actorStaffId.trim()
        ? body.actorStaffId.trim()
        : typeof headerStaffId === 'string' && headerStaffId.trim()
          ? headerStaffId.trim()
          : undefined;

    if (
      jwtRole === UserRole.SUPER_ADMIN &&
      requestedOverrideId &&
      requestedOverrideId !== jwtPayload.sub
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
        userId: jwtPayload.sub,
        staffId: targetUser.id,
        staffCode: targetUser.staffCode || undefined,
        name: targetUser.name || undefined,
        role: targetUser.role,
      };
    }

    const staffId = jwtPayload.sub ? String(jwtPayload.sub) : undefined;
    const staffCode = jwtPayload.staffCode ? String(jwtPayload.staffCode) : undefined;
    const name =
      jwtPayload.name ||
      (jwtRole === UserRole.SUPER_ADMIN ? 'Super Admin' : jwtPayload.email || undefined);

    if (!staffId && !staffCode && !name) return undefined;
    return {
      userId: jwtPayload.sub,
      staffId,
      staffCode,
      name: name ? String(name) : undefined,
      role: jwtRole ? String(jwtRole) : undefined,
    };
  }

  /**
   * List orders with pagination, search, status filtering, and strict multi-tenant isolation
   */
  @Get()
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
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
  @RateLimit({ limit: 30, windowMs: 60_000, scope: 'orders:fraud-check' })
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
  async checkFraudRatio(@Param('phone') phone: string) {
    return this.orderService.evaluateCustomerFraudRatio(phone);
  }

  /**
   * Bulk assign or unassign warehouse staff across multiple orders (Staff / Admin only)
   */
  @Post('bulk-assign')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async bulkAssignStaff(
    @Request() req: any,
    @Body() body: BulkAssignStaffDto,
  ) {
    return this.orderService.bulkAssignOrderStaff(body.orderIds || [], body.staffId ?? null, {
      notes: body.notes,
      actor: await this.extractActorFromRequest(req, body),
    });
  }

  /**
   * Get single order by ID with line items, fulfillments, and staff attribution (tenant-isolated)
   */
  @Get(':id')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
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
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async assignStaff(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: AssignStaffDto,
  ) {
    return this.orderService.assignOrderStaff(id, body.staffId ?? null, {
      notes: body.notes,
      actor: await this.extractActorFromRequest(req, body),
    });
  }

  /**
   * Get full staff handling activity log for an order (Staff / Admin only)
   */
  @Get(':id/staff-activity')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async getStaffActivity(@Param('id') id: string) {
    return this.orderService.getOrderStaffActivities(id);
  }

  /**
   * Update order status (Merchants restricted to CANCELLED or PENDING on own pre-dispatch orders; warehouse transitions require Staff/Admin)
   */
  updateStatus(
    req: any,
    id: string,
    status: OrderStatus,
    isMemoPrinted?: boolean,
    notes?: string,
    body?: UpdateOrderStatusDto,
  ): Promise<any>;
  updateStatus(req: any, id: string, body: UpdateOrderStatusDto): Promise<any>;
  @Patch(':id/status')
  @EnforceBodyDto(UpdateOrderStatusDto, 2)
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
  async updateStatus(
    @Request() req: any,
    @Param('id') id: string,
    @Body() bodyOrStatus: UpdateOrderStatusDto | OrderStatus,
    _isMemoPrinted?: boolean,
    _notes?: string,
    _body?: UpdateOrderStatusDto,
  ) {
    const isStringArg = typeof bodyOrStatus === 'string';
    const status = isStringArg
      ? (bodyOrStatus as OrderStatus)
      : bodyOrStatus?.status;
    const isMemoPrinted = isStringArg ? _isMemoPrinted : bodyOrStatus?.isMemoPrinted;
    const notes = isStringArg ? _notes : bodyOrStatus?.notes;
    const body = isStringArg ? _body : bodyOrStatus;

    const isStaff = isStaffRole(req.user?.role);

    if (!isStaff) {
      const merchantAllowedStatuses: OrderStatus[] = [
        OrderStatus.CANCELLED,
        OrderStatus.PENDING,
      ];
      if (!merchantAllowedStatuses.includes(status) || isMemoPrinted !== undefined) {
        throw new ForbiddenException(
          'Merchants cannot directly set warehouse or delivery statuses. Use POST /api/orders/:id/cancel to cancel or POST /api/orders/:id/pending to revert pre-handover orders to PENDING.',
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
      actor: await this.extractActorFromRequest(req, body),
    });
  }

  /**
   * Update order courier provider (Admin / Warehouse Staff only)
   */
  @Patch(':id/courier')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async updateCourier(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: UpdateOrderCourierDto,
  ) {
    return this.orderService.updateOrderCourier(
      id,
      body?.courierProvider,
      await this.extractActorFromRequest(req, body),
    );
  }

  /**
   * Update optional personalNote / courierNote on an order (Admin / Warehouse Staff only)
   */
  @Patch(':id/notes')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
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
      await this.extractActorFromRequest(req, body),
    );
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
    @Body() body: VerifyOrderItemDto,
  ) {
    return this.orderService.verifyOrderItem(orderId, itemId, body?.isVerified ?? true);
  }

  /**
   * Mark or unmark an individual order line item as picked (Staff / Admin only)
   */
  @Patch(':id/items/:itemId/pick')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async pickItem(
    @Request() req: any,
    @Param('id') orderId: string,
    @Param('itemId') itemId: string,
    @Body() body?: PickOrderItemDto,
  ) {
    return this.orderService.pickOrderItem(orderId, itemId, body?.isPicked ?? true, {
      actor: await this.extractActorFromRequest(req, body),
    });
  }

  /**
   * External store ingestion endpoint (WooCommerce / Shopify / Custom REST API / Merchant Portal)
   */
  @Post()
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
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
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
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
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async batchPrintLock(
    @Request() req: any,
    @Body() body: BatchPrintLockDto,
  ) {
    return this.orderService.lockBatchMemoPrintAndPack(
      body.orderIds,
      body.packagingType,
      await this.extractActorFromRequest(req, body),
    );
  }

  /**
   * Cancel order pre-dispatch (strictly scoped to requesting merchant unless Staff/Admin)
   */
  @Post(':id/cancel')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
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
      await this.extractActorFromRequest(req, body),
    );
  }

  /**
   * Revert any pre-handover order back to PENDING (releases reserved stock & clears active courier booking/pack locks)
   */
  @Post(':id/pending')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.WAREHOUSE_OPERATOR,
    UserRole.MERCHANT,
    UserRole.RESELLER,
  )
  async revertToPending(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body?: RevertOrderToPendingDto,
  ) {
    const rawMerchant = resolveOptionalScopedMerchant(req);
    let effectiveMerchantId: string | undefined = undefined;
    if (rawMerchant) {
      const merchant = await this.orderService.resolveMerchant(rawMerchant);
      if (merchant) effectiveMerchantId = merchant.id;
    }
    return this.orderService.revertOrderToPending(
      id,
      body?.reason,
      effectiveMerchantId,
      await this.extractActorFromRequest(req, body),
    );
  }

  /**
   * Warehouse wave pick list generation (Staff / Admin only)
   */
  @Post('wave-pick')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async generateWavePick(@Body() body?: WavePickDto) {
    return this.orderService.generateWavePickList(body?.orderIds);
  }
}
