import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InventoryRepository } from './inventory.repository';
import { assertSafeWebOrMediaUrl, sanitizePlainText } from '../../common/utils/url-safety.util';

@Injectable()
export class InventoryService {
  constructor(private readonly inventoryRepo: InventoryRepository) {}

  private sanitizeOptionalMediaUrl(raw: unknown, fieldName: string): string | undefined {
    const cleaned = sanitizePlainText(raw);
    if (!cleaned) return undefined;
    return assertSafeWebOrMediaUrl(cleaned, fieldName, {
      allowDataImage: true,
      allowDataPdf: false,
      allowRelativeUploads: true,
    });
  }

  /**
   * Create a new Product with 2-Part SKU Variants ([MerchantCode]-[BaseSKU]-[Variant])
   */
  async createProductWithVariants(
    merchantId: string,
    payload: {
      merchantId?: string;
      merchantCode?: string;
      title: string;
      description?: string;
      baseSku: string;
      imageUrl?: string;
      images?: string[];
      status?: string;
      variants: Array<{
        title: string;
        variantCode: string; // e.g., BLK-XL
        price: number;
        wholesalePrice?: number;
        defaultBinCode?: string;
        initialStock?: number;
        imageUrl?: string;
        attributes?: Record<string, any>;
      }>;
    },
  ) {
    const cleanMerchantId = (merchantId || '').trim();
    if (!cleanMerchantId) {
      throw new ForbiddenException('Merchant identity is required.');
    }
    const merchant = await this.inventoryRepo.findMerchantById(cleanMerchantId);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${cleanMerchantId}' not found.`);
    }

    const cleanBaseSku = payload.baseSku.trim().toUpperCase().replace(/\s+/g, '-');
    const merchantPrefix = merchant.merchantCode.toUpperCase();

    // Prevent PostgreSQL unique constraint error on (merchantId, baseSku)
    const existingProduct = await this.inventoryRepo.findProductByMerchantAndBaseSku(merchant.id, cleanBaseSku);
    const finalBaseSku = existingProduct ? `${cleanBaseSku}-${Date.now().toString().slice(-4)}` : cleanBaseSku;

    // Ensure default warehouse bin exists
    const defaultLocation = await this.inventoryRepo.upsertLocation({
      zone: 'A',
      aisle: '01',
      rack: '01',
      shelf: '01',
      binCode: 'A-01-01',
    });

    const cleanTitle = sanitizePlainText(payload.title) || payload.title;
    const cleanDescription =
      payload.description !== undefined
        ? sanitizePlainText(payload.description, { preserveNewlines: true })
        : undefined;
    const sanitizedProductImage = this.sanitizeOptionalMediaUrl(payload.imageUrl, 'imageUrl');

    const seenSkus = new Set<string>();
    const formattedVariants = payload.variants.map((v, idx) => {
      const rawVar = (v.variantCode || `V${idx + 1}`).trim().toUpperCase().replace(/[^a-zA-Z0-9_-]/g, '-');
      let cleanVar = rawVar.length > 0 ? rawVar : `V${idx + 1}`;
      let twoPartSku = `${merchantPrefix}-${finalBaseSku}-${cleanVar}`;
      if (seenSkus.has(twoPartSku)) {
        twoPartSku = `${merchantPrefix}-${finalBaseSku}-${cleanVar}-${idx + 1}`;
      }
      seenSkus.add(twoPartSku);

      const randEntropy = Math.floor(100 + Math.random() * 900);
      const ean13 = sanitizePlainText((v as any).barcode) || `894${Date.now().toString().slice(-7)}${idx % 10}${randEntropy}`;
      const variantRawImage = v.imageUrl || (v.attributes as any)?.imageUrl;
      const safeVariantImage =
        this.sanitizeOptionalMediaUrl(variantRawImage, `variants[${idx}].imageUrl`) ||
        sanitizedProductImage;

      return {
        sku: twoPartSku,
        barcode: ean13,
        title: sanitizePlainText(v.title) || v.title,
        price: v.price,
        wholesalePrice: v.wholesalePrice ?? v.price * 0.75,
        defaultBinCode: sanitizePlainText(v.defaultBinCode) || 'A-01-01',
        initialStock: Math.max(0, Number(v.initialStock) || 0),
        imageUrl: safeVariantImage,
        attributes: v.attributes || {},
      };
    });

    const validatedImages = (payload.images || [])
      .map((u, idx) => this.sanitizeOptionalMediaUrl(u, `images[${idx}]`))
      .filter((u): u is string => Boolean(u));

    const allImages = Array.from(
      new Set(
        [
          sanitizedProductImage,
          ...validatedImages,
          ...formattedVariants.map((fv) => fv.imageUrl),
        ].filter((u): u is string => Boolean(u && u.trim())),
      ),
    );

    return this.inventoryRepo.createProductWithVariants({
      merchantId: merchant.id,
      title: cleanTitle,
      description: cleanDescription,
      baseSku: finalBaseSku,
      imageUrl: sanitizedProductImage || allImages[0],
      images: allImages,
      status: payload.status ? sanitizePlainText(payload.status) : undefined,
      defaultLocationId: defaultLocation.id,
      variants: formattedVariants,
    });
  }

    /**
   * Update an existing product and its variants
   */
  async updateProductWithVariants(
    productId: string,
    merchantId: string,
    payload: {
      title?: string;
      description?: string;
      baseSku?: string;
      imageUrl?: string;
      images?: string[];
      status?: string;
      variants?: Array<{
        id?: string;
        sku?: string;
        barcode?: string;
        title: string;
        variantCode?: string;
        price: number;
        wholesalePrice?: number;
        defaultBinCode?: string;
        initialStock?: number;
        imageUrl?: string;
        attributes?: Record<string, any>;
      }>;
    },
  ) {
    const cleanMerchantId = (merchantId || '').trim();
    if (!cleanMerchantId) {
      throw new ForbiddenException('Merchant identity is required.');
    }
    const merchant = await this.inventoryRepo.findMerchantById(cleanMerchantId);
    if (!merchant) {
      throw new NotFoundException(`Merchant '${cleanMerchantId}' not found.`);
    }

    const defaultLocation = await this.inventoryRepo.upsertLocation({
      zone: 'A',
      aisle: '01',
      rack: '01',
      shelf: '01',
      binCode: 'A-01-01',
    });

    const merchantPrefix = merchant.merchantCode.toUpperCase();
    const cleanBaseSku = sanitizePlainText(payload.baseSku || 'SKU')
      .toUpperCase()
      .replace(/\s+/g, '-');
    const cleanTitle = payload.title !== undefined ? sanitizePlainText(payload.title) : undefined;
    const cleanDescription =
      payload.description !== undefined
        ? sanitizePlainText(payload.description, { preserveNewlines: true })
        : undefined;
    const sanitizedProductImage = this.sanitizeOptionalMediaUrl(payload.imageUrl, 'imageUrl');

    const formattedVariants = (payload.variants || []).map((v, idx) => {
      let finalSku = v.sku ? sanitizePlainText(v.sku) : undefined;
      if (!finalSku) {
        const cleanVar = sanitizePlainText(v.variantCode || `VAR-${idx}`)
          .toUpperCase()
          .replace(/\s+/g, '-');
        finalSku = `${merchantPrefix}-${cleanBaseSku}-${cleanVar}`;
      }
      const ean13 = sanitizePlainText(v.barcode) || `894${Date.now().toString().slice(-9)}${idx % 10}`;
      const variantRawImage = v.imageUrl || (v.attributes as any)?.imageUrl;
      const safeVariantImage =
        this.sanitizeOptionalMediaUrl(variantRawImage, `variants[${idx}].imageUrl`) ||
        sanitizedProductImage;

      return {
        id: v.id,
        sku: finalSku,
        barcode: ean13,
        title: sanitizePlainText(v.title) || v.title,
        price: v.price,
        wholesalePrice: v.wholesalePrice ?? v.price * 0.75,
        defaultBinCode: sanitizePlainText(v.defaultBinCode) || 'A-01-01',
        initialStock: Math.max(0, Number(v.initialStock) || 0),
        imageUrl: safeVariantImage,
        attributes: v.attributes || {},
      };
    });

    const validatedImages = (payload.images || [])
      .map((u, idx) => this.sanitizeOptionalMediaUrl(u, `images[${idx}]`))
      .filter((u): u is string => Boolean(u));

    const allImages = Array.from(
      new Set(
        [
          sanitizedProductImage,
          ...validatedImages,
          ...formattedVariants.map((fv) => fv.imageUrl),
        ].filter((u): u is string => Boolean(u && u.trim())),
      ),
    );

    return this.inventoryRepo.updateProductWithVariants(productId, {
      merchantId: merchant.id,
      title: cleanTitle,
      description: cleanDescription,
      baseSku: payload.baseSku ? cleanBaseSku : undefined,
      imageUrl: sanitizedProductImage || allImages[0],
      images: allImages,
      status: payload.status ? sanitizePlainText(payload.status) : undefined,
      defaultLocationId: defaultLocation.id,
      variants: formattedVariants.length > 0 ? formattedVariants : undefined,
    });
  }

  /**
   * Update product status (e.g., 'DRAFT' or 'PUBLISHED')
   */
  async updateProductStatus(productId: string, status: string, merchantId?: string) {
    return this.inventoryRepo.updateProductStatus(productId, status, merchantId);
  }

  /**
   * Approve a product submission (Step 1):
   * Sets status to PUBLISHED/APPROVED, assigns binCode, sets initial stock (0 for catalog only)
   */
  async approveProduct(
    productId: string,
    data: {
      binCode?: string;
      finalQty?: number;
      acceptStockNow?: boolean;
      variantStocks?: Record<string, number>;
      qcNotes?: string;
      declaredQty?: number;
    },
  ) {
    return this.inventoryRepo.approveProduct(productId, data);
  }

  /**
   * Shift / Transfer a product (all variants & stock) from its current bin(s) to a new target bin
   */
  async transferProductBin(
    productId: string,
    binCode: string,
    performedByUserId?: string,
  ) {
    return this.inventoryRepo.transferProductBin(productId, binCode, performedByUserId);
  }

  /**
   * Accept physical stock intake (Step 2 - Store Done):
   * Adds received quantity into warehouse bin and updates product stock
   */
  async acceptStock(
    productId: string,
    data: {
      quantity: number;
      binCode?: string;
      challanOrTracking?: string;
      note?: string;
    },
  ) {
    return this.inventoryRepo.acceptStock(productId, data);
  }

  /**
   * Delete a product from PostgreSQL (only allowed if warehouse stock === 0)
   */
  async deleteProduct(productId: string) {
    return this.inventoryRepo.deleteProduct(productId);
  }

/**
   * List all products & variants with real-time stock breakdown
   */
  async listMerchantProducts(merchantId?: string) {
    return this.inventoryRepo.findProducts(merchantId);
  }

  /**
   * Get single product by ID
   */
  async getProductById(id: string, merchantId?: string) {
    const product = await this.inventoryRepo.findProductById(id, merchantId);
    if (!product) {
      throw new NotFoundException(`Product with ID '${id}' not found`);
    }
    return product;
  }

  /**
   * List stock movement audit ledger for transparency
   */
  async listAuditLogs(merchantId?: string) {
    return this.inventoryRepo.findAuditLogs(merchantId);
  }

  /**
   * Create or update warehouse location bin
   */
  async createLocation(data: {
    zone: string;
    aisle: string;
    rack: string;
    shelf: string;
    binCode: string;
    isDamaged?: boolean;
  }) {
    return this.inventoryRepo.upsertLocation(data);
  }

  /**
   * List all locations
   */
  async listLocations() {
    return this.inventoryRepo.listLocations();
  }

  /**
   * Stock adjustment
   */
  async adjustStock(data: {
    variantId: string;
    locationId: string;
    quantityDelta: number;
    isDamaged?: boolean;
    reason?: string;
    merchantId?: string;
    performedByUserId?: string;
  }) {
    return this.inventoryRepo.adjustStock(data);
  }

  async manageProductStock(
    productId: string,
    merchantId: string | undefined,
    payload: {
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
    return this.inventoryRepo.manageProductStock(productId, merchantId, payload);
  }

  async submitStockManageRequest(
    productId: string,
    merchantId: string | undefined,
    payload: {
      operationType?: 'ADJUST' | 'RESTOCK' | 'RETURN';
      scope?: 'VARIANT' | 'ALL_VARIANTS';
      requestedQty?: number;
      variantId?: string;
      variantSku?: string;
      color?: string;
      size?: string;
      destination?: string;
      carrier?: string;
      trackingRef?: string;
      note?: string;
      reason?: string;
      newVariants?: Array<any>;
      adjustments?: Array<any>;
    },
  ) {
    return this.inventoryRepo.submitStockManageRequest(productId, merchantId, payload);
  }

  async listStockManageRequests(merchantId?: string, status?: string) {
    return this.inventoryRepo.listStockManageRequests(merchantId, status);
  }

  async reviewStockManageRequest(
    requestId: string,
    adminId: string,
    action: 'APPROVE' | 'REJECT',
    rejectionReason?: string,
  ) {
    return this.inventoryRepo.reviewStockManageRequest(requestId, adminId, action, rejectionReason);
  }

  async cancelStockManageRequest(requestId: string, merchantId?: string) {
    return this.inventoryRepo.cancelStockManageRequest(requestId, merchantId);
  }

  /**
   * Atomically reserve stock for an order's line items and record audit trail.
   * Accepts an optional Prisma transaction client so callers can combine reservation with order creation atomically.
   */
  async reserveStockForOrder(
    items: Array<{ variantId: string; quantity: number }>,
    merchantId?: string,
    orderReference?: string,
    txClient?: any,
  ): Promise<boolean> {
    return this.inventoryRepo.reserveStockAtomically(items, merchantId, orderReference, txClient);
  }

  /**
   * Release reserved stock back to available stock and log audit entry
   */
  async releaseReservedStock(
    items: Array<{ variantId: string; quantity: number }>,
    merchantId?: string,
    orderReference?: string,
  ) {
    return this.inventoryRepo.releaseReservedStock(items, merchantId, orderReference);
  }

  /**
   * Consume reserved stock when a packed/allocated order leaves the warehouse (DISPATCHED/DELIVERED)
   */
  async consumeReservedStockForOrder(
    items: Array<{ variantId: string; quantity: number }>,
    merchantId?: string,
    orderReference?: string,
  ): Promise<boolean> {
    return this.inventoryRepo.consumeReservedStockAtomically(items, merchantId, orderReference);
  }

  // ============================================================================
  // PRODUCT LIFECYCLE & REQUEST WORKFLOWS
  // ============================================================================

  async submitApprovalRequest(productId: string, requestedBy?: string) {
    return this.inventoryRepo.submitApprovalRequest(productId, requestedBy);
  }

  async cancelApprovalRequest(productId: string, merchantId?: string) {
    return this.inventoryRepo.cancelApprovalRequest(productId, merchantId);
  }

  async approveSubmission(productId: string, adminId?: string, binCode?: string) {
    return this.inventoryRepo.approveSubmission(productId, adminId, binCode);
  }

  async rejectSubmission(productId: string, adminId?: string, reason?: string) {
    return this.inventoryRepo.rejectSubmission(productId, adminId, reason);
  }

  async receiveInitialStock(productId: string, data: any) {
    return this.inventoryRepo.receiveInitialStock(productId, data);
  }

  async requestEditAccess(productId: string, merchantId?: string, reason?: string) {
    return this.inventoryRepo.requestEditAccess(productId, merchantId, reason);
  }

  async reviewEditAccess(productId: string, adminId?: string, action: 'GRANT' | 'DENY' = 'GRANT', reason?: string) {
    return this.inventoryRepo.reviewEditAccess(productId, adminId, action, reason);
  }

  async submitRevision(productId: string, merchantId?: string, proposedSnapshot?: any, reason?: string) {
    return this.inventoryRepo.submitRevision(productId, merchantId, proposedSnapshot, reason);
  }

  async cancelRevision(productId: string, merchantId?: string) {
    return this.inventoryRepo.cancelRevision(productId, merchantId);
  }

  async reviewRevision(productId: string, adminId?: string, action: 'APPROVE' | 'REJECT' = 'APPROVE', reason?: string) {
    return this.inventoryRepo.reviewRevision(productId, adminId, action, reason);
  }

  async createRestockRequest(productId: string, merchantId: string, data: any) {
    return this.inventoryRepo.createRestockRequest(productId, merchantId, data);
  }

  async reviewRestockRequest(requestId: string, adminId?: string, action: 'APPROVE' | 'REJECT' = 'APPROVE', approvedQty?: number, reason?: string) {
    return this.inventoryRepo.reviewRestockRequest(requestId, adminId, action, approvedQty, reason);
  }

  async receiveRestockStock(requestId: string, adminId: string, data: any) {
    return this.inventoryRepo.receiveRestockStock(requestId, adminId, data);
  }

  async createReturnRequest(productId: string, merchantId: string, data: any) {
    return this.inventoryRepo.createReturnRequest(productId, merchantId, data);
  }

  async reviewReturnRequest(requestId: string, adminId?: string, action: 'APPROVE' | 'REJECT' = 'APPROVE', approvedQty?: number, reason?: string) {
    return this.inventoryRepo.reviewReturnRequest(requestId, adminId, action, approvedQty, reason);
  }

  async dispatchReturnStock(requestId: string, adminId: string, data: any) {
    return this.inventoryRepo.dispatchReturnStock(requestId, adminId, data);
  }

  async suspendProduct(productId: string, adminId?: string, reason?: string) {
    return this.inventoryRepo.suspendProduct(productId, adminId, reason);
  }

  async reactivateProduct(productId: string, adminId?: string) {
    return this.inventoryRepo.reactivateProduct(productId, adminId);
  }

  async listApprovalRequests(merchantId?: string, status?: string) {
    return this.inventoryRepo.listApprovalRequests(merchantId, status);
  }

  async listEditRequests(merchantId?: string, status?: string) {
    return this.inventoryRepo.listEditRequests(merchantId, status);
  }

  async listRestockRequests(merchantId?: string, status?: string) {
    return this.inventoryRepo.listRestockRequests(merchantId, status);
  }

  async listReturnRequests(merchantId?: string, status?: string) {
    return this.inventoryRepo.listReturnRequests(merchantId, status);
  }

  async listInventoryTransactions(productId?: string, merchantId?: string) {
    return this.inventoryRepo.listInventoryTransactions(productId, merchantId);
  }

  async listActivityLogs(entityType?: string, entityId?: string) {
    return this.inventoryRepo.listActivityLogs(entityType, entityId);
  }

  async listNotifications(role?: string, merchantId?: string, isRead?: boolean) {
    return this.inventoryRepo.listNotifications(role, merchantId, isRead);
  }

  async markNotificationRead(id: string, merchantId?: string) {
    return this.inventoryRepo.markNotificationRead(id, merchantId);
  }

  async markAllNotificationsRead(role?: string, merchantId?: string) {
    return this.inventoryRepo.markAllNotificationsRead(role, merchantId);
  }

  async checkOrderEligibility(productId: string, quantity: number = 1, merchantId?: string) {
    return this.inventoryRepo.checkOrderEligibility(productId, quantity, merchantId);
  }
}
