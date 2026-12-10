import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StockMovementReason } from '@fulfillio/contracts';

@Injectable()
export class ProductRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findMerchantById(merchantId: string) {
    if (!merchantId) return null;
    const clean = merchantId.trim();
    try {
      return await this.prisma.merchant.findFirst({
        where: {
          OR: [
            { id: clean },
            { merchantCode: clean.toUpperCase() },
            { email: clean.toLowerCase() },
          ],
        },
      });
    } catch (err: any) {
      throw err;
    }
  }

  async ensureProductImagesColumn() {
    // Schema changes are managed strictly via versioned Prisma migrations, never runtime ALTER TABLE DDL.
    return;
  }

  async findProductByMerchantAndBaseSku(merchantId: string, baseSku: string) {
    try {
      return await this.prisma.product.findFirst({
        where: {
          merchantId,
          baseSku,
        },
        select: {
          id: true,
          merchantId: true,
          title: true,
          baseSku: true,
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2022') {
        await this.ensureProductImagesColumn();
        return await this.prisma.product.findFirst({
          where: {
            merchantId,
            baseSku,
          },
          select: {
            id: true,
            merchantId: true,
            title: true,
            baseSku: true,
          },
        });
      }
      throw err;
    }
  }

  async upsertMerchantStub(merchantCode: string) {
    const cleanCode = merchantCode.trim().toUpperCase();
    const safeEmail = `${cleanCode.toLowerCase().replace(/[^a-z0-9]/g, '')}@fulfillio.online`;
    try {
      return await this.prisma.merchant.upsert({
        where: { merchantCode: cleanCode },
        update: {},
        create: {
          merchantCode: cleanCode,
          businessName: `Merchant Store (${cleanCode})`,
          ownerName: 'Store Owner',
          email: safeEmail,
          phone: '01700-000000',
          location: 'Dhaka, Bangladesh',
          status: 'APPROVED',
        },
      });
    } catch (err: any) {
      throw err;
    }
  }

  async upsertLocation(data: {
    zone: string;
    aisle: string;
    rack: string;
    shelf: string;
    binCode: string;
    isDamaged?: boolean;
  }) {
    try {
      return await this.prisma.inventoryLocation.upsert({
        where: { binCode: data.binCode.toUpperCase() },
        update: { isDamaged: data.isDamaged ?? false },
        create: {
          zone: data.zone,
          aisle: data.aisle,
          rack: data.rack,
          shelf: data.shelf,
          binCode: data.binCode.toUpperCase(),
          isDamaged: data.isDamaged ?? false,
        },
      });
    } catch (err: any) {
      throw err;
    }
  }

  async listLocations() {
    return this.prisma.inventoryLocation.findMany({
      orderBy: { binCode: 'asc' },
    });
  }

  async createProductWithVariants(data: {
    merchantId: string;
    title: string;
    description?: string;
    baseSku: string;
    imageUrl?: string;
    images?: string[];
    status?: string;
    defaultLocationId: string;
    variants: Array<{
      sku: string;
      barcode: string;
      title: string;
      price: number;
      wholesalePrice?: number;
      defaultBinCode?: string;
      initialStock?: number;
      imageUrl?: string;
      attributes?: Record<string, any>;
    }>;
  }) {

    // Sanitize imageUrl to prevent PostgreSQL UTF-8 null byte error (0x00)
    const sanitizedImageUrl = data.imageUrl
      ? data.imageUrl.replace(/\0/g, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      : null;

    const rawStatus = (data.status || 'PENDING_APPROVAL').toUpperCase();
    const cleanStatus =
      rawStatus === 'DRAFT'
        ? 'DRAFT'
        : rawStatus === 'APPROVED'
          ? 'APPROVED'
          : rawStatus === 'STOCK_STORED' || rawStatus === 'PUBLISHED'
            ? 'STOCK_STORED'
            : 'PENDING_APPROVAL';
    const isStockStoredInitially = cleanStatus === 'STOCK_STORED';
    const initialLifecycleStatus = isStockStoredInitially
      ? 'ACTIVE'
      : cleanStatus === 'APPROVED'
        ? 'APPROVED'
        : cleanStatus === 'DRAFT'
          ? 'DRAFT'
          : 'PENDING_APPROVAL';
    try {
      return await (this.prisma.product as any).create({
        data: {
          merchantId: data.merchantId,
          title: data.title,
          description: data.description,
          baseSku: data.baseSku,
          imageUrl: sanitizedImageUrl,
          images: data.images || (sanitizedImageUrl ? [sanitizedImageUrl] : []),
          status: cleanStatus,
          lifecycleStatus: initialLifecycleStatus,
          variants: {
          create: data.variants.map((v) => ({
            sku: v.sku,
            barcode: v.barcode,
            title: v.title,
            price: v.price,
            wholesalePrice: v.wholesalePrice,
            defaultBinCode: cleanStatus === 'PENDING_APPROVAL' ? 'Pending Approval' : (v.defaultBinCode || 'A-01-01'),
            imageUrl: v.imageUrl,
            attributes: {
              ...(v.attributes || {}),
              declaredStock: Math.max(0, Number(v.initialStock) || 0),
            },
            inventoryItems: {
              create: {
                locationId: data.defaultLocationId,
                quantityAvailable: isStockStoredInitially ? Math.max(0, Number(v.initialStock) || 0) : 0,
                quantityReserved: 0,
                quantityDamaged: 0,
              },
            },
          })),
        },
      },
      include: {
        merchant: {
          select: { id: true, merchantCode: true, businessName: true },
        },
        variants: {
          include: { inventoryItems: true },
        },
      },
    });
    } catch (err: any) {
      if (err?.code === 'P2022') {
        await this.ensureProductImagesColumn();
        try {
          return await (this.prisma.product as any).create({
            data: {
              merchantId: data.merchantId,
              title: data.title,
              description: data.description,
              baseSku: data.baseSku,
              imageUrl: sanitizedImageUrl,
              images: data.images || (sanitizedImageUrl ? [sanitizedImageUrl] : []),
              status: cleanStatus,
              lifecycleStatus: initialLifecycleStatus,
              variants: {
                create: data.variants.map((v) => ({
                  sku: v.sku,
                  barcode: v.barcode,
                  title: v.title,
                  price: v.price,
                  wholesalePrice: v.wholesalePrice,
                  defaultBinCode: cleanStatus === 'PENDING_APPROVAL' ? 'Pending Approval' : (v.defaultBinCode || 'A-01-01'),
                  imageUrl: v.imageUrl,
                  attributes: {
                    ...(v.attributes || {}),
                    declaredStock: Math.max(0, Number(v.initialStock) || 0),
                  },
                  inventoryItems: {
                    create: {
                      locationId: data.defaultLocationId,
                      quantityAvailable: isStockStoredInitially ? Math.max(0, Number(v.initialStock) || 0) : 0,
                      quantityReserved: 0,
                      quantityDamaged: 0,
                    },
                  },
                })),
              },
            },
            include: {
              merchant: {
                select: { id: true, merchantCode: true, businessName: true },
              },
              variants: {
                include: { inventoryItems: true },
              },
            },
          });
        } catch (retryErr: any) {
          console.error('[PostgreSQL Save Error] Retry after schema patch failed:', retryErr?.message || retryErr);
        }
      }
      if (err?.code === 'P2002') {
        try {
          const saltedVariants = data.variants.map((v, i) => ({
            ...v,
            sku: `${v.sku}-${Math.floor(100 + Math.random() * 900)}`,
            barcode: `894${Date.now().toString().slice(-7)}${i}${Math.floor(10 + Math.random() * 90)}`,
          }));
          return await (this.prisma.product as any).create({
            data: {
              merchantId: data.merchantId,
              title: data.title,
              description: data.description,
              baseSku: `${data.baseSku}-${Date.now().toString().slice(-3)}`,
              imageUrl: sanitizedImageUrl,
              images: data.images || (sanitizedImageUrl ? [sanitizedImageUrl] : []),
              status: cleanStatus,
              lifecycleStatus: initialLifecycleStatus,
              variants: {
                create: saltedVariants.map((v) => ({
                  sku: v.sku,
                  barcode: v.barcode,
                  title: v.title,
                  price: v.price,
                  wholesalePrice: v.wholesalePrice,
                  defaultBinCode: cleanStatus === 'PENDING_APPROVAL' ? 'Pending Approval' : (v.defaultBinCode || 'A-01-01'),
                  imageUrl: v.imageUrl,
                  attributes: {
                    ...(v.attributes || {}),
                    declaredStock: Math.max(0, Number(v.initialStock) || 0),
                  },
                  inventoryItems: {
                    create: {
                      locationId: data.defaultLocationId,
                      quantityAvailable: isStockStoredInitially ? Math.max(0, Number(v.initialStock) || 0) : 0,
                      quantityReserved: 0,
                      quantityDamaged: 0,
                    },
                  },
                })),
              },
            },
            include: {
              merchant: {
                select: { id: true, merchantCode: true, businessName: true },
              },
              variants: {
                include: { inventoryItems: true },
              },
            },
          });
        } catch (retryErr: any) {
          console.error('[PostgreSQL Save Error] Retry after unique constraint resolve failed:', retryErr?.message || retryErr);
        }
      }
      console.error('[PostgreSQL Save Error] Failed to create product with variants:', err?.message || err);
      throw new BadRequestException(`PostgreSQL Save Error: ${err?.message || 'Database transaction failed'}`);
    }
  }

  async updateProductWithVariants(
    productId: string,
    data: {
      merchantId?: string;
      title?: string;
      description?: string;
      baseSku?: string;
      imageUrl?: string;
      images?: string[];
      status?: string;
      defaultLocationId: string;
      variants?: Array<{
        id?: string;
        sku?: string;
        barcode?: string;
        title: string;
        price: number;
        wholesalePrice?: number;
        defaultBinCode?: string;
        initialStock?: number;
        imageUrl?: string;
        attributes?: Record<string, any>;
      }>;
    },
  ) {
    const searchConditions: any[] = [
      { id: productId },
      { baseSku: productId },
    ];
    // Strictly scope product lookup by merchantId to prevent cross-tenant overwrites via baseSku
    const scopedWhere: any = data.merchantId
      ? { AND: [{ merchantId: data.merchantId }, { OR: searchConditions }] }
      : { OR: searchConditions };
    let existing;
    try {
      existing = await this.prisma.product.findFirst({
        where: scopedWhere,
        include: {
          variants: {
            include: {
              inventoryItems: true,
              orderItems: { select: { id: true } },
              inboundItems: { select: { id: true } },
            },
          },
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2022') {
        await this.ensureProductImagesColumn();
        existing = await this.prisma.product.findFirst({
          where: scopedWhere,
          include: {
            variants: {
              include: {
                inventoryItems: true,
                orderItems: { select: { id: true } },
                inboundItems: { select: { id: true } },
              },
            },
          },
        });
      } else {
        throw err;
      }
    }

    if (!existing) {
      throw new BadRequestException(`Product with ID '${productId}' not found.`);
    }

    // Security & Inventory Integrity Guard:
    // Merchants can strictly only edit products during Draft or First-Time Pending Approval (0 stock in warehouse).
    // Once accepted by admin (APPROVED / STOCK_STORED / assigned bin), direct editing and moving to Draft are locked.
    const existingStatus = ((existing as any).status || '').trim().toUpperCase();
    const isDraft = existingStatus === 'DRAFT';
    const isPending = existingStatus === 'PENDING_APPROVAL';
    const existingTotalStock = (existing.variants || []).reduce(
      (sum: number, v: any) =>
        sum + (v.inventoryItems || []).reduce((s: number, it: any) => s + (it.quantityAvailable || 0), 0),
      0,
    );
    const hasApprovedBin = (existing.variants || []).some(
      (v: any) =>
        v.defaultBinCode &&
        v.defaultBinCode !== 'Pending Approval' &&
        v.defaultBinCode !== 'Assigned on intake',
    );
    const isAccepted = existingStatus === 'APPROVED' || existingStatus === 'STOCK_STORED' || hasApprovedBin;

    if (isAccepted || (!isPending && !isDraft) || existingTotalStock > 0) {
      throw new BadRequestException(
        existingTotalStock > 0
          ? `Cannot edit product '${existing.title}': Product already has ${existingTotalStock} pcs stored in the warehouse. Direct editing is locked.`
          : isAccepted
          ? `Action Blocked: Cannot edit product '${existing.title}'. After warehouse admin accepts a product, it cannot be edited or moved to Draft.`
          : `Cannot edit product '${existing.title}': Merchants can strictly only edit products in Draft or First-Time Pending Approval status (current status: ${existingStatus}).`,
      );
    }

    // Update Product scalar fields
    const rawUpdateStatus = data.status !== undefined ? data.status.toUpperCase() : (existing as any).status;
    const updatedStatus =
      rawUpdateStatus === 'DRAFT'
        ? 'DRAFT'
        : rawUpdateStatus === 'PENDING_APPROVAL'
          ? 'PENDING_APPROVAL'
          : rawUpdateStatus === 'APPROVED'
            ? 'APPROVED'
            : rawUpdateStatus === 'STOCK_STORED' || rawUpdateStatus === 'PUBLISHED'
              ? 'STOCK_STORED'
              : (existing as any).status || 'PENDING_APPROVAL';

    if (updatedStatus === 'DRAFT' && isAccepted) {
      throw new BadRequestException(
        `Action Blocked: Cannot move product '${existing.title}' to Draft. After warehouse admin accepts a product, it cannot be drafted.`
      );
    }
    try {
      await (this.prisma.product as any).update({
        where: { id: existing.id },
        data: {
          title: data.title ?? existing.title,
          description: data.description !== undefined ? data.description : existing.description,
          baseSku: data.baseSku ?? existing.baseSku,
          imageUrl: data.imageUrl !== undefined ? data.imageUrl : existing.imageUrl,
          images: data.images !== undefined ? data.images : existing.images,
          status: updatedStatus,
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2022') {
        await this.ensureProductImagesColumn();
        await (this.prisma.product as any).update({
          where: { id: existing.id },
          data: {
            title: data.title ?? existing.title,
            description: data.description !== undefined ? data.description : existing.description,
            baseSku: data.baseSku ?? existing.baseSku,
            imageUrl: data.imageUrl !== undefined ? data.imageUrl : existing.imageUrl,
            images: data.images !== undefined ? data.images : existing.images,
            status: updatedStatus,
          },
        });
      } else {
        throw err;
      }
    }

    // If variants were provided, synchronize them
    if (data.variants && data.variants.length > 0) {
      const incomingSkus = new Set(data.variants.map((v) => v.sku).filter(Boolean));
      const incomingIds = new Set(data.variants.map((v) => v.id).filter(Boolean));

      for (const v of data.variants) {
        const matchingExisting = existing.variants.find(
          (ev) =>
            (v.id && ev.id === v.id) ||
            (v.sku && ev.sku === v.sku) ||
            (v.sku && (ev.sku.endsWith(v.sku) || v.sku.endsWith(ev.sku))) ||
            ((ev.attributes as any)?.color && (v.attributes as any)?.color &&
             (ev.attributes as any)?.color?.trim()?.toLowerCase() === (v.attributes as any)?.color?.trim()?.toLowerCase() &&
             (ev.attributes as any)?.size?.trim()?.toLowerCase() === (v.attributes as any)?.size?.trim()?.toLowerCase())
        );

        const nextAttributes = {
          ...(v.attributes || {}),
          ...(v.initialStock !== undefined
            ? { declaredStock: Math.max(0, Number(v.initialStock) || 0) }
            : {}),
        };
        const isPhysicalStored = updatedStatus === 'STOCK_STORED';

        if (matchingExisting) {
          await this.prisma.productVariant.update({
            where: { id: matchingExisting.id },
            data: {
              title: v.title,
              price: v.price,
              wholesalePrice: v.wholesalePrice,
              imageUrl: v.imageUrl,
              attributes: nextAttributes,
              defaultBinCode: v.defaultBinCode || matchingExisting.defaultBinCode,
            },
          });

          if (v.initialStock !== undefined) {
            const stockQty = isPhysicalStored ? Math.max(0, Number(v.initialStock) || 0) : 0;
            const defaultItem = matchingExisting.inventoryItems[0];
            if (defaultItem) {
              await this.prisma.inventoryItem.update({
                where: { id: defaultItem.id },
                data: { quantityAvailable: stockQty },
              });
            } else {
              await this.prisma.inventoryItem.create({
                data: {
                  variantId: matchingExisting.id,
                  locationId: data.defaultLocationId,
                  quantityAvailable: stockQty,
                  quantityReserved: 0,
                  quantityDamaged: 0,
                },
              });
            }
          }
        } else {
          // Create new variant
          await this.prisma.productVariant.create({
            data: {
              productId: existing.id,
              sku: v.sku || `SKU-${Date.now().toString().slice(-6)}`,
              barcode: v.barcode || `894${Date.now().toString().slice(-9)}`,
              title: v.title,
              price: v.price,
              wholesalePrice: v.wholesalePrice,
              defaultBinCode: v.defaultBinCode || 'A-01-01',
              imageUrl: v.imageUrl,
              attributes: nextAttributes,
              inventoryItems: {
                create: {
                  locationId: data.defaultLocationId,
                  quantityAvailable: isPhysicalStored ? Math.max(0, Number(v.initialStock) || 0) : 0,
                  quantityReserved: 0,
                  quantityDamaged: 0,
                },
              },
            },
          });
        }
      }

      // If any existing variant was deleted from variant list, remove only if not tied to orders
      for (const ev of existing.variants) {
        const isStillPresent = incomingIds.has(ev.id) || incomingSkus.has(ev.sku);
        if (!isStillPresent) {
          if (ev.orderItems.length === 0 && ev.inboundItems.length === 0) {
            await this.prisma.productVariant.delete({
              where: { id: ev.id },
            });
          }
        }
      }
    }

    return this.findProductById(existing.id);
  }

  /**
   * Safe media-only image backfill/update endpoint.
   * Allowed regardless of product approval/stock status (does not touch SKU, price, or stock).
   */
  async updateProductImages(
    productId: string,
    data: {
      merchantId?: string;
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
    const cleanId = String(productId || '').trim();
    const searchConditions: any[] = [{ id: cleanId }, { baseSku: cleanId }];
    const scopedWhere: any = data.merchantId
      ? { AND: [{ merchantId: data.merchantId }, { OR: searchConditions }] }
      : { OR: searchConditions };

    const existing = await this.prisma.product.findFirst({
      where: scopedWhere,
      include: { variants: true },
    });
    if (!existing) {
      throw new NotFoundException(`Product with ID '${productId}' not found.`);
    }

    const existingImages = Array.isArray((existing as any).images)
      ? ((existing as any).images as string[]).filter((u) => typeof u === 'string' && u.trim())
      : [];
    const primaryImage = (data.imageUrl || '').trim() || existing.imageUrl || (data.images || []).find(Boolean) || existingImages[0] || null;
    const mergedImages = Array.from(
      new Set(
        [
          primaryImage,
          ...(Array.isArray(data.images) ? data.images : []),
          ...(Array.isArray(data.variantImages) ? data.variantImages.map((v) => v.imageUrl) : []),
          ...existingImages,
        ]
          .map((u) => (typeof u === 'string' ? u.trim() : ''))
          .filter(Boolean),
      ),
    );

    await (this.prisma.product as any).update({
      where: { id: existing.id },
      data: {
        ...(primaryImage ? { imageUrl: primaryImage } : {}),
        ...(mergedImages.length > 0 ? { images: mergedImages } : {}),
      },
    });

    const variantInputs = Array.isArray(data.variantImages) ? data.variantImages : [];
    for (const v of existing.variants || []) {
      const vSkuUpper = String(v.sku || '').trim().toUpperCase();
      const vAttrs = (v.attributes as Record<string, any>) || {};
      const vColor = String(vAttrs.color || v.title?.split('/')[0] || '').trim().toLowerCase();
      const vSize = String(vAttrs.size || v.title?.split('/')[1] || '').trim().toLowerCase();

      const matched = variantInputs.find((vi) => {
        const viSku = String(vi.sku || '').trim().toUpperCase();
        const viCode = String(vi.variantCode || '').trim().toUpperCase();
        if (viSku && (vSkuUpper === viSku || vSkuUpper.endsWith(`-${viSku}`))) return true;
        if (viCode && (vSkuUpper.endsWith(`-${viCode}`) || vSkuUpper === viCode)) return true;
        const viColor = String(vi.color || '').trim().toLowerCase();
        const viSize = String(vi.size || '').trim().toLowerCase();
        if (viColor && vColor === viColor && (!viSize || !vSize || vSize === viSize)) return true;
        return false;
      });

      const nextVariantImage = (matched?.imageUrl || '').trim() || (!v.imageUrl && primaryImage ? primaryImage : '');
      if (nextVariantImage && nextVariantImage !== v.imageUrl) {
        await this.prisma.productVariant.update({
          where: { id: v.id },
          data: { imageUrl: nextVariantImage },
        });
      }
    }

    return this.findProductById(existing.id);
  }

  async findProductByVariantId(variantId: string) {
    const cleanId = String(variantId || '').trim();
    if (!cleanId) return null;
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: cleanId },
      select: { productId: true },
    });
    if (!variant?.productId) return null;
    return this.findProductById(variant.productId);
  }

  async updateProductStatus(productId: string, status: string, merchantId?: string) {
    const rawStatus = (status || '').trim().toUpperCase();
    const initialCleanStatus =
      rawStatus === 'DRAFT'
        ? 'DRAFT'
        : rawStatus === 'PENDING_APPROVAL'
          ? 'PENDING_APPROVAL'
          : rawStatus === 'APPROVED'
            ? 'APPROVED'
            : rawStatus === 'STOCK_STORED'
              ? 'STOCK_STORED'
              : 'PUBLISHED';
    await this.ensureProductImagesColumn();

    const searchConditions: any[] = [
      { id: productId },
      { baseSku: productId },
    ];

    let existing = await this.prisma.product.findFirst({
      where: {
        ...(merchantId ? { merchantId } : {}),
        OR: searchConditions,
      },
      include: {
        variants: {
          include: { inventoryItems: true },
        },
      },
    });

    if (!existing) {
      const variant = await this.prisma.productVariant.findFirst({
        where: {
          ...(merchantId ? { product: { merchantId } } : {}),
          OR: [{ id: productId }, { sku: productId }],
        },
        include: {
          product: {
            include: {
              variants: {
                include: { inventoryItems: true },
              },
            },
          },
        },
      });
      if (variant?.product) {
        existing = variant.product;
      }
    }

    if (!existing) {
      throw new BadRequestException(`Product with ID '${productId}' not found.`);
    }

    const existingStatus = ((existing as any).status || '').trim().toUpperCase();
    const hasApprovedBin = (existing.variants || []).some(
      (v: any) =>
        v.defaultBinCode &&
        v.defaultBinCode !== 'Pending Approval' &&
        v.defaultBinCode !== 'Assigned on intake',
    );
    const isAccepted = existingStatus === 'APPROVED' || existingStatus === 'STOCK_STORED' || hasApprovedBin;

    // Rule: After warehouse admin accepts a product, it cannot be drafted
    if (initialCleanStatus === 'DRAFT' && isAccepted) {
      throw new BadRequestException(
        `Action Blocked: Cannot move product '${existing.title}' to Draft. After warehouse admin accepts a product, it cannot be drafted or directly edited.`
      );
    }

    let finalStatus = initialCleanStatus;
    if (initialCleanStatus === 'PUBLISHED') {
      if (existingStatus === 'DRAFT') {
        finalStatus = 'PENDING_APPROVAL';
      } else {
        const totalStock = (existing.variants || []).reduce(
          (sum: number, v: any) =>
            sum + (v.inventoryItems || []).reduce((s: number, it: any) => s + (it.quantityAvailable || 0), 0),
          0,
        );
        finalStatus = totalStock > 0 ? 'STOCK_STORED' : hasApprovedBin ? 'APPROVED' : 'PENDING_APPROVAL';
      }
    }

    await (this.prisma.product as any).update({
      where: { id: existing.id },
      data: { status: finalStatus },
    });

    return this.findProductById(existing.id);
  }

  /**
   * Step 1: Admin Approves Merchant Product Catalog Spec / Store Request
   * Sets status to APPROVED (when catalog only / awaiting physical stock arrival)
   * or STOCK_STORED (when stock is accepted immediately).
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
    const binCode = (data.binCode || 'A-01-02').trim().toUpperCase();
    const isStockAccepted = data.acceptStockNow ?? (typeof data.finalQty === 'number' && data.finalQty > 0);
    const finalStock = isStockAccepted ? Math.max(0, Number(data.finalQty) || 0) : 0;
    const nextStatus = isStockAccepted && finalStock > 0 ? 'STOCK_STORED' : 'APPROVED';


    await this.ensureProductImagesColumn();

    const searchConditions: any[] = [
      { id: productId },
      { baseSku: productId },
    ];

    let existing = await this.prisma.product.findFirst({
      where: { OR: searchConditions },
      include: {
        variants: {
          include: {
            inventoryItems: true,
          },
        },
      },
    });

    if (!existing) {
      const variant = await this.prisma.productVariant.findFirst({
        where: { OR: [{ id: productId }, { sku: productId }] },
        include: {
          product: {
            include: {
              variants: {
                include: { inventoryItems: true },
              },
            },
          },
        },
      });
      if (variant?.product) {
        existing = variant.product;
      }
    }

    if (!existing) {
      throw new BadRequestException(`Product with ID '${productId}' not found.`);
    }

    // Ensure bin location exists in InventoryLocation
    const binParts = binCode.split('-');
    const defaultLocation = await this.upsertLocation({
      zone: binParts[0] || 'A',
      aisle: binParts[1] || '01',
      rack: binParts[2] || '01',
      shelf: binParts[3] || '01',
      binCode,
    });

    const effectiveNextStatus = isStockAccepted && finalStock > 0 ? 'STOCK_STORED' : 'APPROVED';
    const trimmedQcNotes = typeof data.qcNotes === 'string' ? data.qcNotes.trim() : undefined;
    const computedDeclaredStock =
      typeof data.declaredQty === 'number' && Number.isFinite(data.declaredQty)
        ? Math.max(0, Math.round(data.declaredQty))
        : existing.variants.reduce((sum, v: any) => {
            const decl = Number(v?.attributes?.declaredStock ?? v?.attributes?.stock ?? 0);
            const phys = Array.isArray(v?.inventoryItems)
              ? v.inventoryItems.reduce(
                  (s: number, ii: any) => s + (Number(ii?.quantityAvailable) || 0),
                  0,
                )
              : 0;
            return sum + (decl > 0 ? decl : phys);
          }, 0);

    // 1. Update Product status & lifecycleStatus to APPROVED / STOCK_STORED (ACTIVE) & persist QC notes
    await (this.prisma.product as any).update({
      where: { id: existing.id },
      data: {
        status: effectiveNextStatus,
        lifecycleStatus: isStockAccepted ? 'ACTIVE' : 'APPROVED',
        approvedAt: new Date(),
        ...(trimmedQcNotes !== undefined ? { qcInspectionNotes: trimmedQcNotes || null } : {}),
        declaredStock: computedDeclaredStock > 0 ? computedDeclaredStock : finalStock,
        acceptedStock: finalStock,
      },
    });

    // Compute per-variant allocation when scalar finalStock is given without explicit variantStocks
    // so multi-variant products do NOT multiply finalStock by N variants.
    const allocatedPerVariant = new Map<string, number>();
    if (!data.variantStocks && existing.variants.length > 0) {
      if (existing.variants.length === 1) {
        allocatedPerVariant.set(existing.variants[0].id, Math.max(0, finalStock));
      } else {
        const declaredWeights = existing.variants.map((v: any) =>
          Math.max(0, Number(v?.attributes?.declaredStock ?? v?.attributes?.stock ?? 0)),
        );
        const totalDeclaredWeight = declaredWeights.reduce((a, b) => a + b, 0);
        if (totalDeclaredWeight > 0) {
          let assigned = 0;
          existing.variants.forEach((v: any, idx: number) => {
            if (idx === existing.variants.length - 1) {
              allocatedPerVariant.set(v.id, Math.max(0, finalStock - assigned));
            } else {
              const share = Math.floor((finalStock * declaredWeights[idx]) / totalDeclaredWeight);
              allocatedPerVariant.set(v.id, share);
              assigned += share;
            }
          });
        } else {
          existing.variants.forEach((v: any, idx: number) => {
            allocatedPerVariant.set(v.id, idx === 0 ? Math.max(0, finalStock) : 0);
          });
        }
      }
    }

    // 2. Update all variants with binCode & stock
    for (const v of existing.variants) {
      await this.prisma.productVariant.update({
        where: { id: v.id },
        data: { defaultBinCode: binCode },
      });

      let vStock = allocatedPerVariant.get(v.id) ?? 0;
      if (data.variantStocks) {
        if (data.variantStocks[v.id] !== undefined) {
          vStock = Number(data.variantStocks[v.id]) || 0;
        } else if (data.variantStocks[v.sku] !== undefined) {
          vStock = Number(data.variantStocks[v.sku]) || 0;
        }
      }
      const effectiveVariantQty = isStockAccepted ? Math.max(0, vStock) : 0;

      const existingAtTarget = v.inventoryItems.find((ii) => ii.locationId === defaultLocation.id);
      const otherItems = v.inventoryItems.filter((ii) => ii.locationId !== defaultLocation.id);

      if (existingAtTarget) {
        const extraReserved = otherItems.reduce((sum, ii) => sum + (Number(ii.quantityReserved) || 0), 0);
        const extraDamaged = otherItems.reduce((sum, ii) => sum + (Number(ii.quantityDamaged) || 0), 0);
        if (otherItems.length > 0) {
          await this.prisma.inventoryItem.deleteMany({
            where: { id: { in: otherItems.map((ii) => ii.id) } },
          });
        }
        await this.prisma.inventoryItem.update({
          where: { id: existingAtTarget.id },
          data: {
            quantityAvailable: effectiveVariantQty,
            ...(extraReserved > 0 ? { quantityReserved: { increment: extraReserved } } : {}),
            ...(extraDamaged > 0 ? { quantityDamaged: { increment: extraDamaged } } : {}),
          },
        });
      } else if (v.inventoryItems.length > 0) {
        const [primaryItem, ...extraItems] = v.inventoryItems;
        const extraReserved = extraItems.reduce((sum, ii) => sum + (Number(ii.quantityReserved) || 0), 0);
        const extraDamaged = extraItems.reduce((sum, ii) => sum + (Number(ii.quantityDamaged) || 0), 0);
        if (extraItems.length > 0) {
          await this.prisma.inventoryItem.deleteMany({
            where: { id: { in: extraItems.map((ii) => ii.id) } },
          });
        }
        await this.prisma.inventoryItem.update({
          where: { id: primaryItem.id },
          data: {
            quantityAvailable: effectiveVariantQty,
            locationId: defaultLocation.id,
            ...(extraReserved > 0 ? { quantityReserved: { increment: extraReserved } } : {}),
            ...(extraDamaged > 0 ? { quantityDamaged: { increment: extraDamaged } } : {}),
          },
        });
      } else {
        await this.prisma.inventoryItem.create({
          data: {
            variantId: v.id,
            locationId: defaultLocation.id,
            quantityAvailable: effectiveVariantQty,
            quantityReserved: 0,
            quantityDamaged: 0,
          },
        });
      }

      if (isStockAccepted && effectiveVariantQty > 0) {
        try {
          await this.prisma.inventoryAuditLog.create({
            data: {
              merchantId: existing.merchantId,
              variantId: v.id,
              quantityDelta: effectiveVariantQty,
              reason: StockMovementReason.INBOUND_ASN,
              notes: trimmedQcNotes
                ? `Catalog approved & initial stock accepted into Bin ${binCode} (${effectiveVariantQty} pcs) — QC Note: ${trimmedQcNotes}`
                : `Catalog approved & initial stock accepted into Bin ${binCode} (${effectiveVariantQty} pcs)`,
            },
          });
        } catch {}
      }
    }

    return this.findProductById(existing.id);
  }

  /**
   * Shift / Transfer a product (all its variants & inventory items) from its current bin(s) to a new target bin.
   * Consolidates all non-damaged InventoryItem rows for each variant into the target location without
   * mutating stock quantities or hitting (variantId, locationId) unique constraint conflicts.
   */

  async transferProductBin(
    productId: string,
    rawBinCode: string,
    performedByUserId?: string,
  ) {
    const binCode = String(rawBinCode || '').trim().toUpperCase();
    if (!binCode || binCode === 'PENDING APPROVAL' || binCode === 'ASSIGNED ON INTAKE' || binCode === 'UNASSIGNED') {
      throw new BadRequestException('A valid target bin code is required.');
    }

    await this.ensureProductImagesColumn();

    const searchConditions: any[] = [
      { id: productId },
      { baseSku: productId },
    ];

    let existing = await this.prisma.product.findFirst({
      where: { OR: searchConditions },
      include: {
        variants: {
          include: {
            inventoryItems: {
              include: { location: true },
            },
          },
        },
      },
    });

    if (!existing) {
      const variant = await this.prisma.productVariant.findFirst({
        where: { OR: [{ id: productId }, { sku: productId }] },
        include: {
          product: {
            include: {
              variants: {
                include: {
                  inventoryItems: {
                    include: { location: true },
                  },
                },
              },
            },
          },
        },
      });
      if (variant?.product) {
        existing = variant.product;
      }
    }

    if (!existing) {
      throw new BadRequestException(`Product with ID '${productId}' not found.`);
    }

    const binParts = binCode.split('-');
    const targetLocation = await this.upsertLocation({
      zone: binParts[0] || 'A',
      aisle: binParts[1] || '01',
      rack: binParts[2] || '01',
      shelf: binParts[3] || '01',
      binCode,
    });

    await this.prisma.$transaction(async (tx) => {
      for (const v of existing!.variants) {
        // Lock & re-read variant inventory rows inside transaction to avoid lost-update races
        if (typeof (tx as any).$queryRaw === 'function') {
          await (tx as any).$queryRaw`
            SELECT id FROM inventory_items WHERE "variantId" = ${v.id} FOR UPDATE
          `;
        }
        const freshItems =
          typeof (tx as any).inventoryItem?.findMany === 'function'
            ? await (tx as any).inventoryItem.findMany({
                where: { variantId: v.id },
                include: { location: true },
              })
            : v.inventoryItems || [];

        const previousBins = Array.from(
          new Set(
            [
              v.defaultBinCode,
              ...freshItems
                .filter((ii: any) => !ii.location?.isDamaged)
                .map((ii: any) => ii.location?.binCode),
            ]
              .map((b) => String(b || '').trim().toUpperCase())
              .filter((b) => Boolean(b) && b !== binCode),
          ),
        );

        await tx.productVariant.update({
          where: { id: v.id },
          data: { defaultBinCode: binCode },
        });

        const movableItems = freshItems.filter((ii: any) => !ii.location?.isDamaged);
        const existingAtTarget = movableItems.find((ii) => ii.locationId === targetLocation.id);
        const otherItems = movableItems.filter((ii) => ii.locationId !== targetLocation.id);

        if (existingAtTarget) {
          const totalAvailable = movableItems.reduce(
            (sum, ii) => sum + (Number(ii.quantityAvailable) || 0),
            0,
          );
          const totalReserved = movableItems.reduce(
            (sum, ii) => sum + (Number(ii.quantityReserved) || 0),
            0,
          );
          const totalDamaged = movableItems.reduce(
            (sum, ii) => sum + (Number(ii.quantityDamaged) || 0),
            0,
          );
          const maxReorder = movableItems.reduce(
            (max, ii) => Math.max(max, Number(ii.reorderPoint) || 10),
            10,
          );

          if (otherItems.length > 0) {
            await tx.inventoryItem.deleteMany({
              where: { id: { in: otherItems.map((ii) => ii.id) } },
            });
          }

          await tx.inventoryItem.update({
            where: { id: existingAtTarget.id },
            data: {
              quantityAvailable: totalAvailable,
              quantityReserved: totalReserved,
              quantityDamaged: totalDamaged,
              reorderPoint: maxReorder,
            },
          });
        } else if (movableItems.length > 0) {
          const [primaryItem, ...extraItems] = movableItems;
          const totalAvailable = movableItems.reduce(
            (sum, ii) => sum + (Number(ii.quantityAvailable) || 0),
            0,
          );
          const totalReserved = movableItems.reduce(
            (sum, ii) => sum + (Number(ii.quantityReserved) || 0),
            0,
          );
          const totalDamaged = movableItems.reduce(
            (sum, ii) => sum + (Number(ii.quantityDamaged) || 0),
            0,
          );
          const maxReorder = movableItems.reduce(
            (max, ii) => Math.max(max, Number(ii.reorderPoint) || 10),
            10,
          );

          if (extraItems.length > 0) {
            await tx.inventoryItem.deleteMany({
              where: { id: { in: extraItems.map((ii) => ii.id) } },
            });
          }

          await tx.inventoryItem.update({
            where: { id: primaryItem.id },
            data: {
              locationId: targetLocation.id,
              quantityAvailable: totalAvailable,
              quantityReserved: totalReserved,
              quantityDamaged: totalDamaged,
              reorderPoint: maxReorder,
            },
          });
        } else {
          await tx.inventoryItem.create({
            data: {
              variantId: v.id,
              locationId: targetLocation.id,
              quantityAvailable: 0,
              quantityReserved: 0,
              quantityDamaged: 0,
            },
          });
        }

        try {
          await tx.inventoryAuditLog.create({
            data: {
              merchantId: existing!.merchantId,
              variantId: v.id,
              quantityDelta: 0,
              reason: StockMovementReason.MANUAL_ADJUSTMENT,
              performedByUserId: performedByUserId || null,
              notes:
                previousBins.length > 0
                  ? `Shifted warehouse bin from ${previousBins.join(', ')} to ${binCode}`
                  : `Assigned warehouse bin ${binCode}`,
            },
          });
        } catch {}
      }
    });

    return this.findProductById(existing.id);
  }

  /**
   * Step 2: Accept Physical Stock into Warehouse (Store Done -> STOCK_STORED)
   * When physical items arrive at warehouse dock, warehouse receives goods,
   * counts quantity, slots into bin, and activates merchant order fulfillment.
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
    const intakeQty = Math.max(1, Number(data.quantity) || 1);
    const binCode = (data.binCode || 'A-01-02').trim().toUpperCase();


    await this.ensureProductImagesColumn();

    const searchConditions: any[] = [
      { id: productId },
      { baseSku: productId },
    ];

    let existing = await this.prisma.product.findFirst({
      where: { OR: searchConditions },
      include: {
        variants: {
          include: {
            inventoryItems: true,
          },
        },
      },
    });

    if (!existing) {
      const variant = await this.prisma.productVariant.findFirst({
        where: { OR: [{ id: productId }, { sku: productId }] },
        include: {
          product: {
            include: {
              variants: {
                include: { inventoryItems: true },
              },
            },
          },
        },
      });
      if (variant?.product) {
        existing = variant.product;
      }
    }

    if (!existing) {
      throw new BadRequestException(`Product with ID '${productId}' not found.`);
    }

    // Ensure bin location exists in InventoryLocation
    const binParts = binCode.split('-');
    const targetLocation = await this.upsertLocation({
      zone: binParts[0] || 'A',
      aisle: binParts[1] || '01',
      rack: binParts[2] || '01',
      shelf: binParts[3] || '01',
      binCode,
    });

    // Update product status & lifecycleStatus to STOCK_STORED / ACTIVE
    await (this.prisma.product as any).update({
      where: { id: existing.id },
      data: { status: 'STOCK_STORED', lifecycleStatus: 'ACTIVE' },
    });

    // Update variants: update defaultBinCode and apply scalar intakeQty ONCE (primary variant) instead of multiplying N× across all variants
    for (let vIdx = 0; vIdx < existing.variants.length; vIdx++) {
      const v = existing.variants[vIdx];
      const variantIntakeQty = vIdx === 0 ? intakeQty : 0;
      await this.prisma.productVariant.update({
        where: { id: v.id },
        data: { defaultBinCode: binCode },
      });

      const existingAtTarget = v.inventoryItems.find((ii) => ii.locationId === targetLocation.id);
      const otherItems = v.inventoryItems.filter((ii) => ii.locationId !== targetLocation.id);
      if (existingAtTarget) {
        const extraAvailable = otherItems.reduce((sum, ii) => sum + (Number(ii.quantityAvailable) || 0), 0);
        const extraReserved = otherItems.reduce((sum, ii) => sum + (Number(ii.quantityReserved) || 0), 0);
        const extraDamaged = otherItems.reduce((sum, ii) => sum + (Number(ii.quantityDamaged) || 0), 0);
        if (otherItems.length > 0) {
          await this.prisma.inventoryItem.deleteMany({
            where: { id: { in: otherItems.map((ii) => ii.id) } },
          });
        }
        await this.prisma.inventoryItem.update({
          where: { id: existingAtTarget.id },
          data: {
            quantityAvailable: { increment: variantIntakeQty + extraAvailable },
            ...(extraReserved > 0 ? { quantityReserved: { increment: extraReserved } } : {}),
            ...(extraDamaged > 0 ? { quantityDamaged: { increment: extraDamaged } } : {}),
          },
        });
      } else if (v.inventoryItems.length > 0) {
        const [primaryItem, ...extraItems] = v.inventoryItems;
        const extraAvailable = extraItems.reduce((sum, ii) => sum + (Number(ii.quantityAvailable) || 0), 0);
        const extraReserved = extraItems.reduce((sum, ii) => sum + (Number(ii.quantityReserved) || 0), 0);
        const extraDamaged = extraItems.reduce((sum, ii) => sum + (Number(ii.quantityDamaged) || 0), 0);
        if (extraItems.length > 0) {
          await this.prisma.inventoryItem.deleteMany({
            where: { id: { in: extraItems.map((ii) => ii.id) } },
          });
        }
        await this.prisma.inventoryItem.update({
          where: { id: primaryItem.id },
          data: {
            quantityAvailable: { increment: variantIntakeQty + extraAvailable },
            locationId: targetLocation.id,
            ...(extraReserved > 0 ? { quantityReserved: { increment: extraReserved } } : {}),
            ...(extraDamaged > 0 ? { quantityDamaged: { increment: extraDamaged } } : {}),
          },
        });
      } else {
        await this.prisma.inventoryItem.create({
          data: {
            variantId: v.id,
            locationId: targetLocation.id,
            quantityAvailable: variantIntakeQty,
            quantityReserved: 0,
            quantityDamaged: 0,
          },
        });
      }

      if (variantIntakeQty > 0) {
        try {
          await this.prisma.inventoryAuditLog.create({
            data: {
              merchantId: existing.merchantId,
              variantId: v.id,
              quantityDelta: variantIntakeQty,
              reason: StockMovementReason.INBOUND_ASN,
              notes: data.note || `Physical stock accepted into warehouse Bin ${binCode}. Challan: ${data.challanOrTracking || 'N/A'}`,
            },
          });
        } catch {}
      }
    }

    return this.findProductById(existing.id);
  }

  /**
   * Delete a product from PostgreSQL ONLY if warehouse stock is 0.
   * If even 1 unit exists in warehouse stock, deletion is strictly rejected.
   */

  async deleteProduct(productId: string) {

    const searchConditions: any[] = [
      { id: productId },
      { baseSku: productId },
    ];

    let existing = await this.prisma.product.findFirst({
      where: { OR: searchConditions },
      include: {
        variants: {
          include: {
            inventoryItems: true,
          },
        },
      },
    });

    if (!existing) {
      const variant = await this.prisma.productVariant.findFirst({
        where: { OR: [{ id: productId }, { sku: productId }] },
        include: {
          product: {
            include: {
              variants: {
                include: { inventoryItems: true },
              },
            },
          },
        },
      });
      if (variant?.product) {
        existing = variant.product;
      }
    }

    if (!existing) {
      return { deleted: true, id: productId };
    }

    const totalStock = (existing.variants || []).reduce(
      (sum: number, v: any) =>
        sum +
        (v.inventoryItems || []).reduce(
          (s: number, it: any) => s + (it.quantityAvailable || 0) + (it.quantityReserved || 0),
          0,
        ),
      0,
    );

    if (totalStock >= 1) {
      throw new BadRequestException(
        `Cannot delete product "${existing.title}": Warehouse currently holds ${totalStock} pcs in stock. Product stock must be 0 before deleting.`,
      );
    }

    const variantIds = (existing.variants || []).map((v: any) => v.id);
    if (variantIds.length > 0) {
      try {
        await this.prisma.inventoryAuditLog.deleteMany({
          where: { variantId: { in: variantIds } },
        });
      } catch {}
    }

    await this.prisma.product.delete({
      where: { id: existing.id },
    });

    return { deleted: true, id: existing.id };
  }

  async findProducts(merchantId?: string) {
    const where: any = {};
    if (merchantId) {
      where.OR = [
        { merchantId },
        { merchant: { merchantCode: merchantId.trim().toUpperCase() } },
      ];
    } else {
      // Admin Catalog / Approval view: Never show private merchant drafts!
      where.status = { not: 'DRAFT' };
    }

    const productInclude = {
      merchant: {
        select: { merchantCode: true, businessName: true },
      },
      variants: {
        orderBy: { createdAt: 'asc' as const },
        include: {
          inventoryItems: {
            include: { location: true },
          },
        },
      },
      editRequests: {
        where: { requestType: 'REVISION_APPROVAL' as const },
        orderBy: { createdAt: 'desc' as const },
        take: 2,
      },
    };

    try {
      return await this.prisma.product.findMany({
        where,
        include: productInclude,
        orderBy: { createdAt: 'desc' },
      });
    } catch (err: any) {
      if (err?.code === 'P2022') {
        await this.ensureProductImagesColumn();
        return await this.prisma.product.findMany({
          where,
          include: productInclude,
          orderBy: { createdAt: 'desc' },
        });
      }
      throw err;
    }
  }

  async findProductById(id: string, merchantId?: string) {
    const where: any = { id };
    if (merchantId) where.merchantId = merchantId;

    const productInclude = {
      merchant: {
        select: {
          id: true,
          merchantCode: true,
          businessName: true,
          phone: true,
          location: true,
          logoUrl: true,
          status: true,
        },
      },
      variants: {
        orderBy: { createdAt: 'asc' as const },
        include: {
          inventoryItems: {
            include: { location: true },
          },
        },
      },
      editRequests: {
        where: { requestType: 'REVISION_APPROVAL' as const },
        orderBy: { createdAt: 'desc' as const },
        take: 2,
      },
    };

    try {
      return await this.prisma.product.findFirst({
        where,
        include: productInclude,
      });
    } catch (err: any) {
      if (err?.code === 'P2022') {
        await this.ensureProductImagesColumn();
        return await this.prisma.product.findFirst({
          where,
          include: productInclude,
        });
      }
      throw err;
    }
  }

  async findAuditLogs(merchantId?: string, limit: number = 100) {
    const where: any = {};
    if (merchantId) where.merchantId = merchantId;

    return this.prisma.inventoryAuditLog.findMany({
      where,
      include: {
        variant: {
          select: { sku: true, title: true },
        },
        merchant: {
          select: { merchantCode: true, businessName: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async checkOrderEligibility(
    productId: string,
    quantity: number = 1,
    merchantId?: string,
  ): Promise<{ eligible: boolean; reason?: string }> {
    const p = await this.prisma.product.findUnique({
      where: { id: productId },
      include: {
        variants: {
          include: { inventoryItems: true },
        },
      },
    });
    if (!p || (merchantId && p.merchantId !== merchantId)) {
      return { eligible: false, reason: 'Product not found' };
    }
    const statusUpper = String((p as any).status || '').trim().toUpperCase();
    const isActiveProduct =
      p.lifecycleStatus === 'ACTIVE' ||
      statusUpper === 'STOCK_STORED' ||
      statusUpper === 'PUBLISHED';
    if (!isActiveProduct) {
      return { eligible: false, reason: `Product lifecycle status is '${p.lifecycleStatus}' (must be ACTIVE)` };
    }
    if (p.isSuspended) {
      return { eligible: false, reason: `Product is suspended: ${p.suspendedReason || 'Admin restriction'}` };
    }
    // quantityAvailable is already decremented when units are reserved, so do NOT subtract quantityReserved again
    const free = p.variants.reduce(
      (sum, v) => sum + v.inventoryItems.reduce((s, it) => s + (it.quantityAvailable || 0), 0),
      0
    );
    if (free < quantity) {
      return { eligible: false, reason: `Insufficient stock (available: ${free}, requested: ${quantity})` };
    }
    return { eligible: true };
  }

  /**
   * Add new variants and/or adjust variant & size quantities from Merchant Portal Manage Stock
   */
}
