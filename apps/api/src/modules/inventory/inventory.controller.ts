import {
  Controller,
  Post,
  Get,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Request,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { JwtOrApiKeyGuard } from '../auth/guards/jwt-or-api-key.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  isStaffRole,
  requireScopedMerchant,
  resolveOptionalScopedMerchant,
} from '../../common/utils/tenant-scope.util';
import { UserRole } from '@fulfillio/contracts';

@Controller('inventory')
@UseGuards(JwtOrApiKeyGuard, RolesGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  /**
   * Ensure a non-staff merchant owns the specified product before reading/mutating it
   */
  private async assertMerchantOwnsProduct(req: any, productId: string): Promise<string | undefined> {
    if (isStaffRole(req?.user?.role)) {
      return undefined;
    }
    const merchantId = requireScopedMerchant(req);
    await this.inventoryService.getProductById(productId, merchantId);
    return merchantId;
  }

  /**
   * Create a new Product with 2-Part SKU variants ([MerchantCode]-[BaseSKU]-[Variant])
   */
  @Post('products')
  async createProduct(
    @Request() req: any,
    @Body()
    body: {
      merchantId?: string;
      merchantCode?: string;
      title: string;
      description?: string;
      baseSku: string;
      category?: string;
      brand?: string;
      purchasePrice?: number;
      sellingPrice?: number;
      weight?: string;
      dimensions?: string;
      imageUrl?: string;
      images?: string[];
      status?: string;
      saveAsDraft?: boolean;
      variants: Array<{
        title: string;
        variantCode: string;
        price: number;
        wholesalePrice?: number;
        defaultBinCode?: string;
        initialStock?: number;
        imageUrl?: string;
        attributes?: Record<string, any>;
      }>;
    },
  ) {
    const effectiveMerchant = requireScopedMerchant(
      req,
      body.merchantId || body.merchantCode,
    );
    return this.inventoryService.createProductWithVariants(effectiveMerchant, body);
  }

  /**
   * Update an existing product by ID or baseSku (owner or staff only)
   */
  @Put('products/:id')
  async updateProduct(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    const ownerMerchant = await this.assertMerchantOwnsProduct(req, id);
    const effectiveMerchant =
      ownerMerchant ||
      requireScopedMerchant(req, body?.merchantId || body?.merchantCode);
    return this.inventoryService.updateProductWithVariants(id, effectiveMerchant, body);
  }

  @Patch('products/:id')
  async patchProduct(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    const ownerMerchant = await this.assertMerchantOwnsProduct(req, id);
    const effectiveMerchant =
      ownerMerchant ||
      requireScopedMerchant(req, body?.merchantId || body?.merchantCode);
    return this.inventoryService.updateProductWithVariants(id, effectiveMerchant, body);
  }

  /**
   * Dedicated endpoint to update product status (Merchants limited to DRAFT/PENDING_APPROVAL on own products; Staff/Admin can set any status)
   */
  @Patch('products/:id/status')
  async patchProductStatus(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { status: string },
  ) {
    await this.assertMerchantOwnsProduct(req, id);
    if (!isStaffRole(req.user?.role)) {
      const normalized = String(body?.status || '').trim().toUpperCase();
      if (!['DRAFT', 'PENDING_APPROVAL'].includes(normalized)) {
        throw new ForbiddenException('Merchants can only set product status to DRAFT or PENDING_APPROVAL.');
      }
    }
    return this.inventoryService.updateProductStatus(id, body.status);
  }

  @Put('products/:id/status')
  async putProductStatus(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { status: string },
  ) {
    await this.assertMerchantOwnsProduct(req, id);
    if (!isStaffRole(req.user?.role)) {
      const normalized = String(body?.status || '').trim().toUpperCase();
      if (!['DRAFT', 'PENDING_APPROVAL'].includes(normalized)) {
        throw new ForbiddenException('Merchants can only set product status to DRAFT or PENDING_APPROVAL.');
      }
    }
    return this.inventoryService.updateProductStatus(id, body.status);
  }

  /**
   * Step 1: Approve product specification / store request (Staff / Admin only)
   */
  @Post('products/:id/approve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async approveProduct(
    @Param('id') id: string,
    @Body()
    body: {
      binCode?: string;
      finalQty?: number;
      acceptStockNow?: boolean;
      variantStocks?: Record<string, number>;
      qcNotes?: string;
      declaredQty?: number;
    },
  ) {
    return this.inventoryService.approveProduct(id, body);
  }

  @Patch('products/:id/approve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async patchApproveProduct(
    @Param('id') id: string,
    @Body()
    body: {
      binCode?: string;
      finalQty?: number;
      acceptStockNow?: boolean;
      variantStocks?: Record<string, number>;
      qcNotes?: string;
      declaredQty?: number;
    },
  ) {
    return this.inventoryService.approveProduct(id, body);
  }

  /**
   * Shift / Transfer a product (and all its variants & stock) to a new warehouse bin (Staff / Admin only)
   */
  @Patch('products/:id/bin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async transferProductBin(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { binCode: string },
  ) {
    const actorId = req.user?.sub || req.user?.id || undefined;
    return this.inventoryService.transferProductBin(id, body.binCode, actorId);
  }

  @Post('products/:id/bin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async postTransferProductBin(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { binCode: string },
  ) {
    const actorId = req.user?.sub || req.user?.id || undefined;
    return this.inventoryService.transferProductBin(id, body.binCode, actorId);
  }

  /**
   * Step 2: Accept physical stock into warehouse bin (Staff / Admin only)
   */
  @Post('products/:id/accept-stock')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async acceptStock(
    @Param('id') id: string,
    @Body()
    body: {
      quantity: number;
      binCode?: string;
      challanOrTracking?: string;
      note?: string;
    },
  ) {
    return this.inventoryService.acceptStock(id, body);
  }

  @Patch('products/:id/accept-stock')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async patchAcceptStock(
    @Param('id') id: string,
    @Body()
    body: {
      quantity: number;
      binCode?: string;
      challanOrTracking?: string;
      note?: string;
    },
  ) {
    return this.inventoryService.acceptStock(id, body);
  }

  @Post('products/:id/intake')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async intakeStock(
    @Param('id') id: string,
    @Body()
    body: {
      quantity: number;
      binCode?: string;
      challanOrTracking?: string;
      note?: string;
    },
  ) {
    return this.inventoryService.acceptStock(id, body);
  }

  /**
   * Delete a product from PostgreSQL (owner or admin only; allowed if warehouse stock === 0)
   */
  @Delete('products/:id')
  async deleteProduct(@Request() req: any, @Param('id') id: string) {
    await this.assertMerchantOwnsProduct(req, id);
    return this.inventoryService.deleteProduct(id);
  }

  /**
   * List all products & stock levels for the authenticated merchant (or all if staff/admin)
   */
  @Get('products')
  async listProducts(
    @Request() req: any,
    @Query('merchantCode') merchantCode?: string,
    @Query('merchantId') merchantIdQuery?: string,
  ) {
    const effectiveMerchantId = resolveOptionalScopedMerchant(
      req,
      merchantIdQuery || merchantCode,
    );
    return this.inventoryService.listMerchantProducts(effectiveMerchantId);
  }

  /**
   * Get single product detail (strictly tenant-isolated)
   */
  @Get('products/:id')
  async getProductById(@Request() req: any, @Param('id') id: string) {
    const effectiveMerchantId = resolveOptionalScopedMerchant(req);
    return this.inventoryService.getProductById(id, effectiveMerchantId);
  }

  /**
   * Get auditable stock movement ledger (strictly tenant-isolated)
   */
  @Get('audit-logs')
  async listAuditLogs(@Request() req: any) {
    const effectiveMerchantId = resolveOptionalScopedMerchant(req);
    return this.inventoryService.listAuditLogs(effectiveMerchantId);
  }

  /**
   * Register a physical warehouse bin location (Staff / Admin only)
   */
  @Post('locations')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async createLocation(
    @Body()
    body: {
      zone: string;
      aisle: string;
      rack: string;
      shelf: string;
      binCode: string;
      isDamaged?: boolean;
    },
  ) {
    return this.inventoryService.createLocation(body);
  }

  /**
   * List warehouse bin locations (Staff / Admin only)
   */
  @Get('locations')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async listLocations() {
    return this.inventoryService.listLocations();
  }

  /**
   * Adjust stock with an auditable reason code & damaged quarantine support (Staff / Admin only)
   */
  @Post('adjust')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async adjustStock(
    @Request() req: any,
    @Body()
    body: {
      variantId: string;
      locationId: string;
      quantityDelta: number;
      isDamaged?: boolean;
      reason?: string;
    },
  ) {
    return this.inventoryService.adjustStock({
      ...body,
      merchantId: req.user?.merchantId,
      performedByUserId: req.user?.sub,
    });
  }

  /**
   * Add new variants and/or adjust variant & size quantities (owner or staff only)
   */
  @Post('products/:id/manage-stock')
  async manageProductStock(
    @Param('id') id: string,
    @Request() req: any,
    @Body()
    body: {
      merchantId?: string;
      merchantCode?: string;
      newVariants?: Array<{
        title?: string;
        color?: string;
        hex?: string;
        size?: string;
        attributeName?: string;
        attributeValue?: string;
        variantCode?: string;
        price?: number;
        wholesalePrice?: number;
        imageUrl?: string;
        stock: number;
      }>;
      adjustments?: Array<{
        variantId?: string;
        variantSku?: string;
        color?: string;
        size?: string;
        newQuantity: number;
        reason?: string;
      }>;
    },
  ) {
    await this.assertMerchantOwnsProduct(req, id);
    const effectiveMerchant = resolveOptionalScopedMerchant(
      req,
      body.merchantId || body.merchantCode,
    );
    return this.inventoryService.manageProductStock(id, effectiveMerchant, body);
  }

  // ============================================================================
  // WORKFLOW 1: SUBMIT DRAFT FOR APPROVAL
  // ============================================================================
  @Post('products/:id/submit-approval')
  async submitApproval(@Param('id') id: string, @Request() req: any) {
    await this.assertMerchantOwnsProduct(req, id);
    const userId = req.user?.sub || req.user?.id;
    return this.inventoryService.submitApprovalRequest(id, userId);
  }

  // ============================================================================
  // WORKFLOW 2: CANCEL APPROVAL / SUBMISSION (Returns to Draft)
  // ============================================================================
  @Post('products/:id/cancel-approval')
  async cancelApproval(@Param('id') id: string, @Request() req: any) {
    await this.assertMerchantOwnsProduct(req, id);
    const merchantId = resolveOptionalScopedMerchant(req);
    return this.inventoryService.cancelApprovalRequest(id, merchantId);
  }

  // ============================================================================
  // WORKFLOW 3: ADMIN APPROVE PRODUCT SUBMISSION
  // ============================================================================
  @Post('products/:id/approve-submission')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async approveSubmission(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { binCode?: string },
  ) {
    const adminId = req.user?.sub || req.user?.id || 'admin';
    return this.inventoryService.approveSubmission(id, adminId, body.binCode);
  }

  // ============================================================================
  // WORKFLOW 4: ADMIN REJECT PRODUCT SUBMISSION
  // ============================================================================
  @Post('products/:id/reject-submission')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async rejectSubmission(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { reason: string },
  ) {
    const adminId = req.user?.sub || req.user?.id || 'admin';
    return this.inventoryService.rejectSubmission(id, adminId, body.reason);
  }

  // ============================================================================
  // WORKFLOW 5: RECEIVE INITIAL PHYSICAL STOCK (Staff / Admin only)
  // ============================================================================
  @Post('products/:id/receive-stock')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async receiveInitialStock(
    @Param('id') id: string,
    @Request() req: any,
    @Body()
    body: {
      expectedQuantity: number;
      actualQuantity: number;
      acceptedQuantity: number;
      damagedQuantity: number;
      warehouseLocation?: string;
      binCode: string;
      receivingNotes?: string;
      receivedBy?: string;
    },
  ) {
    const receivedBy = body.receivedBy || req.user?.name || req.user?.sub || 'Warehouse Staff';
    return this.inventoryService.receiveInitialStock(id, { ...body, receivedBy });
  }

  // ============================================================================
  // WORKFLOW 6: PRODUCT EDIT PERMISSION & REVISION WORKFLOW
  // ============================================================================
  @Post('products/:id/request-edit')
  async requestEditAccess(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { reason?: string },
  ) {
    await this.assertMerchantOwnsProduct(req, id);
    const merchantId = resolveOptionalScopedMerchant(req);
    return this.inventoryService.requestEditAccess(id, merchantId, body.reason);
  }

  @Post('products/:id/review-edit-permission')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async reviewEditPermission(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { action: 'GRANT' | 'DENY'; reason?: string },
  ) {
    const adminId = req.user?.sub || req.user?.id || 'admin';
    return this.inventoryService.reviewEditAccess(id, adminId, body.action, body.reason);
  }

  @Post('products/:id/submit-revision')
  async submitRevision(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { proposedSnapshot: any; reason?: string },
  ) {
    await this.assertMerchantOwnsProduct(req, id);
    const merchantId = resolveOptionalScopedMerchant(req);
    return this.inventoryService.submitRevision(id, merchantId, body.proposedSnapshot, body.reason);
  }

  @Post('products/:id/cancel-revision')
  async cancelRevision(@Param('id') id: string, @Request() req: any) {
    await this.assertMerchantOwnsProduct(req, id);
    const merchantId = resolveOptionalScopedMerchant(req);
    return this.inventoryService.cancelRevision(id, merchantId);
  }

  @Post('products/:id/review-revision')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async reviewRevision(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { action: 'APPROVE' | 'REJECT'; reason?: string },
  ) {
    const adminId = req.user?.sub || req.user?.id || 'admin';
    return this.inventoryService.reviewRevision(id, adminId, body.action, body.reason);
  }

  // ============================================================================
  // WORKFLOW 7: RESTOCK REQUEST WORKFLOW
  // ============================================================================
  @Post('products/:id/request-restock')
  async requestRestock(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { requestedQuantity: number; estimatedDeliveryDate?: string; notes?: string },
  ) {
    const ownerMerchant = await this.assertMerchantOwnsProduct(req, id);
    const merchantId = ownerMerchant || requireScopedMerchant(req);
    return this.inventoryService.createRestockRequest(id, merchantId, body);
  }

  @Post('restock-requests/:id/review')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async reviewRestock(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { action: 'APPROVE' | 'REJECT'; approvedQuantity?: number; rejectionReason?: string },
  ) {
    const adminId = req.user?.sub || req.user?.id || 'admin';
    return this.inventoryService.reviewRestockRequest(
      id,
      adminId,
      body.action,
      body.approvedQuantity,
      body.rejectionReason,
    );
  }

  @Post('restock-requests/:id/receive')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async receiveRestock(
    @Param('id') id: string,
    @Request() req: any,
    @Body()
    body: {
      actualQuantity: number;
      acceptedQuantity: number;
      damagedQuantity: number;
      binCode: string;
      receivingNotes?: string;
      receivedBy?: string;
    },
  ) {
    const adminId = req.user?.sub || req.user?.id || 'admin';
    return this.inventoryService.receiveRestockStock(id, adminId, body);
  }

  // ============================================================================
  // WORKFLOW 8: RETURN TO MERCHANT WORKFLOW
  // ============================================================================
  @Post('products/:id/request-return')
  async requestReturn(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { requestedQuantity: number; returnReason: string; notes?: string },
  ) {
    const ownerMerchant = await this.assertMerchantOwnsProduct(req, id);
    const merchantId = ownerMerchant || requireScopedMerchant(req);
    return this.inventoryService.createReturnRequest(id, merchantId, body);
  }

  @Post('return-requests/:id/review')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async reviewReturn(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { action: 'APPROVE' | 'REJECT'; approvedQuantity?: number; rejectionReason?: string },
  ) {
    const adminId = req.user?.sub || req.user?.id || 'admin';
    return this.inventoryService.reviewReturnRequest(
      id,
      adminId,
      body.action,
      body.approvedQuantity,
      body.rejectionReason,
    );
  }

  @Post('return-requests/:id/dispatch')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async dispatchReturn(
    @Param('id') id: string,
    @Request() req: any,
    @Body()
    body: {
      dispatchedQuantity: number;
      courierName?: string;
      trackingNumber?: string;
      notes?: string;
    },
  ) {
    const adminId = req.user?.sub || req.user?.id || 'admin';
    return this.inventoryService.dispatchReturnStock(id, adminId, body);
  }

  // ============================================================================
  // WORKFLOW 9: PRODUCT SUSPENSION & REACTIVATION (Staff / Admin only)
  // ============================================================================
  @Post('products/:id/suspend')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async suspendProduct(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: { reason: string },
  ) {
    const adminId = req.user?.sub || req.user?.id || 'admin';
    return this.inventoryService.suspendProduct(id, adminId, body.reason);
  }

  @Post('products/:id/reactivate')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async reactivateProduct(@Param('id') id: string, @Request() req: any) {
    const adminId = req.user?.sub || req.user?.id || 'admin';
    return this.inventoryService.reactivateProduct(id, adminId);
  }

  // ============================================================================
  // QUERIES FOR REQUESTS, LOGS & NOTIFICATIONS
  // ============================================================================
  @Get('approval-requests')
  async listApprovalRequests(
    @Request() req: any,
    @Query('merchantId') merchantIdQuery?: string,
    @Query('status') status?: string,
  ) {
    const effectiveMerchantId = resolveOptionalScopedMerchant(req, merchantIdQuery);
    return this.inventoryService.listApprovalRequests(effectiveMerchantId, status);
  }

  @Get('edit-requests')
  async listEditRequests(
    @Request() req: any,
    @Query('merchantId') merchantIdQuery?: string,
    @Query('status') status?: string,
  ) {
    const effectiveMerchantId = resolveOptionalScopedMerchant(req, merchantIdQuery);
    return this.inventoryService.listEditRequests(effectiveMerchantId, status);
  }

  @Get('restock-requests')
  async listRestockRequests(
    @Request() req: any,
    @Query('merchantId') merchantIdQuery?: string,
    @Query('status') status?: string,
  ) {
    const effectiveMerchantId = resolveOptionalScopedMerchant(req, merchantIdQuery);
    return this.inventoryService.listRestockRequests(effectiveMerchantId, status);
  }

  @Get('return-requests')
  async listReturnRequests(
    @Request() req: any,
    @Query('merchantId') merchantIdQuery?: string,
    @Query('status') status?: string,
  ) {
    const effectiveMerchantId = resolveOptionalScopedMerchant(req, merchantIdQuery);
    return this.inventoryService.listReturnRequests(effectiveMerchantId, status);
  }

  @Get('transactions')
  async listTransactions(
    @Request() req: any,
    @Query('productId') productId?: string,
    @Query('merchantId') merchantIdQuery?: string,
  ) {
    const effectiveMerchantId = resolveOptionalScopedMerchant(req, merchantIdQuery);
    return this.inventoryService.listInventoryTransactions(productId, effectiveMerchantId);
  }

  @Get('activity-logs')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async listActivityLogs(
    @Query('entityType') entityType?: string,
    @Query('entityId') entityId?: string,
  ) {
    return this.inventoryService.listActivityLogs(entityType, entityId);
  }

  @Get('notifications')
  async listNotifications(
    @Request() req: any,
    @Query('role') role?: string,
    @Query('merchantId') merchantId?: string,
    @Query('isRead') isRead?: string,
  ) {
    const effectiveRole = isStaffRole(req.user?.role) ? role || req.user?.role : req.user?.role;
    const effectiveMerchant = resolveOptionalScopedMerchant(req, merchantId);
    const isReadBool = isRead !== undefined ? isRead === 'true' : undefined;
    return this.inventoryService.listNotifications(effectiveRole, effectiveMerchant, isReadBool);
  }

  @Patch('notifications/:id/read')
  async markNotificationRead(@Param('id') id: string) {
    return this.inventoryService.markNotificationRead(id);
  }

  @Post('notifications/mark-all-read')
  async markAllNotificationsRead(
    @Request() req: any,
    @Body() body: { role?: string; merchantId?: string },
  ) {
    const role = isStaffRole(req.user?.role) ? body?.role || req.user?.role : req.user?.role;
    const merchantId = resolveOptionalScopedMerchant(req, body?.merchantId);
    return this.inventoryService.markAllNotificationsRead(role, merchantId);
  }

  @Get('products/:id/order-eligibility')
  async checkOrderEligibility(
    @Request() req: any,
    @Param('id') id: string,
    @Query('quantity') qty?: string,
  ) {
    await this.assertMerchantOwnsProduct(req, id);
    const parsedQty = qty ? parseInt(qty, 10) : 1;
    return this.inventoryService.checkOrderEligibility(id, parsedQty);
  }

  // ============================================================================
  // STOCK & VARIANT MANAGE APPROVAL WORKFLOW
  // ============================================================================
  @Post('products/:id/stock-manage-requests')
  async submitStockManageRequest(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: any,
  ) {
    await this.assertMerchantOwnsProduct(req, id);
    const effectiveMerchant = requireScopedMerchant(
      req,
      body?.merchantId || body?.merchantCode,
    );
    return this.inventoryService.submitStockManageRequest(id, effectiveMerchant, body);
  }

  @Get('stock-manage-requests')
  async listStockManageRequests(
    @Request() req: any,
    @Query('merchantCode') merchantCode?: string,
    @Query('merchantId') merchantId?: string,
    @Query('status') status?: string,
  ) {
    const effectiveMerchant = resolveOptionalScopedMerchant(req, merchantId || merchantCode);
    return this.inventoryService.listStockManageRequests(effectiveMerchant, status);
  }

  @Patch('stock-manage-requests/:requestId/review')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async reviewStockManageRequest(
    @Param('requestId') requestId: string,
    @Request() req: any,
    @Body() body: { action: 'APPROVE' | 'REJECT'; rejectionReason?: string },
  ) {
    const adminId = req.user?.sub || req.user?.id || 'admin';
    return this.inventoryService.reviewStockManageRequest(
      requestId,
      adminId,
      body.action,
      body.rejectionReason,
    );
  }

  @Delete('stock-manage-requests/:requestId')
  async cancelStockManageRequest(
    @Param('requestId') requestId: string,
    @Request() req: any,
  ) {
    const effectiveMerchant = resolveOptionalScopedMerchant(req);
    return this.inventoryService.cancelStockManageRequest(requestId, effectiveMerchant);
  }
}
