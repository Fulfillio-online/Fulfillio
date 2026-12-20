import { ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InventoryRepository } from './inventory.repository';
import { assertSafeWebOrMediaUrl, sanitizePlainText } from '../../common/utils/url-safety.util';
import { NotificationsService, type WebhookEvent } from '../notifications/notifications.service';

@Injectable()
export class InventoryService {
  constructor(
    private readonly inventoryRepo: InventoryRepository,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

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

  private computeProductVariantSnapshot(product: any) {
    const variants = Array.isArray(product?.variants) ? product.variants : [];
    const mappedVariants = variants.map((v: any) => {
      const attrs = (v?.attributes as Record<string, any>) || {};
      const availableStock = Array.isArray(v?.inventoryItems)
        ? v.inventoryItems.reduce(
            (sum: number, it: any) => sum + Math.max(0, Number(it?.quantityAvailable ?? 0)),
            0,
          )
        : Math.max(0, Number(v?.stock ?? 0));
      return {
        id: v.id,
        sku: v.sku,
        title: v.title,
        color: attrs.color || undefined,
        size: attrs.size || undefined,
        stock: availableStock,
        quantityAvailable: availableStock,
      };
    });
    const totalStock = mappedVariants.reduce((sum: number, v: any) => sum + v.stock, 0);
    return { variants: mappedVariants, totalStock };
  }

  private async emitProductLifecycleWebhook(
    product: any,
    event: WebhookEvent,
    extra?: Record<string, unknown>,
  ) {
    if (!this.notifications || !product?.merchantId) return;
    try {
      const { variants, totalStock } = this.computeProductVariantSnapshot(product);
      await this.notifications.dispatch({
        merchantId: product.merchantId,
        event,
        data: {
          fulfillioProductId: product.id,
          productId: product.id,
          baseSku: product.baseSku,
          sku: product.baseSku,
          status: product.status,
          lifecycleStatus: product.lifecycleStatus,
          totalStock,
          variants,
          ...extra,
        },
      });
    } catch {
      // Never let webhook dispatch failures break inventory mutations
    }
  }

  private resolveProductWebhookEvent(product: any): WebhookEvent | null {
    const status = String(product?.status || '').trim().toUpperCase();
    const lifecycle = String(product?.lifecycleStatus || '').trim().toUpperCase();
    if (status === 'REJECTED' || lifecycle === 'REJECTED') return 'product.rejected';
    if (status === 'STOCK_STORED' || status === 'PUBLISHED' || lifecycle === 'ACTIVE') {
      return 'product.published';
    }
    if (status === 'APPROVED' || lifecycle === 'APPROVED') {
      return 'product.approved';
    }
    return null;
  }

  async updateProductImages(
    productId: string,
    merchantId: string | undefined,
    payload: {
      imageUrl?: string;
      images?: string[];
      variantImages?: Array<{
        sku?: string;
        variantCode?: string;
        color?: string;
        size?: string;
        imageUrl: string;
      }>;
    },
  ) {
    const sanitizedImageUrl = this.sanitizeOptionalMediaUrl(payload?.imageUrl, 'imageUrl');
    const sanitizedImages = (payload?.images || [])
      .map((u, idx) => this.sanitizeOptionalMediaUrl(u, `images[${idx}]`))
      .filter((u): u is string => Boolean(u));
    const sanitizedVariantImages = (payload?.variantImages || [])
      .map((vi, idx) => {
        const cleanUrl = this.sanitizeOptionalMediaUrl(
          vi?.imageUrl,
          `variantImages[${idx}].imageUrl`,
        );
        if (!cleanUrl) return null;
        return {
          ...(vi.sku ? { sku: sanitizePlainText(vi.sku) } : {}),
          ...(vi.variantCode ? { variantCode: sanitizePlainText(vi.variantCode) } : {}),
          ...(vi.color ? { color: sanitizePlainText(vi.color) } : {}),
          ...(vi.size ? { size: sanitizePlainText(vi.size) } : {}),
          imageUrl: cleanUrl,
        };
      })
      .filter((v): v is NonNullable<typeof v> => Boolean(v));

    return this.inventoryRepo.updateProductImages(productId, {
      merchantId,
      imageUrl: sanitizedImageUrl || sanitizedImages[0],
      images: sanitizedImages,
      variantImages: sanitizedVariantImages,
    });
  }

  /**
   * Update product status (e.g., 'DRAFT' or 'PUBLISHED')
   */
  async updateProductStatus(productId: string, status: string, merchantId?: string) {
    const updated = await this.inventoryRepo.updateProductStatus(productId, status, merchantId);
    const event = this.resolveProductWebhookEvent(updated);
    if (event) {
      await this.emitProductLifecycleWebhook(updated, event);
    }
    return updated;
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
    const updated = await this.inventoryRepo.approveProduct(productId, data);
    const { totalStock } = this.computeProductVariantSnapshot(updated);
    const statusUpper = String((updated as any)?.status || '').trim().toUpperCase();
    const lifecycleUpper = String((updated as any)?.lifecycleStatus || '').trim().toUpperCase();
    const isPublished =
      statusUpper === 'STOCK_STORED' ||
      statusUpper === 'PUBLISHED' ||
      lifecycleUpper === 'ACTIVE' ||
      totalStock > 0;
    await this.emitProductLifecycleWebhook(
      updated,
      isPublished ? 'product.published' : 'product.approved',
    );
    return updated;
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
    const updated = await this.inventoryRepo.acceptStock(productId, data);
    await this.emitProductLifecycleWebhook(updated, 'product.published');
    return updated;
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
    const res = await this.inventoryRepo.adjustStock(data);
    if (this.notifications && data?.variantId && typeof (this.inventoryRepo as any).findProductByVariantId === 'function') {
      try {
        const prod = await this.inventoryRepo.findProductByVariantId(data.variantId);
        if (prod) {
          const { variants } = this.computeProductVariantSnapshot(prod);
          await this.emitProductLifecycleWebhook(prod, 'inventory.updated', {
            items: variants.map((v: any) => ({ sku: v.sku, stock: v.stock })),
          });
        }
      } catch {
        // ignore webhook lookup failures
      }
    }
    return res;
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
    const updated = await this.inventoryRepo.manageProductStock(productId, merchantId, payload);
    if (updated) {
      const { variants } = this.computeProductVariantSnapshot(updated);
      await this.emitProductLifecycleWebhook(updated, 'inventory.updated', {
        items: variants.map((v: any) => ({ sku: v.sku, stock: v.stock })),
      });
    }
    return updated;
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
      externalRef?: string;
      reason?: string;
      items?: Array<{
        variantId?: string;
        variantSku?: string;
        color?: string;
        size?: string;
        addQuantity: number;
      }>;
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
    const result = await this.inventoryRepo.reviewStockManageRequest(
      requestId,
      adminId,
      action,
      rejectionReason,
    );

    const request = result?.request;
    const changes = (request?.requestedChanges as Record<string, any>) || {};
    const opType = String(changes.operationType || '').trim().toUpperCase();

    if (request && opType === 'RESTOCK') {
      const productId = request.productId;
      const refreshedProduct =
        productId && typeof (this.inventoryRepo as any).findProductById === 'function'
          ? await this.inventoryRepo.findProductById(productId).catch(() => null)
          : null;

      const productForWebhook =
        refreshedProduct ||
        (result as any)?.product ||
        (request.product
          ? {
              ...request.product,
              id: request.product.id || request.productId,
              merchantId: request.product.merchantId || request.merchantId,
            }
          : {
              id: request.productId,
              merchantId: request.merchantId,
              baseSku: '',
              variants: [],
            });

      if (action === 'APPROVE') {
        const { variants: liveVariants, totalStock } =
          this.computeProductVariantSnapshot(productForWebhook);
        const rawAdj = Array.isArray(changes.adjustments) ? changes.adjustments : [];
        const appliedAdjustments = rawAdj.map((adj: any) => {
          const addedQty =
            Number(adj?.addQuantity) > 0
              ? Math.round(Number(adj.addQuantity))
              : Math.max(
                  0,
                  Math.round(
                    (Number(adj?.newQuantity) || 0) - (Number(adj?.previousQuantity) || 0),
                  ),
                );
          const liveMatch = liveVariants.find(
            (lv: any) =>
              (adj?.variantId && lv.id === adj.variantId) ||
              (adj?.variantSku &&
                String(lv.sku || '').toUpperCase() ===
                  String(adj.variantSku || '').toUpperCase()),
          );
          return {
            variantId: liveMatch?.id || adj?.variantId || '',
            sku: liveMatch?.sku || adj?.variantSku || '',
            color: adj?.color || liveMatch?.color || '',
            size: adj?.size || liveMatch?.size || '',
            addedQty,
            newStock:
              liveMatch !== undefined
                ? liveMatch.stock
                : Math.max(0, Math.round(Number(adj?.newQuantity) || 0)),
          };
        });

        const acceptedTotalQty =
          appliedAdjustments.length > 0
            ? appliedAdjustments.reduce((sum: number, it: any) => sum + (it.addedQty || 0), 0)
            : Math.max(0, Math.round(Number(changes.requestedQty) || 0));

        await this.emitProductLifecycleWebhook(productForWebhook, 'restock.approved', {
          restockRequestId: request.id,
          externalRef: changes.externalRef || '',
          status: 'APPROVED',
          acceptedTotalQty,
          items: appliedAdjustments,
          variants: liveVariants,
          totalStock,
        });
      } else if (action === 'REJECT') {
        await this.emitProductLifecycleWebhook(productForWebhook, 'restock.rejected', {
          restockRequestId: request.id,
          externalRef: changes.externalRef || '',
          status: 'REJECTED',
          reason:
            rejectionReason?.trim() ||
            request.rejectionReason ||
            'Rejected by warehouse',
        });
      }
    }

    return result;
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
    const updated = await this.inventoryRepo.approveSubmission(productId, adminId, binCode);
    const refreshed =
      typeof (this.inventoryRepo as any).findProductById === 'function'
        ? await this.inventoryRepo.findProductById(productId).catch(() => updated)
        : updated;
    await this.emitProductLifecycleWebhook(refreshed || updated, 'product.approved');
    return updated;
  }

  async rejectSubmission(productId: string, adminId?: string, reason?: string) {
    const updated = await this.inventoryRepo.rejectSubmission(productId, adminId, reason);
    await this.emitProductLifecycleWebhook(updated, 'product.rejected', {
      reason: reason || 'Rejected by warehouse',
    });
    return updated;
  }

  async receiveInitialStock(productId: string, data: any) {
    const res = await this.inventoryRepo.receiveInitialStock(productId, data);
    if (Number(data?.acceptedQuantity || 0) > 0 && typeof (this.inventoryRepo as any).findProductById === 'function') {
      const refreshed = await this.inventoryRepo.findProductById(productId).catch(() => null);
      if (refreshed) {
        await this.emitProductLifecycleWebhook(refreshed, 'product.published');
      }
    }
    return res;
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
    const res = await this.inventoryRepo.receiveRestockStock(requestId, adminId, data);
    if (res?.product?.id && typeof (this.inventoryRepo as any).findProductById === 'function') {
      const refreshed = await this.inventoryRepo.findProductById(res.product.id).catch(() => null);
      if (refreshed) {
        const { variants } = this.computeProductVariantSnapshot(refreshed);
        await this.emitProductLifecycleWebhook(refreshed, 'inventory.updated', {
          items: variants.map((v: any) => ({ sku: v.sku, stock: v.stock })),
        });
      }
    }
    return res;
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
