import { Injectable, BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ProductRepository } from './product.repository';

@Injectable()
export class InventoryLifecycleRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly productRepo: ProductRepository,
  ) {}

  async submitApprovalRequest(productId: string, requestedBy?: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const product = await tx.product.findUnique({ where: { id: productId } });
        if (!product) throw new BadRequestException(`Product '${productId}' not found`);

        const updated = await tx.product.update({
          where: { id: productId },
          data: {
            lifecycleStatus: 'PENDING_APPROVAL',
            status: 'PENDING_APPROVAL',
          },
        });

        await tx.productApprovalRequest.create({
          data: {
            productId,
            merchantId: product.merchantId,
            requestedBy,
            status: 'PENDING',
          },
        });

        await tx.inAppNotification.create({
          data: {
            recipientRole: 'SUPER_ADMIN',
            merchantId: product.merchantId,
            title: 'New Product Submission',
            message: `Merchant submitted product "${product.title}" (${product.baseSku}) for admin review.`,
            type: 'PRODUCT_SUBMITTED',
            linkUrl: '/admin/products?tab=APPROVAL',
          },
        });

        await tx.activityLog.create({
          data: {
            action: 'SUBMIT_FOR_APPROVAL',
            entityType: 'PRODUCT',
            entityId: productId,
            userId: requestedBy,
            notes: 'Product submitted for admin review',
          },
        });

        return updated;
      });
    } catch (err: any) {
      throw err;
    }
  }

  async cancelApprovalRequest(productId: string, merchantId?: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const product = await tx.product.findUnique({ where: { id: productId } });
        if (!product) throw new BadRequestException(`Product '${productId}' not found`);
        if (merchantId && product.merchantId !== merchantId) {
          throw new NotFoundException(`Product '${productId}' not found`);
        }

        const updated = await tx.product.update({
          where: { id: productId },
          data: {
            lifecycleStatus: 'DRAFT',
            status: 'DRAFT',
          },
        });

        await tx.productApprovalRequest.updateMany({
          where: { productId, status: 'PENDING' },
          data: { status: 'CANCELLED', reviewedAt: new Date() },
        });

        await tx.activityLog.create({
          data: {
            action: 'CANCEL_APPROVAL_REQUEST',
            entityType: 'PRODUCT',
            entityId: productId,
            notes: 'Merchant cancelled approval request; returned to Draft',
          },
        });

        return updated;
      });
    } catch (err: any) {
      throw err;
    }
  }

  async approveSubmission(productId: string, adminId?: string, binCode?: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const product = await tx.product.findUnique({
          where: { id: productId },
          include: { variants: true },
        });
        if (!product) throw new BadRequestException(`Product '${productId}' not found`);

        const assignedBin = binCode || 'A-01-01';

        const updated = await tx.product.update({
          where: { id: productId },
          data: {
            lifecycleStatus: 'AWAITING_STOCK',
            status: 'AWAITING_STOCK',
            approvedById: adminId,
            approvedAt: new Date(),
          },
        });

        await tx.productVariant.updateMany({
          where: { productId },
          data: { defaultBinCode: assignedBin },
        });

        await tx.productApprovalRequest.updateMany({
          where: { productId, status: 'PENDING' },
          data: {
            status: 'APPROVED',
            adminId,
            reviewedAt: new Date(),
          },
        });

        await tx.inAppNotification.create({
          data: {
            recipientRole: 'MERCHANT',
            merchantId: product.merchantId,
            title: 'Product Approved',
            message: `Your product "${product.title}" has been approved. Please deliver inventory to warehouse bin ${assignedBin}.`,
            type: 'PRODUCT_APPROVED',
            linkUrl: `/merchant/products/${product.id}`,
          },
        });

        await tx.activityLog.create({
          data: {
            action: 'APPROVE_PRODUCT_SUBMISSION',
            entityType: 'PRODUCT',
            entityId: productId,
            userId: adminId,
            notes: `Admin approved product; awaiting physical stock delivery into bin ${assignedBin}`,
          },
        });

        return updated;
      });
    } catch (err: any) {
      throw err;
    }
  }

  async rejectSubmission(productId: string, adminId?: string, reason?: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const product = await tx.product.findUnique({ where: { id: productId } });
        if (!product) throw new BadRequestException(`Product '${productId}' not found`);

        const updated = await tx.product.update({
          where: { id: productId },
          data: {
            lifecycleStatus: 'REJECTED',
            status: 'REJECTED',
            rejectionReason: reason,
          },
        });

        await tx.productApprovalRequest.updateMany({
          where: { productId, status: 'PENDING' },
          data: {
            status: 'REJECTED',
            adminId,
            rejectionReason: reason,
            reviewedAt: new Date(),
          },
        });

        await tx.inAppNotification.create({
          data: {
            recipientRole: 'MERCHANT',
            merchantId: product.merchantId,
            title: 'Product Submission Rejected',
            message: `Your product "${product.title}" was rejected: ${reason}`,
            type: 'PRODUCT_REJECTED',
            linkUrl: `/merchant/products/${product.id}`,
          },
        });

        await tx.activityLog.create({
          data: {
            action: 'REJECT_PRODUCT_SUBMISSION',
            entityType: 'PRODUCT',
            entityId: productId,
            userId: adminId,
            notes: `Admin rejected product: ${reason}`,
          },
        });

        return updated;
      });
    } catch (err: any) {
      throw err;
    }
  }

  async receiveInitialStock(productId: string, data: any) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const product = await tx.product.findUnique({
          where: { id: productId },
          include: { variants: true },
        });
        if (!product) throw new BadRequestException(`Product '${productId}' not found`);

        if (product.lifecycleStatus !== 'AWAITING_STOCK' && product.lifecycleStatus !== 'ACTIVE') {
          throw new BadRequestException(
            `Cannot receive stock for product in status '${product.lifecycleStatus}'. Must pass Admin Approval first!`
          );
        }

        const assignedBin = data.binCode || 'A-01-01';
        const loc = await tx.inventoryLocation.upsert({
          where: { binCode: assignedBin },
          update: {},
          create: {
            binCode: assignedBin,
            zone: assignedBin.split('-')[0] || 'A',
            aisle: assignedBin.split('-')[1] || '01',
            rack: assignedBin.split('-')[2] || '01',
            shelf: '01',
          },
        });

        if (data.acceptedQuantity > 0) {
          await tx.product.update({
            where: { id: productId },
            data: {
              lifecycleStatus: 'ACTIVE',
              status: 'STOCK_STORED',
            },
          });

          const totalQty = Math.max(0, Math.round(Number(data.acceptedQuantity) || 0));
          const totalDmg = Math.max(0, Math.round(Number(data.damagedQuantity) || 0));
          for (let i = 0; i < product.variants.length; i++) {
            const v = product.variants[i];
            await tx.productVariant.update({
              where: { id: v.id },
              data: { defaultBinCode: assignedBin },
            });
            // Apply product-level scalar intake quantity ONCE (to primary variant) instead of multiplying N× across all variants
            const variantAvailAdd = i === 0 ? totalQty : 0;
            const variantDmgAdd = i === 0 ? totalDmg : 0;
            await tx.inventoryItem.upsert({
              where: {
                variantId_locationId: {
                  variantId: v.id,
                  locationId: loc.id,
                },
              },
              update: {
                ...(variantAvailAdd > 0 ? { quantityAvailable: { increment: variantAvailAdd } } : {}),
                ...(variantDmgAdd > 0 ? { quantityDamaged: { increment: variantDmgAdd } } : {}),
              },
              create: {
                variantId: v.id,
                locationId: loc.id,
                quantityAvailable: variantAvailAdd,
                quantityDamaged: variantDmgAdd,
                quantityReserved: 0,
              },
            });
          }

          await tx.inventoryTransaction.create({
            data: {
              productId,
              merchantId: product.merchantId,
              locationId: loc.id,
              transactionType: 'INITIAL_STOCK_IN',
              quantity: data.acceptedQuantity,
              referenceType: 'STOCK_RECEIVING',
              performedBy: data.receivedBy,
              notes: data.receivingNotes || `Initial intake: ${data.acceptedQuantity} pcs accepted into ${assignedBin}`,
            },
          });

          await tx.inAppNotification.create({
            data: {
              recipientRole: 'MERCHANT',
              merchantId: product.merchantId,
              title: 'Stock Received — Product Active',
              message: `Warehouse accepted ${data.acceptedQuantity} pcs of "${product.title}". Product is now Active!`,
              type: 'STOCK_RECEIVED',
              linkUrl: `/merchant/products/${productId}`,
            },
          });
        }

        await tx.activityLog.create({
          data: {
            action: 'STOCK_RECEIVED',
            entityType: 'PRODUCT',
            entityId: productId,
            userId: data.receivedBy,
            notes: `Stock intake: ${data.acceptedQuantity} accepted, ${data.damagedQuantity || 0} damaged into ${assignedBin}`,
          },
        });

        return product;
      });
    } catch (err: any) {
      throw err;
    }
  }

  async requestEditAccess(productId: string, merchantId?: string, reason?: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const product = await tx.product.findUnique({ where: { id: productId } });
        if (!product) throw new BadRequestException(`Product '${productId}' not found`);
        if (merchantId && product.merchantId !== merchantId) {
          throw new NotFoundException(`Product '${productId}' not found`);
        }

        const updated = await tx.product.update({
          where: { id: productId },
          data: { editState: 'EDIT_REQUESTED' },
        });

        await tx.productEditRequest.create({
          data: {
            productId,
            merchantId: product.merchantId,
            requestType: 'EDIT_PERMISSION',
            status: 'PENDING',
            reason,
            originalSnapshot: {
              title: product.title,
              description: product.description,
              category: product.category,
              brand: product.brand,
              sellingPrice: product.sellingPrice ? Number(product.sellingPrice) : undefined,
              purchasePrice: product.purchasePrice ? Number(product.purchasePrice) : undefined,
              weight: product.weight,
              dimensions: product.dimensions,
              imageUrl: product.imageUrl,
              images: product.images,
            },
          },
        });

        await tx.inAppNotification.create({
          data: {
            recipientRole: 'SUPER_ADMIN',
            merchantId: product.merchantId,
            title: 'Product Edit Permission Requested',
            message: `Merchant requested edit permission for Active product "${product.title}".`,
            type: 'EDIT_PERMISSION_REQUEST',
            linkUrl: '/admin/products?tab=EDIT_APPROVAL',
          },
        });

        return updated;
      });
    } catch (err: any) {
      throw err;
    }
  }

  async reviewEditAccess(productId: string, adminId?: string, action: 'GRANT' | 'DENY' = 'GRANT', reason?: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const product = await tx.product.findUnique({ where: { id: productId } });
        if (!product) throw new BadRequestException(`Product '${productId}' not found`);

        const nextState = action === 'GRANT' ? 'EDIT_ALLOWED' : 'NONE';
        const updated = await tx.product.update({
          where: { id: productId },
          data: { editState: nextState },
        });

        await tx.productEditRequest.updateMany({
          where: { productId, requestType: 'EDIT_PERMISSION', status: 'PENDING' },
          data: {
            status: action === 'GRANT' ? 'APPROVED' : 'REJECTED',
            adminId,
            rejectionReason: reason,
            reviewedAt: new Date(),
          },
        });

        await tx.inAppNotification.create({
          data: {
            recipientRole: 'MERCHANT',
            merchantId: product.merchantId,
            title: action === 'GRANT' ? 'Edit Permission Granted' : 'Edit Request Denied',
            message:
              action === 'GRANT'
                ? `Admin granted edit permission for "${product.title}". You can now submit revisions.`
                : `Edit permission denied for "${product.title}": ${reason}`,
            type: action === 'GRANT' ? 'EDIT_PERMISSION_GRANTED' : 'EDIT_PERMISSION_DENIED',
            linkUrl: `/merchant/products/${product.id}`,
          },
        });

        return updated;
      });
    } catch (err: any) {
      throw err;
    }
  }

  private sanitizeText(value?: string | null): string | undefined {
    if (value === undefined || value === null) return undefined;
    return String(value)
      .replace(/\0/g, '')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .trim();
  }

  private sanitizeSnapshot(snap: any): Record<string, any> {
    if (!snap || typeof snap !== 'object') return {};
    const sanitizedColors = Array.isArray(snap.colors)
      ? snap.colors.map((c: any, idx: number) => ({
          id: this.sanitizeText(c?.id) || `c-${idx + 1}`,
          name: this.sanitizeText(c?.name) || 'Standard',
          hex: this.sanitizeText(c?.hex) || '#111827',
          ...(this.sanitizeText(c?.imageUrl) ? { imageUrl: this.sanitizeText(c.imageUrl) } : {}),
          ...(Array.isArray(c?.sizes)
            ? { sizes: c.sizes.map((s: any) => this.sanitizeText(s)).filter(Boolean) }
            : {}),
          ...(this.sanitizeText(c?.originalName) ? { originalName: this.sanitizeText(c.originalName) } : {}),
        }))
      : undefined;

    const sanitizedVariants = Array.isArray(snap.variantsList)
      ? snap.variantsList.map((v: any) => ({
          ...(v?.id ? { id: v.id } : {}),
          ...(this.sanitizeText(v?.variantSku) ? { variantSku: this.sanitizeText(v.variantSku) } : {}),
          ...(this.sanitizeText(v?.sku) ? { sku: this.sanitizeText(v.sku) } : {}),
          ...(this.sanitizeText(v?.variantCode) ? { variantCode: this.sanitizeText(v.variantCode) } : {}),
          ...(this.sanitizeText(v?.title) ? { title: this.sanitizeText(v.title) } : {}),
          ...(this.sanitizeText(v?.color) ? { color: this.sanitizeText(v.color) } : {}),
          ...(this.sanitizeText(v?.originalColor) ? { originalColor: this.sanitizeText(v.originalColor) } : {}),
          ...(this.sanitizeText(v?.hex) ? { hex: this.sanitizeText(v.hex) } : {}),
          ...(this.sanitizeText(v?.size) ? { size: this.sanitizeText(v.size) } : {}),
          ...(this.sanitizeText(v?.originalSize) ? { originalSize: this.sanitizeText(v.originalSize) } : {}),
          ...(v?.price !== undefined ? { price: Number(v.price) || 0 } : {}),
          ...(v?.imageUrl !== undefined ? { imageUrl: this.sanitizeText(v.imageUrl) || '' } : {}),
          ...(this.sanitizeText(v?.attributeName) ? { attributeName: this.sanitizeText(v.attributeName) } : {}),
          ...(this.sanitizeText(v?.attributeValue) ? { attributeValue: this.sanitizeText(v.attributeValue) } : {}),
          ...(v?.stock !== undefined ? { stock: Math.max(0, Number(v.stock) || 0) } : {}),
        }))
      : undefined;

    const primaryImage = this.sanitizeText(snap.imageUrl);
    const images = Array.isArray(snap.images)
      ? Array.from(
          new Set(
            [
              primaryImage,
              ...snap.images.map((u: any) => this.sanitizeText(u)),
              ...(sanitizedColors || []).map((c: any) => this.sanitizeText(c.imageUrl)),
            ].filter((u): u is string => Boolean(u)),
          ),
        )
      : undefined;

    return {
      ...snap,
      ...(snap.title !== undefined ? { title: this.sanitizeText(snap.title) || '' } : {}),
      ...(snap.description !== undefined ? { description: this.sanitizeText(snap.description) || '' } : {}),
      ...(snap.category !== undefined ? { category: this.sanitizeText(snap.category) || '' } : {}),
      ...(snap.subcategory !== undefined ? { subcategory: this.sanitizeText(snap.subcategory) || '' } : {}),
      ...(snap.brand !== undefined ? { brand: this.sanitizeText(snap.brand) || '' } : {}),
      ...(snap.imageUrl !== undefined ? { imageUrl: primaryImage || '' } : {}),
      ...(images !== undefined ? { images } : {}),
      ...(Array.isArray(snap.keyFeatures)
        ? { keyFeatures: snap.keyFeatures.map((f: any) => this.sanitizeText(f)).filter(Boolean) }
        : {}),
      ...(sanitizedColors !== undefined ? { colors: sanitizedColors } : {}),
      ...(Array.isArray(snap.sizes)
        ? { sizes: snap.sizes.map((s: any) => this.sanitizeText(s)).filter(Boolean) }
        : {}),
      ...(sanitizedVariants !== undefined ? { variantsList: sanitizedVariants } : {}),
    };
  }

  private buildLiveProductSnapshot(product: any): Record<string, any> {
    const variants = Array.isArray(product?.variants) ? product.variants : [];
    const firstVariant = variants[0];
    const firstAttrs = (firstVariant?.attributes as Record<string, any>) || {};
    const minPrice =
      variants.length > 0
        ? Math.min(...variants.map((v: any) => Number(v.price) || 0))
        : Number(product?.sellingPrice) || 0;

    let colors: any[] = [];
    if (Array.isArray(firstAttrs.allColors) && firstAttrs.allColors.length > 0) {
      colors = firstAttrs.allColors;
    } else {
      const colorMap = new Map<string, any>();
      for (const v of variants) {
        const vAttrs = (v.attributes as Record<string, any>) || {};
        const colorName = this.sanitizeText(vAttrs.color || v.title?.split('/')?.[0]);
        const sizeName = this.sanitizeText(vAttrs.size || v.title?.split('/')?.[1]);
        if (!colorName) continue;
        const key = colorName.toLowerCase();
        if (!colorMap.has(key)) {
          colorMap.set(key, {
            id: `c-${colorMap.size + 1}`,
            name: colorName,
            hex: this.sanitizeText(vAttrs.hex) || '#111827',
            imageUrl: this.sanitizeText(v.imageUrl || vAttrs.imageUrl) || undefined,
            sizes: sizeName ? [sizeName] : [],
          });
        } else {
          const entry = colorMap.get(key)!;
          if (!entry.imageUrl && (v.imageUrl || vAttrs.imageUrl)) {
            entry.imageUrl = this.sanitizeText(v.imageUrl || vAttrs.imageUrl);
          }
          if (sizeName && !entry.sizes.includes(sizeName)) {
            entry.sizes.push(sizeName);
          }
        }
      }
      colors = Array.from(colorMap.values());
    }

    const sizesSet = new Set<string>();
    const variantsList = variants.map((v: any) => {
      const vAttrs = (v.attributes as Record<string, any>) || {};
      const color = this.sanitizeText(vAttrs.color || v.title?.split('/')?.[0]) || 'Standard';
      const size = this.sanitizeText(vAttrs.size || v.title?.split('/')?.[1]) || 'Standard';
      if (size) sizesSet.add(size);
      const phys = (v.inventoryItems || []).reduce(
        (sum: number, it: any) => sum + (it.quantityAvailable || 0),
        0,
      );
      const decl = Number(vAttrs.declaredStock ?? vAttrs.stock ?? 0);
      return {
        id: v.id,
        variantSku: v.sku,
        sku: v.sku,
        title: v.title,
        color,
        hex: this.sanitizeText(vAttrs.hex) || '#111827',
        size,
        price: Number(v.price) || minPrice,
        imageUrl: this.sanitizeText(v.imageUrl || vAttrs.imageUrl) || undefined,
        attributeName: vAttrs.attributeName,
        attributeValue: vAttrs.attributeValue,
        stock: phys > 0 ? phys : decl,
      };
    });

    const sizes =
      Array.isArray(firstAttrs.sizes) && firstAttrs.sizes.length > 0
        ? firstAttrs.sizes
        : Array.from(sizesSet);

    return {
      title: product.title,
      description: product.description || '',
      sku: product.baseSku,
      baseSku: product.baseSku,
      category: firstAttrs.category || product.category || 'Fashion',
      subcategory: firstAttrs.subcategory || 'Apparel',
      productType: firstAttrs.productType || 'FASHION',
      brand: product.brand || undefined,
      price: Number(product.sellingPrice) || minPrice || 0,
      costPrice:
        product.purchasePrice !== undefined && product.purchasePrice !== null
          ? Number(product.purchasePrice)
          : undefined,
      sellingPrice: product.sellingPrice ? Number(product.sellingPrice) : minPrice,
      purchasePrice: product.purchasePrice ? Number(product.purchasePrice) : undefined,
      weight: product.weight || undefined,
      dimensions: product.dimensions || undefined,
      imageUrl: product.imageUrl || '',
      images: Array.isArray(product.images) ? product.images : [],
      keyFeatures: Array.isArray(firstAttrs.keyFeatures) ? firstAttrs.keyFeatures : [],
      colors,
      sizes,
      variantsList,
    };
  }

  private computeChangedFields(originalSnap: any, proposedSnap: any): string[] {
    const changed: string[] = [];
    if ((originalSnap?.title || '') !== (proposedSnap?.title || '')) changed.push('Product Title');
    if (Number(originalSnap?.price || 0) !== Number(proposedSnap?.price ?? proposedSnap?.sellingPrice ?? 0)) {
      changed.push('Declare Price');
    }
    if ((originalSnap?.category || '') !== (proposedSnap?.category || '')) changed.push('Category');
    if ((originalSnap?.subcategory || '') !== (proposedSnap?.subcategory || '')) changed.push('Subcategory');
    if ((originalSnap?.description || '') !== (proposedSnap?.description || '')) changed.push('Description');
    if ((originalSnap?.imageUrl || '') !== (proposedSnap?.imageUrl || '')) {
      changed.push('Photos');
    } else if (JSON.stringify(originalSnap?.images || []) !== JSON.stringify(proposedSnap?.images || [])) {
      changed.push('Photos');
    }
    if (JSON.stringify(originalSnap?.colors || []) !== JSON.stringify(proposedSnap?.colors || [])) {
      changed.push('Colors');
    }
    if (JSON.stringify(originalSnap?.sizes || []) !== JSON.stringify(proposedSnap?.sizes || [])) {
      changed.push('Sizes');
    }
    if (JSON.stringify(originalSnap?.keyFeatures || []) !== JSON.stringify(proposedSnap?.keyFeatures || [])) {
      changed.push('Key Features');
    }
    return changed;
  }

  async submitRevision(productId: string, merchantId?: string, proposedSnapshot?: any, reason?: string) {
    try {
      const updatedId = await this.prisma.$transaction(async (tx) => {
        const includeSpec = {
          variants: {
            orderBy: { createdAt: 'asc' as const },
            include: { inventoryItems: true },
          },
        };
        let product = await tx.product.findUnique({
          where: { id: productId },
          include: includeSpec,
        });
        if (!product) {
          product = await tx.product.findFirst({
            where: { baseSku: productId },
            include: includeSpec,
          });
        }
        if (!product) throw new BadRequestException(`Product '${productId}' not found`);
        if (merchantId && product.merchantId !== merchantId) {
          throw new ForbiddenException('You are not authorized to submit a revision for this product.');
        }
        if (product.isSuspended) {
          throw new BadRequestException(`Cannot submit edit for suspended product '${product.title}'.`);
        }
        const statusUpper = String((product as any).status || '').trim().toUpperCase();
        const lifecycleUpper = String((product as any).lifecycleStatus || '').trim().toUpperCase();
        if (statusUpper === 'REJECTED' || lifecycleUpper === 'REJECTED') {
          throw new BadRequestException(`Cannot submit revision for rejected product '${product.title}'.`);
        }
        const currentEditState = String((product as any).editState || 'NONE').trim().toUpperCase();
        const allowedEditStates = new Set(['NONE', 'EDIT_ALLOWED', 'EDIT_APPROVAL_PENDING']);
        if (!allowedEditStates.has(currentEditState)) {
          throw new BadRequestException(
            `Cannot submit revision while product editState is '${currentEditState}'.`,
          );
        }

        const originalSnapshot = this.buildLiveProductSnapshot(product);
        const cleanProposed = this.sanitizeSnapshot(proposedSnapshot || {});
        const changedFields = this.computeChangedFields(originalSnapshot, cleanProposed);

        const existingPending = await tx.productEditRequest.findFirst({
          where: {
            productId: product.id,
            requestType: 'REVISION_APPROVAL',
            status: 'PENDING',
          },
          orderBy: { createdAt: 'desc' },
        });

        if (existingPending) {
          await tx.productEditRequest.update({
            where: { id: existingPending.id },
            data: {
              reason: reason || existingPending.reason,
              requestedChanges: { changedFields },
              originalSnapshot,
              proposedSnapshot: cleanProposed,
              createdAt: new Date(),
            },
          });
        } else {
          await tx.productEditRequest.create({
            data: {
              productId: product.id,
              merchantId: product.merchantId,
              requestType: 'REVISION_APPROVAL',
              status: 'PENDING',
              reason,
              requestedChanges: { changedFields },
              originalSnapshot,
              proposedSnapshot: cleanProposed,
            },
          });
        }

        // Keep live published product fields & status untouched; only mark editState as pending approval
        await tx.product.update({
          where: { id: product.id },
          data: { editState: 'EDIT_APPROVAL_PENDING' },
        });

        const fieldsSummary = changedFields.length > 0 ? changedFields.join(', ') : 'Product details';

        await tx.inAppNotification.create({
          data: {
            recipientRole: 'SUPER_ADMIN',
            merchantId: product.merchantId,
            title: 'Product Edit Pending Approval',
            message: `Merchant submitted edits (${fieldsSummary}) for published product "${product.title}". Live product stays published until approved.`,
            type: 'REVISION_SUBMITTED',
            linkUrl: '/admin/products?tab=EDIT_APPROVAL',
          },
        });

        await tx.activityLog.create({
          data: {
            action: 'SUBMIT_PRODUCT_REVISION',
            entityType: 'PRODUCT',
            entityId: product.id,
            previousValues: originalSnapshot,
            newValues: cleanProposed,
            notes: `Pending edit submitted for "${product.title}" (${fieldsSummary})`,
          },
        });

        return product.id;
      });

      return this.productRepo.findProductById(updatedId);
    } catch (err: any) {
      throw err;
    }
  }

  async cancelRevision(productId: string, merchantId?: string) {
    try {
      const updatedId = await this.prisma.$transaction(async (tx) => {
        let product = await tx.product.findUnique({ where: { id: productId } });
        if (!product) {
          product = await tx.product.findFirst({
            where: { baseSku: productId, ...(merchantId ? { merchantId } : {}) },
          });
        }
        if (!product) throw new BadRequestException(`Product '${productId}' not found`);
        if (merchantId && product.merchantId !== merchantId) {
          throw new NotFoundException(`Product '${productId}' not found`);
        }

        await tx.product.update({
          where: { id: product.id },
          data: { editState: 'NONE' },
        });

        await tx.productEditRequest.updateMany({
          where: {
            productId: product.id,
            requestType: 'REVISION_APPROVAL',
            status: 'PENDING',
          },
          data: {
            status: 'CANCELLED',
            reviewedAt: new Date(),
          },
        });

        await tx.activityLog.create({
          data: {
            action: 'CANCEL_PRODUCT_REVISION',
            entityType: 'PRODUCT',
            entityId: product.id,
            notes: `Merchant cancelled pending edit for "${product.title}"`,
          },
        });

        return product.id;
      });

      return this.productRepo.findProductById(updatedId);
    } catch (err: any) {
      throw err;
    }
  }

  async reviewRevision(productId: string, adminId?: string, action: 'APPROVE' | 'REJECT' = 'APPROVE', reason?: string) {
    try {
      const updatedId = await this.prisma.$transaction(async (tx) => {
        const includeSpec = {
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
              inventoryItems: true,
              orderItems: { select: { id: true } },
              inboundItems: { select: { id: true } },
            },
          },
        };
        let product = await tx.product.findUnique({
          where: { id: productId },
          include: includeSpec,
        });
        if (!product) {
          product = await tx.product.findFirst({
            where: { baseSku: productId },
            include: includeSpec,
          });
        }
        if (!product) throw new BadRequestException(`Product '${productId}' not found`);

        const pendingRev = await tx.productEditRequest.findFirst({
          where: { productId: product.id, requestType: 'REVISION_APPROVAL', status: 'PENDING' },
          orderBy: { createdAt: 'desc' },
        });

        if (action === 'REJECT') {
          await tx.product.update({
            where: { id: product.id },
            data: { editState: 'NONE' },
          });

          const rejectionNote = this.sanitizeText(reason) || 'Edit rejected by admin';
          if (pendingRev) {
            await tx.productEditRequest.update({
              where: { id: pendingRev.id },
              data: {
                status: 'REJECTED',
                adminId,
                rejectionReason: rejectionNote,
                reviewedAt: new Date(),
              },
            });
          }

          await tx.productEditRequest.updateMany({
            where: {
              productId: product.id,
              requestType: 'REVISION_APPROVAL',
              status: 'PENDING',
            },
            data: { status: 'CANCELLED', reviewedAt: new Date() },
          });

          await tx.inAppNotification.create({
            data: {
              recipientRole: 'MERCHANT',
              merchantId: product.merchantId,
              title: 'Product Edit Rejected',
              message: `Pending edits for "${product.title}" were rejected: ${rejectionNote}. Your published product remains unchanged.`,
              type: 'REVISION_REJECTED',
              linkUrl: `/merchant/products/${product.id}`,
            },
          });

          await tx.activityLog.create({
            data: {
              action: 'REJECT_PRODUCT_REVISION',
              entityType: 'PRODUCT',
              entityId: product.id,
              userId: adminId,
              notes: `Rejected pending edit for "${product.title}": ${rejectionNote}`,
            },
          });

          return product.id;
        }

        // APPROVE: Apply proposedSnapshot onto live product & variants while preserving status, bin, and warehouse stock
        const updateData: any = { editState: 'NONE' };
        if (pendingRev?.proposedSnapshot) {
          const snap = this.sanitizeSnapshot(pendingRev.proposedSnapshot as any);
          const proposedColors: any[] = Array.isArray(snap.colors) ? snap.colors : [];
          const cleanProposedColors = proposedColors.map(({ originalName: _orig, ...rest }) => rest);

          const primaryImage = this.sanitizeText(snap.imageUrl);
          const allImages = Array.from(
            new Set(
              [
                primaryImage,
                ...(Array.isArray(snap.images) ? snap.images.map((u: any) => this.sanitizeText(u)) : []),
                ...cleanProposedColors.map((c: any) => this.sanitizeText(c.imageUrl)),
                ...(Array.isArray(snap.variantsList)
                  ? snap.variantsList.map((v: any) => this.sanitizeText(v.imageUrl))
                  : []),
              ].filter((u): u is string => Boolean(u)),
            ),
          );

          if (snap.title) updateData.title = snap.title;
          if (snap.description !== undefined) updateData.description = snap.description || null;
          if (snap.category) updateData.category = snap.category;
          if (snap.brand !== undefined) updateData.brand = snap.brand || null;

          const nextPurchasePrice = snap.purchasePrice ?? snap.costPrice;
          if (nextPurchasePrice !== undefined && !Number.isNaN(Number(nextPurchasePrice))) {
            updateData.purchasePrice = Number(nextPurchasePrice);
          }
          const nextSellingPrice = snap.sellingPrice ?? snap.price;
          if (nextSellingPrice !== undefined && !Number.isNaN(Number(nextSellingPrice))) {
            updateData.sellingPrice = Number(nextSellingPrice);
          }
          if (snap.weight !== undefined) updateData.weight = snap.weight;
          if (snap.dimensions !== undefined) updateData.dimensions = snap.dimensions;
          if (snap.imageUrl !== undefined) updateData.imageUrl = primaryImage || allImages[0] || null;
          if (allImages.length > 0 || Array.isArray(snap.images)) updateData.images = allImages;

          await tx.product.update({
            where: { id: product.id },
            data: updateData,
          });

          const firstRealBinVariant = (product.variants || []).find(
            (v) =>
              v.defaultBinCode &&
              v.defaultBinCode !== 'Pending Approval' &&
              v.defaultBinCode !== 'Assigned on intake',
          );
          const existingBin =
            firstRealBinVariant?.defaultBinCode || product.variants?.[0]?.defaultBinCode || 'A-01-01';
          let existingLocationId = (product.variants || []).flatMap((v) => v.inventoryItems || [])[0]
            ?.locationId;
          if (!existingLocationId) {
            const binCodeUpper = existingBin.toUpperCase();
            const parts = binCodeUpper.split('-');
            const loc = await tx.inventoryLocation.upsert({
              where: { binCode: binCodeUpper },
              update: {},
              create: {
                zone: parts[0] || 'A',
                aisle: parts[1] || '01',
                rack: parts[2] || '01',
                shelf: parts[3] || '01',
                binCode: binCodeUpper,
              },
            });
            existingLocationId = loc.id;
          }

          const merchantPrefix = (product.merchant?.merchantCode || '').trim().toUpperCase();
          if (!merchantPrefix) {
            throw new BadRequestException('Cannot approve revision: product is missing a valid merchant code.');
          }
          const proposedVariants: any[] = Array.isArray(snap.variantsList) ? snap.variantsList : [];

          if (proposedVariants.length > 0) {
            const matchedExistingIds = new Set<string>();

            for (let idx = 0; idx < proposedVariants.length; idx++) {
              const pv = proposedVariants[idx];
              const pvColor = this.sanitizeText(pv.color) || 'Standard';
              const matchedColorObj = proposedColors.find(
                (c) => (c.name || '').trim().toLowerCase() === pvColor.toLowerCase(),
              );
              const pvOrigColor =
                this.sanitizeText(pv.originalColor) ||
                this.sanitizeText(matchedColorObj?.originalName);
              const pvSize = this.sanitizeText(pv.size || pv.attributeValue) || 'Standard';
              const pvOrigSize = this.sanitizeText(pv.originalSize) || pvSize;
              const pvSku = (this.sanitizeText(pv.variantSku || pv.sku) || '').toUpperCase();

              const matchEv =
                (pv.id &&
                  product.variants.find((ev) => !matchedExistingIds.has(ev.id) && ev.id === pv.id)) ||
                (pvSku &&
                  product.variants.find(
                    (ev) => !matchedExistingIds.has(ev.id) && ev.sku.toUpperCase() === pvSku,
                  )) ||
                (pvOrigColor &&
                  product.variants.find((ev) => {
                    if (matchedExistingIds.has(ev.id)) return false;
                    const attrs = (ev.attributes as Record<string, any>) || {};
                    const evColor = (attrs.color || ev.title?.split('/')?.[0] || '').trim().toLowerCase();
                    const evSize = (attrs.size || ev.title?.split('/')?.[1] || '').trim().toLowerCase();
                    return evColor === pvOrigColor.toLowerCase() && evSize === pvOrigSize.toLowerCase();
                  })) ||
                product.variants.find((ev) => {
                  if (matchedExistingIds.has(ev.id)) return false;
                  const attrs = (ev.attributes as Record<string, any>) || {};
                  const evColor = (attrs.color || ev.title?.split('/')?.[0] || '').trim().toLowerCase();
                  const evSize = (attrs.size || ev.title?.split('/')?.[1] || '').trim().toLowerCase();
                  return evColor === pvColor.toLowerCase() && evSize === pvSize.toLowerCase();
                }) ||
                (product.variants.length === 1 && proposedVariants.length === 1
                  ? product.variants.find((ev) => !matchedExistingIds.has(ev.id))
                  : undefined);

              const variantPrice =
                pv.price !== undefined && !Number.isNaN(Number(pv.price))
                  ? Number(pv.price)
                  : nextSellingPrice !== undefined && !Number.isNaN(Number(nextSellingPrice))
                  ? Number(nextSellingPrice)
                  : undefined;

              const variantImg =
                pv.imageUrl !== undefined
                  ? this.sanitizeText(pv.imageUrl) ||
                    this.sanitizeText(matchedColorObj?.imageUrl) ||
                    primaryImage ||
                    null
                  : this.sanitizeText(matchedColorObj?.imageUrl) || primaryImage || undefined;

              if (matchEv) {
                matchedExistingIds.add(matchEv.id);
                const existingAttrs = (matchEv.attributes as Record<string, any>) || {};
                const nextAttrs: Record<string, any> = {
                  ...existingAttrs,
                  color: pvColor,
                  size: pvSize,
                  hex: this.sanitizeText(pv.hex) || matchedColorObj?.hex || existingAttrs.hex || '#111827',
                  ...(pv.attributeName !== undefined ? { attributeName: pv.attributeName } : {}),
                  ...(pv.attributeValue !== undefined ? { attributeValue: pv.attributeValue } : {}),
                  ...(snap.category !== undefined ? { category: snap.category } : {}),
                  ...(snap.subcategory !== undefined ? { subcategory: snap.subcategory } : {}),
                  ...(snap.productType !== undefined ? { productType: snap.productType } : {}),
                  ...(Array.isArray(snap.sizes) ? { sizes: snap.sizes } : {}),
                };

                await tx.productVariant.update({
                  where: { id: matchEv.id },
                  data: {
                    title: `${pvColor} / ${pvSize}`,
                    ...(variantPrice !== undefined ? { price: variantPrice } : {}),
                    ...(nextPurchasePrice !== undefined && !Number.isNaN(Number(nextPurchasePrice))
                      ? { wholesalePrice: Number(nextPurchasePrice) }
                      : {}),
                    ...(variantImg !== undefined ? { imageUrl: variantImg } : {}),
                    attributes: nextAttrs,
                  },
                });
              } else {
                const colorCode =
                  pvColor.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 3) || 'STD';
                const sizeCode =
                  pvSize.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase() || 'STD';
                const rawCandidate = pv.variantCode || `${colorCode}-${sizeCode}`;
                let candidateSku = (
                  pvSku || `${merchantPrefix}-${product.baseSku}-${rawCandidate}`
                )
                  .trim()
                  .toUpperCase()
                  .replace(/\s+/g, '-');

                const collision = await tx.productVariant.findUnique({
                  where: { sku: candidateSku },
                });
                if (collision) {
                  candidateSku = `${candidateSku}-${Date.now().toString().slice(-4)}-${idx}`;
                }

                const ean13 = `894${Date.now().toString().slice(-7)}${idx % 10}${Math.floor(
                  100 + Math.random() * 900,
                )}`;

                await tx.productVariant.create({
                  data: {
                    productId: product.id,
                    sku: candidateSku,
                    barcode: ean13,
                    title: `${pvColor} / ${pvSize}`,
                    price: variantPrice ?? 0,
                    wholesalePrice:
                      nextPurchasePrice !== undefined && !Number.isNaN(Number(nextPurchasePrice))
                        ? Number(nextPurchasePrice)
                        : variantPrice !== undefined
                        ? variantPrice * 0.75
                        : undefined,
                    defaultBinCode: existingBin,
                    imageUrl: variantImg ?? primaryImage ?? null,
                    attributes: {
                      color: pvColor,
                      size: pvSize,
                      hex: this.sanitizeText(pv.hex) || matchedColorObj?.hex || '#111827',
                      ...(pv.attributeName !== undefined ? { attributeName: pv.attributeName } : {}),
                      ...(pv.attributeValue !== undefined ? { attributeValue: pv.attributeValue } : {}),
                      ...(snap.category !== undefined ? { category: snap.category } : {}),
                      ...(snap.subcategory !== undefined ? { subcategory: snap.subcategory } : {}),
                      ...(snap.productType !== undefined ? { productType: snap.productType } : {}),
                      ...(Array.isArray(snap.sizes) ? { sizes: snap.sizes } : {}),
                      declaredStock: 0,
                    },
                    inventoryItems: {
                      create: {
                        locationId: existingLocationId,
                        quantityAvailable: 0,
                        quantityReserved: 0,
                        quantityDamaged: 0,
                      },
                    },
                  },
                });
              }
            }

            // Safely remove deleted variants ONLY if 0 stock and no order/inbound history
            for (const ev of product.variants) {
              if (matchedExistingIds.has(ev.id)) continue;
              const evStock = (ev.inventoryItems || []).reduce(
                (sum, it) => sum + (it.quantityAvailable || 0) + (it.quantityReserved || 0),
                0,
              );
              if (evStock === 0 && ev.orderItems.length === 0 && ev.inboundItems.length === 0) {
                try {
                  await tx.inventoryAuditLog.deleteMany({ where: { variantId: ev.id } });
                } catch {}
                await tx.productVariant.delete({ where: { id: ev.id } });
              }
            }
          } else {
            // Single/Standard product without explicit variantsList
            for (const ev of product.variants) {
              const existingAttrs = (ev.attributes as Record<string, any>) || {};
              await tx.productVariant.update({
                where: { id: ev.id },
                data: {
                  ...(nextSellingPrice !== undefined && !Number.isNaN(Number(nextSellingPrice))
                    ? { price: Number(nextSellingPrice) }
                    : {}),
                  ...(nextPurchasePrice !== undefined && !Number.isNaN(Number(nextPurchasePrice))
                    ? { wholesalePrice: Number(nextPurchasePrice) }
                    : {}),
                  ...(primaryImage ? { imageUrl: primaryImage } : {}),
                  attributes: {
                    ...existingAttrs,
                    ...(snap.category !== undefined ? { category: snap.category } : {}),
                    ...(snap.subcategory !== undefined ? { subcategory: snap.subcategory } : {}),
                    ...(snap.productType !== undefined ? { productType: snap.productType } : {}),
                    ...(Array.isArray(snap.keyFeatures) ? { keyFeatures: snap.keyFeatures } : {}),
                    ...(Array.isArray(snap.sizes) ? { sizes: snap.sizes } : {}),
                    ...(cleanProposedColors.length > 0 ? { allColors: cleanProposedColors } : {}),
                  },
                },
              });
            }
          }

          // Final metadata sync on first surviving variant
          const surviving = await tx.productVariant.findMany({
            where: { productId: product.id },
            orderBy: { createdAt: 'asc' },
          });
          if (surviving.length > 0) {
            const firstSurviving = surviving[0];
            const firstAttrs = (firstSurviving.attributes as Record<string, any>) || {};
            await tx.productVariant.update({
              where: { id: firstSurviving.id },
              data: {
                attributes: {
                  ...firstAttrs,
                  ...(cleanProposedColors.length > 0 ? { allColors: cleanProposedColors } : {}),
                  ...(Array.isArray(snap.keyFeatures) ? { keyFeatures: snap.keyFeatures } : {}),
                  ...(Array.isArray(snap.sizes) ? { sizes: snap.sizes } : {}),
                  ...(snap.category !== undefined ? { category: snap.category } : {}),
                  ...(snap.subcategory !== undefined ? { subcategory: snap.subcategory } : {}),
                  ...(snap.productType !== undefined ? { productType: snap.productType } : {}),
                },
              },
            });
          }
        } else {
          await tx.product.update({
            where: { id: product.id },
            data: updateData,
          });
        }

        if (pendingRev) {
          await tx.productEditRequest.update({
            where: { id: pendingRev.id },
            data: {
              status: 'APPROVED',
              adminId,
              reviewedAt: new Date(),
            },
          });
        }

        await tx.productEditRequest.updateMany({
          where: {
            productId: product.id,
            requestType: 'REVISION_APPROVAL',
            status: 'PENDING',
          },
          data: { status: 'CANCELLED', reviewedAt: new Date() },
        });

        await tx.inAppNotification.create({
          data: {
            recipientRole: 'MERCHANT',
            merchantId: product.merchantId,
            title: 'Product Edit Approved',
            message: `Admin approved your pending edits for "${updateData.title || product.title}". Changes are now live!`,
            type: 'REVISION_APPROVED',
            linkUrl: `/merchant/products/${product.id}`,
          },
        });

        await tx.activityLog.create({
          data: {
            action: 'APPROVE_PRODUCT_REVISION',
            entityType: 'PRODUCT',
            entityId: product.id,
            userId: adminId,
            previousValues: (pendingRev?.originalSnapshot as any) || undefined,
            newValues: (pendingRev?.proposedSnapshot as any) || undefined,
            notes: `Approved and applied pending edit for "${updateData.title || product.title}"`,
          },
        });

        return product.id;
      });

      return this.productRepo.findProductById(updatedId);
    } catch (err: any) {
      throw err;
    }
  }

  async suspendProduct(productId: string, _adminId?: string, reason?: string) {
    try {
      return await this.prisma.product.update({
        where: { id: productId },
        data: {
          isSuspended: true,
          suspendedReason: reason,
          suspendedAt: new Date(),
        },
      });
    } catch (err: any) {
      throw err;
    }
  }

  async reactivateProduct(productId: string, _adminId?: string) {
    try {
      return await this.prisma.product.update({
        where: { id: productId },
        data: {
          isSuspended: false,
          suspendedReason: null,
          suspendedAt: null,
        },
      });
    } catch (err: any) {
      throw err;
    }
  }

  async listApprovalRequests(merchantId?: string, status?: string) {
    const where: any = {};
    if (merchantId) where.merchantId = merchantId;
    if (status) where.status = status;
    return this.prisma.productApprovalRequest.findMany({
      where,
      include: { product: true },
      orderBy: { submittedAt: 'desc' },
    });
  }

  async listEditRequests(merchantId?: string, status?: string) {
    const where: any = {};
    if (merchantId) where.merchantId = merchantId;
    if (status) where.status = status;
    return this.prisma.productEditRequest.findMany({
      where,
      include: { product: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listInventoryTransactions(productId?: string, merchantId?: string) {
    const where: any = {};
    if (productId) where.productId = productId;
    if (merchantId) where.merchantId = merchantId;
    return this.prisma.inventoryTransaction.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }

  async listActivityLogs(entityType?: string, entityId?: string) {
    const where: any = {};
    if (entityType) where.entityType = entityType;
    if (entityId) where.entityId = entityId;
    return this.prisma.activityLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async listNotifications(role?: string, merchantId?: string, isRead?: boolean) {
    const where: any = {};
    if (role) where.recipientRole = role;
    if (merchantId) where.merchantId = merchantId;
    if (isRead !== undefined) where.isRead = isRead;
    return this.prisma.inAppNotification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }

  async markNotificationRead(id: string, merchantId?: string) {
    if (merchantId) {
      const existing = await this.prisma.inAppNotification.findUnique({ where: { id } });
      if (!existing || existing.merchantId !== merchantId) {
        throw new NotFoundException(`Notification '${id}' not found.`);
      }
    }
    return this.prisma.inAppNotification.update({
      where: { id },
      data: { isRead: true },
    });
  }

  async markAllNotificationsRead(role?: string, merchantId?: string) {
    const where: any = {};
    if (role) where.recipientRole = role;
    if (merchantId) where.merchantId = merchantId;
    return this.prisma.inAppNotification.updateMany({
      where,
      data: { isRead: true },
    });
  }
}
