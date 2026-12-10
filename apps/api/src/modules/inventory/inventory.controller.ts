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
  isCourierRole,
  isStaffRole,
  requireScopedMerchant,
  resolveOptionalScopedMerchant,
} from '../../common/utils/tenant-scope.util';
import { UserRole } from '@fulfillio/contracts';
import {
  AcceptStockDto,
  AdjustStockDto,
  ApproveProductDto,
  ApproveSubmissionDto,
  CreateLocationDto,
  CreateProductDto,
  DispatchReturnDto,
  ManageProductStockDto,
  MarkAllNotificationsReadDto,
  ReceiveInitialStockDto,
  ReceiveRestockDto,
  RejectSubmissionDto,
  RequestEditAccessDto,
  RequestRestockDto,
  RequestReturnDto,
  ReviewEditPermissionDto,
  ReviewRestockDto,
  ReviewReturnDto,
  ReviewRevisionDto,
  ReviewStockManageRequestDto,
  SubmitRevisionDto,
  SubmitStockManageRequestDto,
  SuspendProductDto,
  TransferProductBinDto,
  UpdateProductDto,
  UpdateProductImagesDto,
  UpdateProductStatusDto,
} from './dto/inventory.dto';

@Controller('inventory')
@UseGuards(JwtOrApiKeyGuard, RolesGuard)
@Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  /**
   * Ensure a non-staff merchant owns the specified product before reading/mutating it
   */
  private async assertMerchantOwnsProduct(req: any, productId: string): Promise<string | undefined> {
    if (isCourierRole(req?.user?.role)) {
      throw new ForbiddenException('Courier agents are not authorized to access inventory resources.');
    }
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
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async createProduct(
    @Request() req: any,
    @Body() body: CreateProductDto,
  ) {
    const effectiveMerchant = requireScopedMerchant(
      req,
      body.merchantId || body.merchantCode,
    );
    const sanitizedBody = { ...body };
    if (!isStaffRole(req?.user?.role)) {
      const requestedStatus = String(body.status || 'PENDING_APPROVAL').trim().toUpperCase();
      if (requestedStatus !== 'DRAFT' && requestedStatus !== 'PENDING_APPROVAL') {
        throw new ForbiddenException(
          'Merchants can only create products in DRAFT or PENDING_APPROVAL status.',
        );
      }
      sanitizedBody.status = requestedStatus;
    }
    return this.inventoryService.createProductWithVariants(effectiveMerchant, sanitizedBody);
  }

  /**
   * Update an existing product by ID or baseSku (owner or staff only)
   */
  @Put('products/:id')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async updateProduct(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: UpdateProductDto,
  ) {
    const ownerMerchant = await this.assertMerchantOwnsProduct(req, id);
    const effectiveMerchant =
      ownerMerchant ||
      requireScopedMerchant(req, body?.merchantId || body?.merchantCode);
    const sanitizedBody = { ...body };
    if (!isStaffRole(req?.user?.role) && body.status !== undefined) {
      const requestedStatus = String(body.status || '').trim().toUpperCase();
      if (requestedStatus && requestedStatus !== 'DRAFT' && requestedStatus !== 'PENDING_APPROVAL') {
        throw new ForbiddenException(
          'Merchants can only set product status to DRAFT or PENDING_APPROVAL.',
        );
      }
      sanitizedBody.status = requestedStatus || undefined;
    }
    return this.inventoryService.updateProductWithVariants(id, effectiveMerchant, sanitizedBody);
  }

  @Patch('products/:id')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async patchProduct(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: UpdateProductDto,
  ) {
    const ownerMerchant = await this.assertMerchantOwnsProduct(req, id);
    const effectiveMerchant =
      ownerMerchant ||
      requireScopedMerchant(req, body?.merchantId || body?.merchantCode);
    const sanitizedBody = { ...body };
    if (!isStaffRole(req?.user?.role) && body.status !== undefined) {
      const requestedStatus = String(body.status || '').trim().toUpperCase();
      if (requestedStatus && requestedStatus !== 'DRAFT' && requestedStatus !== 'PENDING_APPROVAL') {
        throw new ForbiddenException(
          'Merchants can only set product status to DRAFT or PENDING_APPROVAL.',
        );
      }
      sanitizedBody.status = requestedStatus || undefined;
    }
    return this.inventoryService.updateProductWithVariants(id, effectiveMerchant, sanitizedBody);
  }

  /**
   * Media-only image update/backfill (allowed even after product is approved/stocked)
   */
  @Patch('products/:id/images')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async updateProductImages(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: UpdateProductImagesDto,
  ) {
    const ownerMerchant = await this.assertMerchantOwnsProduct(req, id);
    return this.inventoryService.updateProductImages(id, ownerMerchant, body);
  }

  /**
   * Dedicated endpoint to update product status (Merchants limited to DRAFT/PENDING_APPROVAL on own products; Staff/Admin can set any status)
   */
  @Patch('products/:id/status')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async patchProductStatus(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: UpdateProductStatusDto,
  ) {
    const ownerMerchant = await this.assertMerchantOwnsProduct(req, id);
    if (!isStaffRole(req.user?.role)) {
      const normalized = String(body?.status || '').trim().toUpperCase();
      if (!['DRAFT', 'PENDING_APPROVAL'].includes(normalized)) {
        throw new ForbiddenException('Merchants can only set product status to DRAFT or PENDING_APPROVAL.');
      }
    }
    return this.inventoryService.updateProductStatus(id, body.status, ownerMerchant);
  }

  @Put('products/:id/status')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async putProductStatus(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: UpdateProductStatusDto,
  ) {
    const ownerMerchant = await this.assertMerchantOwnsProduct(req, id);
    if (!isStaffRole(req.user?.role)) {
      const normalized = String(body?.status || '').trim().toUpperCase();
      if (!['DRAFT', 'PENDING_APPROVAL'].includes(normalized)) {
        throw new ForbiddenException('Merchants can only set product status to DRAFT or PENDING_APPROVAL.');
      }
    }
    return this.inventoryService.updateProductStatus(id, body.status, ownerMerchant);
  }

  /**
   * Step 1: Approve product specification / store request (Staff / Admin only)
   */
  @Post('products/:id/approve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async approveProduct(
    @Param('id') id: string,
    @Body() body: ApproveProductDto,
  ) {
    return this.inventoryService.approveProduct(id, body);
  }

  @Patch('products/:id/approve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async patchApproveProduct(
    @Param('id') id: string,
    @Body() body: ApproveProductDto,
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
    @Body() body: TransferProductBinDto,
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
    @Body() body: TransferProductBinDto,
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
    @Body() body: AcceptStockDto,
  ) {
    return this.inventoryService.acceptStock(id, body);
  }

  @Patch('products/:id/accept-stock')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async patchAcceptStock(
    @Param('id') id: string,
    @Body() body: AcceptStockDto,
  ) {
    return this.inventoryService.acceptStock(id, body);
  }

  @Post('products/:id/intake')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async intakeStock(
    @Param('id') id: string,
    @Body() body: AcceptStockDto,
  ) {
    return this.inventoryService.acceptStock(id, body);
  }

  /**
   * Delete a product from PostgreSQL (owner or admin only; allowed if warehouse stock === 0)
   */
  @Delete('products/:id')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async deleteProduct(@Request() req: any, @Param('id') id: string) {
    await this.assertMerchantOwnsProduct(req, id);
    return this.inventoryService.deleteProduct(id);
  }

  /**
   * List all products & stock levels for the authenticated merchant (or all if staff/admin)
   */
  @Get('products')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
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
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async getProductById(@Request() req: any, @Param('id') id: string) {
    const effectiveMerchantId = resolveOptionalScopedMerchant(req);
    return this.inventoryService.getProductById(id, effectiveMerchantId);
  }

  /**
   * Get auditable stock movement ledger (strictly tenant-isolated)
   */
  @Get('audit-logs')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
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
  async createLocation(@Body() body: CreateLocationDto) {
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
    @Body() body: AdjustStockDto,
  ) {
    return this.inventoryService.adjustStock({
      ...body,
      merchantId: req.user?.merchantId,
      performedByUserId: req.user?.sub,
    });
  }

  /**
   * Direct physical stock & variant override (Staff / Admin only — merchants must use stock-manage-requests approval workflow)
   */
  @Post('products/:id/manage-stock')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async manageProductStock(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: ManageProductStockDto,
  ) {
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
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async submitApproval(@Param('id') id: string, @Request() req: any) {
    await this.assertMerchantOwnsProduct(req, id);
    const userId = req.user?.sub || req.user?.id;
    return this.inventoryService.submitApprovalRequest(id, userId);
  }

  // ============================================================================
  // WORKFLOW 2: CANCEL APPROVAL / SUBMISSION (Returns to Draft)
  // ============================================================================
  @Post('products/:id/cancel-approval')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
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
    @Body() body: ApproveSubmissionDto,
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
    @Body() body: RejectSubmissionDto,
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
    @Body() body: ReceiveInitialStockDto,
  ) {
    const receivedBy = body.receivedBy || req.user?.name || req.user?.sub || 'Warehouse Staff';
    return this.inventoryService.receiveInitialStock(id, { ...body, receivedBy });
  }

  // ============================================================================
  // WORKFLOW 6: PRODUCT EDIT PERMISSION & REVISION WORKFLOW
  // ============================================================================
  @Post('products/:id/request-edit')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async requestEditAccess(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: RequestEditAccessDto,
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
    @Body() body: ReviewEditPermissionDto,
  ) {
    const adminId = req.user?.sub || req.user?.id || 'admin';
    return this.inventoryService.reviewEditAccess(id, adminId, body.action, body.reason);
  }

  @Post('products/:id/submit-revision')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async submitRevision(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: SubmitRevisionDto,
  ) {
    await this.assertMerchantOwnsProduct(req, id);
    const merchantId = resolveOptionalScopedMerchant(req);
    return this.inventoryService.submitRevision(id, merchantId, body.proposedSnapshot, body.reason);
  }

  @Post('products/:id/cancel-revision')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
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
    @Body() body: ReviewRevisionDto,
  ) {
    const adminId = req.user?.sub || req.user?.id || 'admin';
    return this.inventoryService.reviewRevision(id, adminId, body.action, body.reason);
  }

  // ============================================================================
  // WORKFLOW 7: RESTOCK REQUEST WORKFLOW
  // ============================================================================
  @Post('products/:id/request-restock')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async requestRestock(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: RequestRestockDto,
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
    @Body() body: ReviewRestockDto,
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
    @Body() body: ReceiveRestockDto,
  ) {
    const adminId = req.user?.sub || req.user?.id || 'admin';
    return this.inventoryService.receiveRestockStock(id, adminId, body);
  }

  // ============================================================================
  // WORKFLOW 8: RETURN TO MERCHANT WORKFLOW
  // ============================================================================
  @Post('products/:id/request-return')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async requestReturn(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: RequestReturnDto,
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
    @Body() body: ReviewReturnDto,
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
    @Body() body: DispatchReturnDto,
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
    @Body() body: SuspendProductDto,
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
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async listApprovalRequests(
    @Request() req: any,
    @Query('merchantId') merchantIdQuery?: string,
    @Query('status') status?: string,
  ) {
    const effectiveMerchantId = resolveOptionalScopedMerchant(req, merchantIdQuery);
    return this.inventoryService.listApprovalRequests(effectiveMerchantId, status);
  }

  @Get('edit-requests')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async listEditRequests(
    @Request() req: any,
    @Query('merchantId') merchantIdQuery?: string,
    @Query('status') status?: string,
  ) {
    const effectiveMerchantId = resolveOptionalScopedMerchant(req, merchantIdQuery);
    return this.inventoryService.listEditRequests(effectiveMerchantId, status);
  }

  @Get('restock-requests')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async listRestockRequests(
    @Request() req: any,
    @Query('merchantId') merchantIdQuery?: string,
    @Query('status') status?: string,
  ) {
    const effectiveMerchantId = resolveOptionalScopedMerchant(req, merchantIdQuery);
    return this.inventoryService.listRestockRequests(effectiveMerchantId, status);
  }

  @Get('return-requests')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async listReturnRequests(
    @Request() req: any,
    @Query('merchantId') merchantIdQuery?: string,
    @Query('status') status?: string,
  ) {
    const effectiveMerchantId = resolveOptionalScopedMerchant(req, merchantIdQuery);
    return this.inventoryService.listReturnRequests(effectiveMerchantId, status);
  }

  @Get('transactions')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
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
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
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
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async markNotificationRead(@Request() req: any, @Param('id') id: string) {
    const scopedMerchant = resolveOptionalScopedMerchant(req);
    return this.inventoryService.markNotificationRead(id, scopedMerchant);
  }

  @Post('notifications/mark-all-read')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async markAllNotificationsRead(
    @Request() req: any,
    @Body() body: MarkAllNotificationsReadDto,
  ) {
    const role = isStaffRole(req.user?.role) ? body?.role || req.user?.role : req.user?.role;
    const merchantId = resolveOptionalScopedMerchant(req, body?.merchantId);
    return this.inventoryService.markAllNotificationsRead(role, merchantId);
  }

  @Get('products/:id/order-eligibility')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async checkOrderEligibility(
    @Request() req: any,
    @Param('id') id: string,
    @Query('quantity') qty?: string,
  ) {
    const ownerMerchant = await this.assertMerchantOwnsProduct(req, id);
    const parsedQty = qty ? parseInt(qty, 10) : 1;
    return this.inventoryService.checkOrderEligibility(id, parsedQty, ownerMerchant);
  }

  // ============================================================================
  // STOCK & VARIANT MANAGE APPROVAL WORKFLOW
  // ============================================================================
  @Post('products/:id/stock-manage-requests')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async submitStockManageRequest(
    @Param('id') id: string,
    @Request() req: any,
    @Body() body: SubmitStockManageRequestDto,
  ) {
    await this.assertMerchantOwnsProduct(req, id);
    const effectiveMerchant = requireScopedMerchant(
      req,
      body?.merchantId || body?.merchantCode,
    );
    return this.inventoryService.submitStockManageRequest(id, effectiveMerchant, body as any);
  }

  @Get('stock-manage-requests')
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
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
    @Body() body: ReviewStockManageRequestDto,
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
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async cancelStockManageRequest(
    @Param('requestId') requestId: string,
    @Request() req: any,
  ) {
    const effectiveMerchant = resolveOptionalScopedMerchant(req);
    return this.inventoryService.cancelStockManageRequest(requestId, effectiveMerchant);
  }
}
