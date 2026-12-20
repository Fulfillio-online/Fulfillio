import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StockMovementReason } from '@fulfillio/contracts';
import { ProductRepository } from './product.repository';

@Injectable()
export class StockRequestRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly productRepo: ProductRepository,
  ) {}

  async createRestockRequest(productId: string, merchantId: string, data: any) {
    try {
      return await this.prisma.restockRequest.create({
        data: {
          productId,
          merchantId,
          requestedQuantity: data.requestedQuantity,
          estimatedDeliveryDate: data.estimatedDeliveryDate ? new Date(data.estimatedDeliveryDate) : null,
          status: 'REQUESTED',
          notes: data.notes,
        },
      });
    } catch (err: any) {
      throw err;
    }
  }

  async reviewRestockRequest(requestId: string, adminId?: string, action: 'APPROVE' | 'REJECT' = 'APPROVE', approvedQty?: number, reason?: string) {
    try {
      return await this.prisma.restockRequest.update({
        where: { id: requestId },
        data: {
          status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
          approvedQuantity: action === 'APPROVE' ? approvedQty : undefined,
          adminId,
          rejectionReason: reason,
          reviewedAt: new Date(),
        },
      });
    } catch (err: any) {
      throw err;
    }
  }

  async receiveRestockStock(requestId: string, adminId: string, data: any) {
    try {
      const acceptedQty = Math.round(Number(data?.acceptedQuantity) || 0);
      const damagedQty = Math.max(0, Math.round(Number(data?.damagedQuantity) || 0));
      if (acceptedQty <= 0 && damagedQty <= 0) {
        throw new BadRequestException('Accepted or damaged quantity must be greater than zero.');
      }

      return await this.prisma.$transaction(async (tx) => {
        if (typeof (tx as any).$queryRaw === 'function') {
          await (tx as any).$queryRaw`SELECT id FROM restock_requests WHERE id = ${requestId} FOR UPDATE`;
        }
        const req = await tx.restockRequest.findUnique({ where: { id: requestId } });
        if (!req) throw new BadRequestException(`Restock request '${requestId}' not found`);
        if (req.status !== 'APPROVED' && req.status !== 'PARTIALLY_RECEIVED') {
          throw new BadRequestException(
            `Cannot receive stock for restock request in status '${req.status}'.`,
          );
        }

        const p = await tx.product.findUnique({
          where: { id: req.productId },
          include: { variants: true },
        });
        if (!p) throw new BadRequestException(`Product '${req.productId}' not found`);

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

        // Apply scalar restock intake ONCE (primary variant) instead of multiplying N× across all variants
        for (let i = 0; i < p.variants.length; i++) {
          const v = p.variants[i];
          await tx.productVariant.update({
            where: { id: v.id },
            data: { defaultBinCode: assignedBin },
          });
          const addAvail = i === 0 ? acceptedQty : 0;
          const addDmg = i === 0 ? damagedQty : 0;
          await tx.inventoryItem.upsert({
            where: {
              variantId_locationId: {
                variantId: v.id,
                locationId: loc.id,
              },
            },
            update: {
              ...(addAvail > 0 ? { quantityAvailable: { increment: addAvail } } : {}),
              ...(addDmg > 0 ? { quantityDamaged: { increment: addDmg } } : {}),
            },
            create: {
              variantId: v.id,
              locationId: loc.id,
              quantityAvailable: addAvail,
              quantityDamaged: addDmg,
              quantityReserved: 0,
            },
          });
        }

        const newReceived = req.receivedQuantity + acceptedQty;
        const totalApproved = req.approvedQuantity || req.requestedQuantity;
        const isComplete = newReceived >= totalApproved;

        const updatedReq = await tx.restockRequest.update({
          where: { id: requestId },
          data: {
            receivedQuantity: newReceived,
            status: isComplete ? 'COMPLETED' : 'PARTIALLY_RECEIVED',
            completedAt: isComplete ? new Date() : null,
          },
        });

        await tx.inventoryTransaction.create({
          data: {
            productId: p.id,
            merchantId: p.merchantId,
            locationId: loc.id,
            transactionType: 'RESTOCK_IN',
            quantity: acceptedQty,
            referenceType: 'RESTOCK_REQUEST',
            referenceId: req.id,
            performedBy: adminId,
            notes: data.receivingNotes || `Restock accepted: ${acceptedQty} pcs into bin ${assignedBin}`,
          },
        });

        return { product: p, request: updatedReq };
      });
    } catch (err: any) {
      throw err;
    }
  }

  async createReturnRequest(productId: string, merchantId: string, data: any) {
    try {
      return await this.prisma.returnRequest.create({
        data: {
          productId,
          merchantId,
          requestedQuantity: data.requestedQuantity,
          returnReason: data.returnReason,
          notes: data.notes,
          status: 'REQUESTED',
        },
      });
    } catch (err: any) {
      throw err;
    }
  }

  async reviewReturnRequest(requestId: string, adminId?: string, action: 'APPROVE' | 'REJECT' = 'APPROVE', approvedQty?: number, reason?: string) {
    try {
      return await this.prisma.returnRequest.update({
        where: { id: requestId },
        data: {
          status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
          approvedQuantity: action === 'APPROVE' ? approvedQty : undefined,
          adminId,
          rejectionReason: reason,
          reviewedAt: new Date(),
        },
      });
    } catch (err: any) {
      throw err;
    }
  }

  async dispatchReturnStock(requestId: string, adminId: string, data: any) {
    try {
      const dispatchQty = Math.round(Number(data?.dispatchedQuantity) || 0);
      if (dispatchQty <= 0) {
        throw new BadRequestException('Dispatched quantity must be greater than zero.');
      }

      return await this.prisma.$transaction(async (tx) => {
        if (typeof (tx as any).$queryRaw === 'function') {
          await (tx as any).$queryRaw`SELECT id FROM return_requests WHERE id = ${requestId} FOR UPDATE`;
        }
        const req = await tx.returnRequest.findUnique({ where: { id: requestId } });
        if (!req) throw new BadRequestException(`Return request '${requestId}' not found`);
        if (req.status !== 'APPROVED' && req.status !== 'PARTIALLY_DISPATCHED') {
          throw new BadRequestException(
            `Cannot dispatch stock for return request in status '${req.status}'.`,
          );
        }

        const p = await tx.product.findUnique({
          where: { id: req.productId },
          include: { variants: { include: { inventoryItems: true } } },
        });
        if (!p) throw new BadRequestException(`Product '${req.productId}' not found`);

        const totalAvailable = p.variants.reduce(
          (sum, v) => sum + v.inventoryItems.reduce((s, it) => s + Math.max(0, it.quantityAvailable || 0), 0),
          0,
        );
        if (totalAvailable < dispatchQty) {
          throw new BadRequestException(
            `Insufficient available warehouse stock to dispatch ${dispatchQty} pcs (only ${totalAvailable} pcs available).`,
          );
        }

        let qtyToDeduct = dispatchQty;
        for (const v of p.variants) {
          for (const it of v.inventoryItems) {
            const canTake = Math.min(it.quantityAvailable, qtyToDeduct);
            if (canTake > 0) {
              await tx.inventoryItem.update({
                where: { id: it.id },
                data: { quantityAvailable: { decrement: canTake } },
              });
              qtyToDeduct -= canTake;
            }
            if (qtyToDeduct <= 0) break;
          }
          if (qtyToDeduct <= 0) break;
        }

        const newDispatched = req.dispatchedQuantity + dispatchQty;
        const totalApproved = req.approvedQuantity || req.requestedQuantity;
        const isComplete = newDispatched >= totalApproved;

        const updatedReq = await tx.returnRequest.update({
          where: { id: requestId },
          data: {
            dispatchedQuantity: newDispatched,
            courierName: data.courierName,
            trackingNumber: data.trackingNumber,
            status: isComplete ? 'DISPATCHED' : 'PARTIALLY_DISPATCHED',
            completedAt: isComplete ? new Date() : null,
          },
        });

        await tx.inventoryTransaction.create({
          data: {
            productId: p.id,
            merchantId: p.merchantId,
            transactionType: 'RETURN_TO_MERCHANT',
            quantity: dispatchQty,
            referenceType: 'RETURN_DISPATCH',
            referenceId: req.id,
            performedBy: adminId,
            notes: data.notes || `Dispatched ${dispatchQty} pcs via ${data.courierName || 'Courier'}`,
          },
        });

        return { product: p, request: updatedReq };
      });
    } catch (err: any) {
      throw err;
    }
  }

  async listRestockRequests(merchantId?: string, status?: string) {
    const where: any = {};
    if (merchantId) where.merchantId = merchantId;
    if (status) where.status = status;
    return this.prisma.restockRequest.findMany({
      where,
      include: { product: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listReturnRequests(merchantId?: string, status?: string) {
    const where: any = {};
    if (merchantId) where.merchantId = merchantId;
    if (status) where.status = status;
    return this.prisma.returnRequest.findMany({
      where,
      include: { product: true },
      orderBy: { createdAt: 'desc' },
    });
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
    const cleanId = productId.trim();
    const strippedSku = cleanId.replace(/^[A-Z0-9]+-\d+-/i, '').trim().toUpperCase();
    const merchantFilter = merchantId?.trim()
      ? {
          OR: [
            { merchantId: merchantId.trim() },
            { merchant: { merchantCode: merchantId.trim().toUpperCase() } },
          ],
        }
      : undefined;

    const skuCandidates = Array.from(
      new Set([cleanId, cleanId.toUpperCase(), strippedSku].filter(Boolean)),
    );

    const product = await this.prisma.product.findFirst({
      where: {
        OR: [
          { id: cleanId },
          merchantFilter
            ? {
                AND: [
                  merchantFilter,
                  { OR: skuCandidates.map((skuVal) => ({ baseSku: skuVal })) },
                ],
              }
            : { OR: skuCandidates.map((skuVal) => ({ baseSku: skuVal })) },
        ],
      },
      include: {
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
          include: { inventoryItems: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!product) {
      throw new BadRequestException(`Product with ID '${productId}' not found.`);
    }

    const dbStatus = ((product as any).status || '').trim().toUpperCase();
    if (product.isSuspended) {
      throw new BadRequestException(`Product '${product.title}' is suspended and cannot be modified.`);
    }
    if (dbStatus === 'REJECTED') {
      throw new BadRequestException(`Rejected product '${product.title}' cannot be modified.`);
    }

    const defaultLocation = await this.productRepo.upsertLocation({
      zone: 'A',
      aisle: '01',
      rack: '01',
      shelf: '01',
      binCode: 'A-01-01',
    });

    const existingVariants = product.variants || [];
    const existingLocationId =
      existingVariants[0]?.inventoryItems?.[0]?.locationId || defaultLocation.id;
    const existingBinCode =
      existingVariants[0]?.defaultBinCode &&
      existingVariants[0].defaultBinCode !== 'Pending Approval' &&
      existingVariants[0].defaultBinCode !== 'Assigned on intake'
        ? existingVariants[0].defaultBinCode
        : existingVariants[0]?.defaultBinCode || 'Pending Approval';

    const existingTotalPhysical = existingVariants.reduce(
      (sum, v) =>
        sum + v.inventoryItems.reduce((s, it) => s + (it.quantityAvailable || 0), 0),
      0,
    );
    const hasApprovedBin = existingVariants.some(
      (v) =>
        v.defaultBinCode &&
        v.defaultBinCode !== 'Pending Approval' &&
        v.defaultBinCode !== 'Assigned on intake',
    );
    const isAcceptedOrStored =
      dbStatus === 'APPROVED' ||
      dbStatus === 'STOCK_STORED' ||
      dbStatus === 'PUBLISHED' ||
      hasApprovedBin ||
      existingTotalPhysical > 0;

    const merchantCode = (product.merchant?.merchantCode || '').trim().toUpperCase();
    if (!merchantCode) {
      throw new BadRequestException('Cannot manage stock: product is missing a valid merchant code.');
    }
    const cleanBaseSku = (product.baseSku || 'SKU').trim().toUpperCase().replace(/\s+/g, '-');
    const basePrice = Number(existingVariants[0]?.price ?? product.sellingPrice ?? 0);
    const baseWholesale = Number(
      existingVariants[0]?.wholesalePrice ?? product.purchasePrice ?? basePrice * 0.75,
    );

    const usedSkus = new Set(existingVariants.map((v) => v.sku.toUpperCase()));

    await this.prisma.$transaction(async (tx) => {
      // 0. Zero-variant product adjustment fallback
      if (
        existingVariants.length === 0 &&
        (payload.adjustments || []).length > 0 &&
        (payload.newVariants || []).length === 0
      ) {
        const adj = payload.adjustments![0];
        const newQty = Math.max(0, Math.round(Number(adj.newQuantity) || 0));
        const stdSku = `${merchantCode}-${cleanBaseSku}-STD`;
        usedSkus.add(stdSku.toUpperCase());

        const createdDefaultVariant = await tx.productVariant.create({
          data: {
            productId: product.id,
            sku: stdSku,
            barcode: `894${Date.now().toString().slice(-8)}00`,
            title: 'Standard',
            price: basePrice,
            wholesalePrice: baseWholesale,
            defaultBinCode: existingBinCode,
            imageUrl: product.imageUrl || undefined,
            attributes: {
              declaredStock: newQty,
              stock: newQty,
            },
          },
        });

        await tx.inventoryItem.create({
          data: {
            variantId: createdDefaultVariant.id,
            locationId: existingLocationId,
            quantityAvailable: isAcceptedOrStored ? newQty : 0,
            quantityReserved: 0,
            quantityDamaged: 0,
          },
        });

        if (newQty > 0 && product.merchantId) {
          await tx.inventoryAuditLog.create({
            data: {
              merchantId: product.merchantId,
              variantId: createdDefaultVariant.id,
              quantityDelta: newQty,
              reason: StockMovementReason.MANUAL_ADJUSTMENT,
              notes: adj.reason || 'Merchant portal stock adjustment',
            },
          });
        }
      }

      // 1. Process adjustments on existing variants
      for (const adj of payload.adjustments || []) {
        const target = this.matchVariantForStockOp(existingVariants, adj);

        if (!target) continue;

        const newQty = Math.max(0, Math.round(Number(adj.newQuantity) || 0));
        const existingAttrs = (target.attributes as Record<string, any>) || {};
        const oldQty = this.computeVariantLiveStock(target, isAcceptedOrStored);

        await tx.productVariant.update({
          where: { id: target.id },
          data: {
            attributes: {
              ...existingAttrs,
              declaredStock: newQty,
              stock: newQty,
            },
          },
        });

        if (isAcceptedOrStored || (target.inventoryItems && target.inventoryItems.length > 0)) {
          const locId = target.inventoryItems?.[0]?.locationId || existingLocationId;
          await tx.inventoryItem.upsert({
            where: {
              variantId_locationId: {
                variantId: target.id,
                locationId: locId,
              },
            },
            update: { quantityAvailable: isAcceptedOrStored ? newQty : 0 },
            create: {
              variantId: target.id,
              locationId: locId,
              quantityAvailable: isAcceptedOrStored ? newQty : 0,
              quantityReserved: 0,
              quantityDamaged: 0,
            },
          });

          // If a variant had multiple bin rows, zero out secondary rows so total across rows equals newQty
          if (target.inventoryItems && target.inventoryItems.length > 1) {
            for (const extraInv of target.inventoryItems.slice(1)) {
              if (extraInv.id && extraInv.locationId !== locId) {
                await tx.inventoryItem.update({
                  where: { id: extraInv.id },
                  data: { quantityAvailable: 0 },
                });
              }
            }
          }
        }

        if (newQty !== oldQty && product.merchantId) {
          await tx.inventoryAuditLog.create({
            data: {
              merchantId: product.merchantId,
              variantId: target.id,
              quantityDelta: newQty - oldQty,
              reason: StockMovementReason.MANUAL_ADJUSTMENT,
              notes: adj.reason || 'Merchant portal variant stock adjustment',
            },
          });
        }
      }

      // 2. Process new variants
      let idxCounter = existingVariants.length;
      for (const nv of payload.newVariants || []) {
        idxCounter += 1;
        const color = (nv.color || '').trim();
        const size = (nv.size || '').trim();
        const qty = Math.max(0, Math.round(Number(nv.stock) || 0));

        // If matching color+size (or color-only / size-only) already exists, update its stock instead of duplicating
        const duplicate = existingVariants.find((v) => {
          const attrs = (v.attributes as Record<string, any>) || {};
          const vColor = (attrs.color || '').trim().toLowerCase();
          const vSize = (attrs.size || attrs.attributeValue || '').trim().toLowerCase();
          if (!color && !size) return false;
          return vColor === color.toLowerCase() && vSize === size.toLowerCase();
        });

        if (duplicate) {
          const existingAttrs = (duplicate.attributes as Record<string, any>) || {};
          const oldPhysical = duplicate.inventoryItems?.[0]?.quantityAvailable ?? 0;
          const oldDeclared = Number(existingAttrs.declaredStock ?? existingAttrs.stock ?? 0);
          const oldQty = oldPhysical > 0 ? oldPhysical : oldDeclared;

          await tx.productVariant.update({
            where: { id: duplicate.id },
            data: {
              attributes: { ...existingAttrs, declaredStock: qty, stock: qty },
            },
          });
          if (isAcceptedOrStored || duplicate.inventoryItems.length > 0) {
            const locId = duplicate.inventoryItems?.[0]?.locationId || existingLocationId;
            await tx.inventoryItem.upsert({
              where: {
                variantId_locationId: { variantId: duplicate.id, locationId: locId },
              },
              update: { quantityAvailable: isAcceptedOrStored ? qty : 0 },
              create: {
                variantId: duplicate.id,
                locationId: locId,
                quantityAvailable: isAcceptedOrStored ? qty : 0,
                quantityReserved: 0,
                quantityDamaged: 0,
              },
            });
          }
          if (qty !== oldQty && product.merchantId) {
            await tx.inventoryAuditLog.create({
              data: {
                merchantId: product.merchantId,
                variantId: duplicate.id,
                quantityDelta: qty - oldQty,
                reason: StockMovementReason.MANUAL_ADJUSTMENT,
                notes: 'Updated existing variant quantity via Merchant Portal Manage Stock',
              },
            });
          }
          continue;
        }

        const rawVarCode =
          nv.variantCode ||
          [color, size].filter(Boolean).join('-') ||
          `V${idxCounter}`;
        const cleanVarCode = rawVarCode
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '-');

        let candidateSku = `${merchantCode}-${cleanBaseSku}-${cleanVarCode}`;
        let suffix = 2;
        while (usedSkus.has(candidateSku.toUpperCase())) {
          candidateSku = `${merchantCode}-${cleanBaseSku}-${cleanVarCode}-${suffix}`;
          suffix += 1;
        }
        usedSkus.add(candidateSku.toUpperCase());

        const title =
          nv.title ||
          [color, size].filter(Boolean).join(' / ') ||
          nv.attributeValue ||
          'Standard';
        const price = nv.price !== undefined && Number(nv.price) > 0 ? Number(nv.price) : basePrice;
        const wholesalePrice =
          nv.wholesalePrice !== undefined && Number(nv.wholesalePrice) > 0
            ? Number(nv.wholesalePrice)
            : baseWholesale;
        const ean13 = `894${Date.now().toString().slice(-8)}${String(idxCounter % 100).padStart(2, '0')}`;

        const createdVariant = await tx.productVariant.create({
          data: {
            productId: product.id,
            sku: candidateSku,
            barcode: ean13,
            title,
            price,
            wholesalePrice,
            defaultBinCode: existingBinCode,
            imageUrl: nv.imageUrl || product.imageUrl || undefined,
            attributes: {
              color: color || undefined,
              hex: nv.hex || '#111827',
              size: size || undefined,
              attributeName: nv.attributeName || undefined,
              attributeValue: nv.attributeValue || undefined,
              imageUrl: nv.imageUrl || undefined,
              declaredStock: qty,
              stock: qty,
            },
          },
        });

        await tx.inventoryItem.create({
          data: {
            variantId: createdVariant.id,
            locationId: existingLocationId,
            quantityAvailable: isAcceptedOrStored ? qty : 0,
            quantityReserved: 0,
            quantityDamaged: 0,
          },
        });

        if (qty > 0 && product.merchantId) {
          await tx.inventoryAuditLog.create({
            data: {
              merchantId: product.merchantId,
              variantId: createdVariant.id,
              quantityDelta: qty,
              reason: StockMovementReason.MANUAL_ADJUSTMENT,
              notes: 'New variant added via Merchant Portal Manage Stock',
            },
          });
        }
      }

      // 3. Refresh allColors & sizes metadata on first variant and promote APPROVED -> STOCK_STORED when physical stock > 0
      const refreshedVariants = await tx.productVariant.findMany({
        where: { productId: product.id },
        include: { inventoryItems: true },
        orderBy: { createdAt: 'asc' },
      });

      if (refreshedVariants.length > 0) {
        const first = refreshedVariants[0];
        const firstAttrs = (first.attributes as Record<string, any>) || {};
        const prevColorMeta = new Map<
          string,
          { id?: string; hex?: string; imageUrl?: string }
        >();
        if (Array.isArray(firstAttrs.allColors)) {
          for (const existingC of firstAttrs.allColors) {
            if (existingC?.name) {
              prevColorMeta.set(String(existingC.name).trim().toLowerCase(), {
                id: existingC.id,
                hex: existingC.hex,
                imageUrl: existingC.imageUrl,
              });
            }
          }
        }

        const colorMap = new Map<
          string,
          { id: string; name: string; hex: string; imageUrl?: string; sizes: string[] }
        >();
        const sizeSet = new Set<string>();

        for (const rv of refreshedVariants) {
          const attrs = (rv.attributes as Record<string, any>) || {};
          const cName = (attrs.color || '').trim();
          const sName = (attrs.size || attrs.attributeValue || '').trim();
          if (sName) sizeSet.add(sName);
          if (cName) {
            const key = cName.toLowerCase();
            const prevMeta = prevColorMeta.get(key);
            if (!colorMap.has(key)) {
              colorMap.set(key, {
                id: prevMeta?.id || `c-${colorMap.size + 1}`,
                name: cName,
                hex: attrs.hex || prevMeta?.hex || '#111827',
                imageUrl: rv.imageUrl || attrs.imageUrl || prevMeta?.imageUrl,
                sizes: sName ? [sName] : [],
              });
            } else {
              const entry = colorMap.get(key)!;
              if (sName && !entry.sizes.includes(sName)) {
                entry.sizes.push(sName);
              }
              if (!entry.imageUrl && (rv.imageUrl || attrs.imageUrl)) {
                entry.imageUrl = rv.imageUrl || attrs.imageUrl;
              }
            }
          }
        }

        const nextAllColors =
          colorMap.size > 0
            ? Array.from(colorMap.values())
            : Array.isArray(firstAttrs.allColors)
            ? firstAttrs.allColors
            : undefined;
        const nextSizes =
          sizeSet.size > 0
            ? Array.from(sizeSet)
            : Array.isArray(firstAttrs.sizes)
            ? firstAttrs.sizes
            : undefined;

        if (nextAllColors || nextSizes) {
          await tx.productVariant.update({
            where: { id: first.id },
            data: {
              attributes: {
                ...firstAttrs,
                ...(nextAllColors ? { allColors: nextAllColors } : {}),
                ...(nextSizes ? { sizes: nextSizes } : {}),
              },
            },
          });
        }

        if (dbStatus === 'APPROVED') {
          const totalPhysical = refreshedVariants.reduce(
            (sum, rv) =>
              sum +
              (rv.inventoryItems || []).reduce(
                (s: number, it: any) => s + (it.quantityAvailable || 0),
                0,
              ),
            0,
          );
          if (totalPhysical > 0) {
            await tx.product.update({
              where: { id: product.id },
              data: {
                status: 'STOCK_STORED',
                lifecycleStatus: 'ACTIVE',
              },
            });
          }
        }
      }
    });

    return this.prisma.product.findUnique({
      where: { id: product.id },
      include: {
        variants: {
          include: { inventoryItems: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  private isProductStocked(product: any): boolean {
    const rawStatus = String(product?.status || product?.lifecycleStatus || '')
      .trim()
      .toUpperCase();
    const variants = product?.variants || [];
    const hasApprovedBin = variants.some(
      (v: any) =>
        v.defaultBinCode &&
        v.defaultBinCode !== 'Pending Approval' &&
        v.defaultBinCode !== 'Assigned on intake',
    );
    const hasPhysicalInventory = variants.some((v: any) =>
      (v.inventoryItems || []).some(
        (it: any) =>
          (Number(it?.quantityAvailable) || 0) > 0 ||
          (Number(it?.quantityReserved) || 0) > 0,
      ),
    );
    return (
      ['IN_STOCK', 'STOCKED', 'STOCK_STORED', 'APPROVED', 'PUBLISHED', 'ACTIVE'].includes(
        rawStatus,
      ) ||
      hasApprovedBin ||
      hasPhysicalInventory
    );
  }

  private computeVariantLiveStock(variant: any, isStocked: boolean): number {
    const invItems = Array.isArray(variant?.inventoryItems) ? variant.inventoryItems : [];
    const phys = invItems.reduce(
      (s: number, it: any) => s + (Number(it?.quantityAvailable) || 0),
      0,
    );
    const resv = invItems.reduce(
      (s: number, it: any) => s + (Number(it?.quantityReserved) || 0),
      0,
    );
    const attrs =
      variant?.attributes && typeof variant.attributes === 'object'
        ? (variant.attributes as Record<string, any>)
        : {};
    const decl = Number(attrs.declaredStock ?? attrs.stock ?? 0);
    const usePhysical = invItems.length > 0 && (isStocked || phys > 0 || resv > 0);
    return usePhysical ? phys : decl;
  }

  private matchVariantForStockOp(
    variants: any[],
    criteria: {
      variantId?: string;
      variantSku?: string;
      color?: string;
      size?: string;
    },
  ): any {
    if (!variants || variants.length === 0) return undefined;

    if (criteria.variantId) {
      const byId = variants.find((v) => v.id === criteria.variantId);
      if (byId) return byId;
    }

    if (criteria.variantSku) {
      const skuUpper = criteria.variantSku.trim().toUpperCase();
      const stripMerchantPrefix = (s: string) =>
        s.replace(/^[A-Z]{2,6}-?\d+-/i, '').trim().toUpperCase();
      const hasMerchantPrefix = (s: string) => /^[A-Z]{2,6}-?\d+-/i.test(s);

      const bySku = variants.find((v) => String(v.sku || '').trim().toUpperCase() === skuUpper);
      if (bySku) return bySku;

      // Match Supplyro SKU against Fulfillio's merchant-prefixed SKU (e.g. MC-107-<supplyroSku>)
      const strippedCriteriaSku = hasMerchantPrefix(skuUpper)
        ? stripMerchantPrefix(skuUpper)
        : '';
      const byPrefixedSku = variants.find((v) => {
        const vSkuUpper = String(v.sku || '').trim().toUpperCase();
        if (!vSkuUpper) return false;
        const strippedVSku = hasMerchantPrefix(vSkuUpper) ? stripMerchantPrefix(vSkuUpper) : '';
        if (strippedVSku && strippedVSku === skuUpper) return true;
        if (strippedCriteriaSku && vSkuUpper === strippedCriteriaSku) return true;
        if (strippedVSku && strippedCriteriaSku && strippedVSku === strippedCriteriaSku) return true;
        return false;
      });
      if (byPrefixedSku) return byPrefixedSku;

      // Unambiguous suffix match (e.g. Fulfillio SKU ends with "-<supplyroSku>")
      if (skuUpper.length >= 2) {
        const suffixMatches = variants.filter((v) => {
          const vSkuUpper = String(v.sku || '').trim().toUpperCase();
          return (
            vSkuUpper.endsWith(`-${skuUpper}`) ||
            (strippedCriteriaSku.length >= 2 && vSkuUpper.endsWith(`-${strippedCriteriaSku}`))
          );
        });
        if (suffixMatches.length === 1) return suffixMatches[0];
      }
    }

    const isGeneric = (s?: string) =>
      ['', 'standard', 'free size', 'free', 'default', 'one size'].includes(
        (s || '').trim().toLowerCase(),
      );

    const getColor = (v: any) => {
      const attrs = (v.attributes as Record<string, any>) || {};
      return String(attrs.color || v.title?.split('/')[0] || '')
        .trim()
        .toLowerCase();
    };
    const getSize = (v: any) => {
      const attrs = (v.attributes as Record<string, any>) || {};
      return String(attrs.size || attrs.attributeValue || v.title?.split('/')[1] || '')
        .trim()
        .toLowerCase();
    };

    const tColor = (criteria.color || '').trim().toLowerCase();
    const tSize = (criteria.size || '').trim().toLowerCase();

    if (tColor && tSize) {
      const exact = variants.find((v) => getColor(v) === tColor && getSize(v) === tSize);
      if (exact) return exact;

      if (isGeneric(tSize)) {
        const genericMatch = variants.find(
          (v) => getColor(v) === tColor && isGeneric(getSize(v)),
        );
        if (genericMatch) return genericMatch;

        const colorOnlyFallback = variants.find((v) => getColor(v) === tColor);
        if (colorOnlyFallback) return colorOnlyFallback;
      } else {
        const genericVariantMatch = variants.find(
          (v) => getColor(v) === tColor && isGeneric(getSize(v)),
        );
        if (genericVariantMatch) return genericVariantMatch;
      }
    }

    if (tColor && !tSize) {
      const byColor = variants.find((v) => getColor(v) === tColor);
      if (byColor) return byColor;
    }

    if (tSize && !tColor) {
      const bySize = variants.find((v) => getSize(v) === tSize);
      if (bySize) return bySize;
    }

    if (!tColor && !tSize && variants.length === 1) {
      return variants[0];
    }

    if (!criteria.variantId && !criteria.variantSku && !tColor && !tSize && variants.length > 0) {
      return variants[0];
    }

    return undefined;
  }

  private buildRecallAdjustmentsForVariants(
    variants: any[],
    isStocked: boolean,
    requestedQty: number,
    reason?: string,
    plannedAdjustments?: any[],
  ): Array<any> {
    const deductByVarId = new Map<string, number>();
    let remaining = Math.max(0, Math.round(Number(requestedQty) || 0));

    // Pass 1: Honor any explicit per-variant planned deductions if present
    if (Array.isArray(plannedAdjustments) && plannedAdjustments.length > 0) {
      for (const adj of plannedAdjustments) {
        if (remaining <= 0) break;
        if (!adj?.variantId) continue;
        const v = variants.find((cand) => cand.id === adj.variantId);
        if (!v) continue;
        const planned = Math.max(
          0,
          (Number(adj.previousQuantity) || 0) - (Number(adj.newQuantity) || 0),
        );
        const avail =
          this.computeVariantLiveStock(v, isStocked) - (deductByVarId.get(v.id) || 0);
        const take = Math.min(avail, planned > 0 ? planned : avail, remaining);
        if (take > 0) {
          deductByVarId.set(v.id, (deductByVarId.get(v.id) || 0) + take);
          remaining -= take;
        }
      }
    }

    // Pass 2: Distribute any remaining recall quantity across stocked variants in order
    for (const v of variants) {
      if (remaining <= 0) break;
      const avail =
        this.computeVariantLiveStock(v, isStocked) - (deductByVarId.get(v.id) || 0);
      const take = Math.min(avail, remaining);
      if (take > 0) {
        deductByVarId.set(v.id, (deductByVarId.get(v.id) || 0) + take);
        remaining -= take;
      }
    }

    const result: Array<any> = [];
    for (const v of variants) {
      const deduct = deductByVarId.get(v.id) || 0;
      if (deduct <= 0) continue;
      const vLive = this.computeVariantLiveStock(v, isStocked);
      const attrs = (v.attributes as Record<string, any>) || {};
      result.push({
        variantId: v.id,
        variantSku: v.sku,
        color: attrs.color || '',
        size: attrs.size || '',
        previousQuantity: vLive,
        newQuantity: Math.max(0, vLive - deduct),
        reason: reason || 'Product recall / return to merchant',
      });
    }
    return result;
  }

  /**
   * Submit a Stock, Variant, Recall/Return, or Inbound Restock request for Admin approval (does NOT mutate live stock).
   */

  async submitStockManageRequest(
    productId: string,
    merchantIdOrCode: string | undefined,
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
      items?: Array<{
        variantId?: string;
        variantSku?: string;
        color?: string;
        size?: string;
        addQuantity: number;
      }>;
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
        addQuantity?: number;
        previousQuantity?: number;
        newQuantity: number;
        reason?: string;
      }>;
      reason?: string;
    },
  ) {
    let resolvedMerchantId = merchantIdOrCode;
    if (merchantIdOrCode && merchantIdOrCode.toUpperCase().startsWith('MC-')) {
      const m = await this.prisma.merchant.findFirst({
        where: { merchantCode: { equals: merchantIdOrCode.toUpperCase(), mode: 'insensitive' } },
      });
      if (m) resolvedMerchantId = m.id;
    }

    const product = await this.prisma.product.findFirst({
      where: {
        OR: [{ id: productId }, { baseSku: productId }],
        ...(resolvedMerchantId ? { merchantId: resolvedMerchantId } : {}),
      },
      include: {
        variants: {
          include: { inventoryItems: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!product) {
      throw new NotFoundException(`Product '${productId}' not found`);
    }

    const isStocked = this.isProductStocked(product);
    const operationType: 'ADJUST' | 'RESTOCK' | 'RETURN' = payload.operationType || 'ADJUST';

    const originalVariants = product.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      title: v.title,
      color: (v.attributes as any)?.color || '',
      size: (v.attributes as any)?.size || '',
      stock: this.computeVariantLiveStock(v, isStocked),
    }));
    const originalTotalStock = originalVariants.reduce((s, v) => s + v.stock, 0);

    const newVariants = payload.newVariants || [];
    const cleanExternalRef = payload.externalRef?.trim() || undefined;
    let matchedVariant: any = undefined;
    let resolvedRequestedQty: number | undefined = payload.requestedQty;
    let resolvedScope: 'VARIANT' | 'ALL_VARIANTS' | undefined = payload.scope;
    let adjustments: Array<any>;

    const hasRestockItems =
      operationType === 'RESTOCK' && Array.isArray(payload.items) && payload.items.length > 0;
    const hasMultiVariantRestockAdjustments =
      operationType === 'RESTOCK' &&
      !hasRestockItems &&
      Array.isArray(payload.adjustments) &&
      payload.adjustments.length > 0 &&
      (payload.adjustments.length > 1 ||
        payload.adjustments.some((a) => Number(a?.addQuantity) > 0));

    if (hasRestockItems) {
      const aggregated = new Map<string, any>();
      let fallbackIdx = 0;

      for (const item of payload.items!) {
        const addQty = Math.round(Number(item?.addQuantity) || 0);
        if (addQty <= 0) {
          throw new BadRequestException('Each restock item addQuantity must be greater than 0.');
        }

        const matched =
          this.matchVariantForStockOp(product.variants, {
            variantId: item.variantId,
            variantSku: item.variantSku,
            color: item.color,
            size: item.size,
          }) || (product.variants.length === 1 ? product.variants[0] : undefined);

        if (!matched && product.variants.length > 1) {
          const desc =
            item.variantSku ||
            [item.color, item.size].filter(Boolean).join(' / ') ||
            item.variantId ||
            'unknown';
          throw new BadRequestException(
            `Variant not found on product '${product.baseSku}' for restock item '${desc}'.`,
          );
        }

        const matchedAttrs = (matched?.attributes as Record<string, any>) || {};
        const prevQty = matched
          ? this.computeVariantLiveStock(matched, isStocked)
          : originalTotalStock;
        const key = matched?.id || `__unmatched_${fallbackIdx++}`;
        const existingEntry = aggregated.get(key);

        if (existingEntry) {
          existingEntry.addQuantity += addQty;
          existingEntry.newQuantity = existingEntry.previousQuantity + existingEntry.addQuantity;
        } else {
          aggregated.set(key, {
            variantId: matched?.id || item.variantId,
            variantSku: matched?.sku || item.variantSku,
            color: item.color || matchedAttrs.color || '',
            size: item.size || matchedAttrs.size || '',
            addQuantity: addQty,
            previousQuantity: prevQty,
            newQuantity: prevQty + addQty,
            reason: payload.reason || payload.note || 'Inbound restock request',
          });
        }
      }

      adjustments = Array.from(aggregated.values());
      const computedTotal = adjustments.reduce((sum, a) => sum + Number(a.addQuantity || 0), 0);
      if (computedTotal <= 0) {
        throw new BadRequestException('Restock quantity must be greater than 0.');
      }
      resolvedRequestedQty = computedTotal;
      if (adjustments.length === 1 && adjustments[0]?.variantId) {
        matchedVariant = product.variants.find((v) => v.id === adjustments[0].variantId);
      }
    } else if (hasMultiVariantRestockAdjustments) {
      const aggregated = new Map<string, any>();
      let fallbackIdx = 0;

      for (const adj of payload.adjustments!) {
        const matched =
          this.matchVariantForStockOp(product.variants, adj) ||
          (product.variants.length === 1 ? product.variants[0] : undefined);
        const matchedAttrs = (matched?.attributes as Record<string, any>) || {};
        const prevQty = matched
          ? this.computeVariantLiveStock(matched, isStocked)
          : Number(adj.previousQuantity ?? originalTotalStock);
        const explicitAdd = Math.round(Number(adj.addQuantity) || 0);
        const derivedAdd = Math.max(0, Math.round(Number(adj.newQuantity) || 0) - prevQty);
        const addQty = explicitAdd > 0 ? explicitAdd : derivedAdd;
        if (addQty <= 0) continue;

        const key = matched?.id || `__unmatched_${fallbackIdx++}`;
        const existingEntry = aggregated.get(key);
        if (existingEntry) {
          existingEntry.addQuantity += addQty;
          existingEntry.newQuantity = existingEntry.previousQuantity + existingEntry.addQuantity;
        } else {
          aggregated.set(key, {
            variantId: matched?.id || adj.variantId,
            variantSku: matched?.sku || adj.variantSku,
            color: adj.color || matchedAttrs.color || '',
            size: adj.size || matchedAttrs.size || '',
            addQuantity: addQty,
            previousQuantity: prevQty,
            newQuantity: prevQty + addQty,
            reason: adj.reason || payload.reason || payload.note || 'Inbound restock request',
          });
        }
      }

      adjustments = Array.from(aggregated.values());
      const computedTotal = adjustments.reduce((sum, a) => sum + Number(a.addQuantity || 0), 0);
      const requestedQty = Math.round(Number(payload.requestedQty) || 0) || computedTotal;
      if (requestedQty <= 0 || adjustments.length === 0) {
        throw new BadRequestException('Restock quantity must be greater than 0.');
      }
      resolvedRequestedQty = computedTotal > 0 ? computedTotal : requestedQty;
      if (adjustments.length === 1 && adjustments[0]?.variantId) {
        matchedVariant = product.variants.find((v) => v.id === adjustments[0].variantId);
      }
    } else if (operationType === 'RETURN' || operationType === 'RESTOCK') {
      const requestedQty = Math.round(Number(payload.requestedQty) || 0);
      if (requestedQty <= 0) {
        throw new BadRequestException(
          `${operationType === 'RETURN' ? 'Recall' : 'Restock'} quantity must be greater than 0.`,
        );
      }
      resolvedRequestedQty = requestedQty;

      if (payload.scope !== 'ALL_VARIANTS') {
        matchedVariant = this.matchVariantForStockOp(product.variants, {
          variantId: payload.variantId,
          variantSku: payload.variantSku,
          color: payload.color,
          size: payload.size,
        });
      }

      if (
        operationType === 'RETURN' &&
        (payload.scope === 'ALL_VARIANTS' ||
          (!payload.variantId && !matchedVariant && product.variants.length > 0))
      ) {
        resolvedScope = 'ALL_VARIANTS';
        if (requestedQty > originalTotalStock) {
          throw new BadRequestException(
            `Cannot recall ${requestedQty} units: only ${originalTotalStock} units available in warehouse.`,
          );
        }
        adjustments =
          payload.adjustments && payload.adjustments.length > 0
            ? payload.adjustments
            : this.buildRecallAdjustmentsForVariants(
                product.variants,
                isStocked,
                requestedQty,
                payload.reason || payload.note,
              );
      } else {
        if (
          operationType === 'RETURN' &&
          payload.variantId &&
          !matchedVariant &&
          product.variants.length > 0
        ) {
          throw new BadRequestException('Selected variant not found for recall.');
        }

        const targetCurrentQty = matchedVariant
          ? this.computeVariantLiveStock(matchedVariant, isStocked)
          : originalTotalStock;

        if (operationType === 'RETURN' && requestedQty > targetCurrentQty) {
          throw new BadRequestException(
            `Cannot recall ${requestedQty} units: only ${targetCurrentQty} units available in warehouse.`,
          );
        }

        if (payload.adjustments && payload.adjustments.length > 0) {
          adjustments = payload.adjustments;
        } else {
          const matchedAttrs = (matchedVariant?.attributes as Record<string, any>) || {};
          adjustments = [
            {
              variantId: matchedVariant?.id,
              variantSku: matchedVariant?.sku || payload.variantSku,
              color: payload.color || matchedAttrs.color || '',
              size: payload.size || matchedAttrs.size || '',
              ...(operationType === 'RESTOCK' ? { addQuantity: requestedQty } : {}),
              previousQuantity: targetCurrentQty,
              newQuantity:
                operationType === 'RETURN'
                  ? Math.max(0, targetCurrentQty - requestedQty)
                  : targetCurrentQty + requestedQty,
              reason:
                payload.reason ||
                payload.note ||
                (operationType === 'RETURN'
                  ? 'Product recall / return to merchant'
                  : 'Inbound restock request'),
            },
          ];
        }
      }
    } else {
      adjustments = (payload.adjustments || []).map((adj) => {
        const matched = this.matchVariantForStockOp(product.variants, adj);
        const currentQty = matched
          ? this.computeVariantLiveStock(matched, isStocked)
          : originalTotalStock;
        return {
          ...adj,
          previousQuantity: adj.previousQuantity ?? currentQty,
        };
      });
    }

    const reasonText =
      payload.reason ||
      payload.note ||
      (operationType === 'RETURN'
        ? 'Product recall / return to merchant'
        : operationType === 'RESTOCK'
        ? 'Inbound restock request'
        : 'Stock & variant manage request');

    const created = await this.prisma.productEditRequest.create({
      data: {
        productId: product.id,
        merchantId: product.merchantId,
        requestType: 'REVISION_APPROVAL',
        status: 'PENDING',
        reason: reasonText,
        requestedChanges: {
          kind: 'STOCK_MANAGE',
          operationType,
          ...(cleanExternalRef ? { externalRef: cleanExternalRef } : {}),
          ...(resolvedScope ? { scope: resolvedScope } : {}),
          ...(resolvedRequestedQty !== undefined ? { requestedQty: resolvedRequestedQty } : {}),
          ...(resolvedScope !== 'ALL_VARIANTS' && (matchedVariant?.id || payload.variantId)
            ? { variantId: matchedVariant?.id || payload.variantId }
            : {}),
          ...(matchedVariant?.sku || payload.variantSku
            ? { variantSku: matchedVariant?.sku || payload.variantSku }
            : {}),
          ...(resolvedScope !== 'ALL_VARIANTS' && payload.color ? { color: payload.color } : {}),
          ...(resolvedScope !== 'ALL_VARIANTS' && payload.size ? { size: payload.size } : {}),
          ...(payload.destination ? { destination: payload.destination } : {}),
          ...(payload.carrier ? { carrier: payload.carrier } : {}),
          ...(payload.trackingRef ? { trackingRef: payload.trackingRef } : {}),
          ...(payload.note ? { note: payload.note } : {}),
          newVariants,
          adjustments,
          reason: payload.reason || payload.note || '',
        } as any,
        originalSnapshot: {
          totalStock: originalTotalStock,
          variants: originalVariants,
        } as any,
        proposedSnapshot: {
          operationType,
          ...(cleanExternalRef ? { externalRef: cleanExternalRef } : {}),
          ...(resolvedScope ? { scope: resolvedScope } : {}),
          ...(resolvedRequestedQty !== undefined ? { requestedQty: resolvedRequestedQty } : {}),
          newVariantsCount: newVariants.length,
          adjustmentsCount: adjustments.length,
        } as any,
      },
      include: {
        product: {
          include: {
            merchant: { select: { id: true, merchantCode: true, businessName: true } },
          },
        },
      },
    });

    return {
      ...created,
      externalRef: cleanExternalRef ?? null,
    };
  }

  /**
   * List Stock & Variant manage requests (for Merchant or Admin).
   */

  async listStockManageRequests(merchantIdOrCode?: string, status?: string) {
    let resolvedMerchantId = merchantIdOrCode;
    if (merchantIdOrCode && merchantIdOrCode.toUpperCase().startsWith('MC-')) {
      const m = await this.prisma.merchant.findFirst({
        where: { merchantCode: { equals: merchantIdOrCode.toUpperCase(), mode: 'insensitive' } },
      });
      if (m) resolvedMerchantId = m.id;
    }

    const where: any = {
      requestedChanges: {
        path: ['kind'],
        equals: 'STOCK_MANAGE',
      },
    };
    if (resolvedMerchantId) where.merchantId = resolvedMerchantId;
    if (status) where.status = status;

    const records = await this.prisma.productEditRequest.findMany({
      where,
      include: {
        product: {
          include: {
            merchant: { select: { id: true, merchantCode: true, businessName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Never mutate physical stock inside a GET read handler
    return records.map((r) => ({
      ...r,
      externalRef: ((r.requestedChanges as Record<string, any>) || {}).externalRef ?? null,
    }));
  }

  /**
   * Admin: Approve or Reject a pending Stock, Variant, Recall/Return, or Restock request.
   */
  private readonly inFlightReviewIds = new Set<string>();

  async reviewStockManageRequest(
    requestId: string,
    adminId: string,
    action: 'APPROVE' | 'REJECT',
    rejectionReason?: string,
  ) {
    if (this.inFlightReviewIds.has(requestId)) {
      throw new BadRequestException(`Request '${requestId}' is already being reviewed.`);
    }
    this.inFlightReviewIds.add(requestId);
    try {
      return await this.executeReviewStockManageRequest(requestId, adminId, action, rejectionReason);
    } finally {
      this.inFlightReviewIds.delete(requestId);
    }
  }

  private async executeReviewStockManageRequest(
    requestId: string,
    adminId: string,
    action: 'APPROVE' | 'REJECT',
    rejectionReason?: string,
  ) {
    const reqRecord = await this.prisma.productEditRequest.findUnique({
      where: { id: requestId },
    });

    if (!reqRecord) {
      throw new NotFoundException(`Stock manage request '${requestId}' not found`);
    }

    if (reqRecord.status !== 'PENDING') {
      throw new BadRequestException(`Request is already ${reqRecord.status}`);
    }

    // Atomically claim PENDING -> PROCESSING in DB when supported to block multi-instance double-approval races
    if (typeof (this.prisma.productEditRequest as any)?.updateMany === 'function') {
      const claim = await (this.prisma.productEditRequest as any).updateMany({
        where: { id: requestId, status: 'PENDING' },
        data: { status: 'PROCESSING' },
      });
      if (claim?.count === 0) {
        throw new BadRequestException(`Request '${requestId}' has already been processed.`);
      }
    }

    try {
      return await this.applyStockManageReviewAction(reqRecord, requestId, adminId, action, rejectionReason);
    } catch (err) {
      if (typeof (this.prisma.productEditRequest as any)?.updateMany === 'function') {
        await (this.prisma.productEditRequest as any)
          .updateMany({
            where: { id: requestId, status: 'PROCESSING' },
            data: { status: 'PENDING' },
          })
          .catch(() => {});
      }
      throw err;
    }
  }

  private async applyStockManageReviewAction(
    reqRecord: any,
    requestId: string,
    adminId: string,
    action: 'APPROVE' | 'REJECT',
    rejectionReason?: string,
  ) {

    const changes = (reqRecord.requestedChanges as Record<string, any>) || {};
    if (action === 'APPROVE') {
      const opType: 'ADJUST' | 'RESTOCK' | 'RETURN' = changes.operationType || 'ADJUST';
      let updatedProduct: any;
      let updatedRequestedChanges = changes;

      if (opType === 'RETURN' || opType === 'RESTOCK') {
        const liveProduct = await this.prisma.product.findFirst({
          where: { id: reqRecord.productId },
          include: {
            variants: {
              include: { inventoryItems: true },
              orderBy: { createdAt: 'asc' },
            },
          },
        });

        if (!liveProduct) {
          throw new NotFoundException(`Product '${reqRecord.productId}' not found`);
        }

        const isStocked = this.isProductStocked(liveProduct);
        const variants = liveProduct.variants || [];
        const rawAdjustments = Array.isArray(changes.adjustments) ? changes.adjustments : [];
        const firstAdj = rawAdjustments[0];
        let matched =
          changes.scope !== 'ALL_VARIANTS'
            ? this.matchVariantForStockOp(variants, {
                variantId: changes.variantId || firstAdj?.variantId,
                variantSku: changes.variantSku || firstAdj?.variantSku,
                color: changes.color || firstAdj?.color,
                size: changes.size || firstAdj?.size,
              })
            : undefined;

        if (opType === 'RESTOCK' && !matched && variants.length > 0) {
          matched = variants[0];
        }

        const totalLiveStock = variants.reduce(
          (s: number, v: any) => s + this.computeVariantLiveStock(v, isStocked),
          0,
        );

        const isMultiVariantRecall =
          opType === 'RETURN' &&
          (changes.scope === 'ALL_VARIANTS' ||
            rawAdjustments.length > 1 ||
            (!matched && variants.length > 0));

        const hasPerVariantRestockAdjustments =
          opType === 'RESTOCK' &&
          rawAdjustments.length > 0 &&
          (rawAdjustments.length > 1 ||
            rawAdjustments.some((a: any) => Number(a?.addQuantity) > 0));

        let liveAdjustments: Array<any>;
        let resolvedScope: 'VARIANT' | 'ALL_VARIANTS' | undefined = changes.scope;
        let opQty = 0;

        if (hasPerVariantRestockAdjustments) {
          const aggregated = new Map<string, any>();
          let fallbackIdx = 0;

          for (const adj of rawAdjustments) {
            const explicitAdd = Math.round(Number(adj?.addQuantity) || 0);
            const diffAdd = Math.max(
              0,
              Math.round((Number(adj?.newQuantity) || 0) - (Number(adj?.previousQuantity) || 0)),
            );
            const delta = explicitAdd > 0 ? explicitAdd : diffAdd;
            if (delta <= 0) continue;

            const adjMatched =
              this.matchVariantForStockOp(variants, {
                variantId: adj?.variantId,
                variantSku: adj?.variantSku,
                color: adj?.color,
                size: adj?.size,
              }) ||
              (variants.length === 1
                ? variants[0]
                : rawAdjustments.length === 1 && variants.length > 0
                ? variants[0]
                : undefined);

            if (!adjMatched && variants.length > 1) {
              const desc =
                adj?.variantSku ||
                [adj?.color, adj?.size].filter(Boolean).join(' / ') ||
                adj?.variantId ||
                'unknown';
              throw new BadRequestException(
                `Variant '${desc}' no longer exists on product for restock approval.`,
              );
            }

            const liveQty = adjMatched
              ? this.computeVariantLiveStock(adjMatched, isStocked)
              : totalLiveStock;
            const matchedAttrs = (adjMatched?.attributes as Record<string, any>) || {};
            const key = adjMatched?.id || `__default_${fallbackIdx++}`;
            const existing = aggregated.get(key);

            if (existing) {
              existing.addQuantity += delta;
              existing.newQuantity = existing.previousQuantity + existing.addQuantity;
            } else {
              aggregated.set(key, {
                ...adj,
                variantId: adjMatched?.id || adj?.variantId,
                variantSku: adjMatched?.sku || adj?.variantSku,
                color: adj?.color || matchedAttrs.color || '',
                size: adj?.size || matchedAttrs.size || '',
                addQuantity: delta,
                previousQuantity: liveQty,
                newQuantity: liveQty + delta,
                reason: adj?.reason || changes.reason || changes.note,
              });
            }
          }

          liveAdjustments = Array.from(aggregated.values());
          opQty = liveAdjustments.reduce((sum, a) => sum + Number(a.addQuantity || 0), 0);
          if (opQty <= 0) {
            throw new BadRequestException('Invalid request quantity for approval.');
          }
        } else {
          opQty = Math.round(
            Number(changes.requestedQty) ||
              Math.abs(
                (Number(firstAdj?.newQuantity) || 0) -
                  (Number(firstAdj?.previousQuantity) || 0),
              ),
          );

          if (opQty <= 0) {
            throw new BadRequestException('Invalid request quantity for approval.');
          }

          if (isMultiVariantRecall) {
            resolvedScope = 'ALL_VARIANTS';
            if (totalLiveStock < opQty) {
              throw new BadRequestException(
                `Insufficient live warehouse stock to approve recall: requested ${opQty} pcs, currently available ${totalLiveStock} pcs.`,
              );
            }
            liveAdjustments = this.buildRecallAdjustmentsForVariants(
              variants,
              isStocked,
              opQty,
              changes.reason || changes.note,
              changes.adjustments,
            );
          } else {
            const liveQty = matched
              ? this.computeVariantLiveStock(matched, isStocked)
              : totalLiveStock;
            if (opType === 'RETURN' && liveQty < opQty) {
              throw new BadRequestException(
                `Insufficient live warehouse stock to approve recall: requested ${opQty} pcs, currently available ${liveQty} pcs.`,
              );
            }
            const matchedAttrs = (matched?.attributes as Record<string, any>) || {};
            liveAdjustments = [
              {
                ...(firstAdj || {}),
                variantId: matched?.id || changes.variantId,
                variantSku: matched?.sku || changes.variantSku,
                color: changes.color || matchedAttrs.color || firstAdj?.color || '',
                size: changes.size || matchedAttrs.size || firstAdj?.size || '',
                ...(opType === 'RESTOCK' ? { addQuantity: opQty } : {}),
                previousQuantity: liveQty,
                newQuantity: opType === 'RETURN' ? liveQty - opQty : liveQty + opQty,
                reason: changes.reason || changes.note,
              },
            ];
          }
        }

        updatedProduct = await this.manageProductStock(
          reqRecord.productId,
          reqRecord.merchantId,
          {
            newVariants: [],
            adjustments: liveAdjustments,
          },
        );

        const gatePassNo =
          opType === 'RETURN'
            ? changes.gatePassNo ||
              `GP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
            : undefined;

        if (typeof (this.prisma as any).inventoryTransaction?.create === 'function') {
          await (this.prisma as any).inventoryTransaction.create({
            data: {
              productId: reqRecord.productId,
              merchantId: reqRecord.merchantId,
              transactionType: opType === 'RETURN' ? 'RETURN_TO_MERCHANT' : 'RESTOCK_IN',
              quantity: opQty,
              referenceType: opType === 'RETURN' ? 'STOCK_RECALL' : 'RESTOCK_REQUEST',
              referenceId: requestId,
              performedBy: adminId,
              notes:
                opType === 'RETURN'
                  ? `Stock recall approved. Gate Pass ${gatePassNo}. Destination: ${
                      changes.destination || 'Merchant Outlet'
                    }.`
                  : `Inbound restock approved (+${opQty} pcs).${
                      changes.externalRef ? ` Ref: ${changes.externalRef}.` : ''
                    } Carrier: ${changes.carrier || 'N/A'}${
                      changes.trackingRef ? ` (${changes.trackingRef})` : ''
                    }.`,
            },
          });
        }

        updatedRequestedChanges = {
          ...changes,
          ...(opType === 'RESTOCK' ? { requestedQty: opQty } : {}),
          ...(resolvedScope ? { scope: resolvedScope } : {}),
          ...(gatePassNo ? { gatePassNo } : {}),
          adjustments: liveAdjustments,
          reconciledApplied: true,
        };
      } else {
        updatedProduct = await this.manageProductStock(
          reqRecord.productId,
          reqRecord.merchantId,
          {
            newVariants: changes.newVariants || [],
            adjustments: changes.adjustments || [],
          },
        );
      }

      const updatedRequest = await this.prisma.productEditRequest.update({
        where: { id: requestId },
        data: {
          status: 'APPROVED',
          adminId,
          reviewedAt: new Date(),
          rejectionReason: null,
          ...(opType === 'RETURN' || opType === 'RESTOCK'
            ? { requestedChanges: updatedRequestedChanges as any }
            : {}),
        },
        include: {
          product: {
            include: {
              merchant: { select: { id: true, merchantCode: true, businessName: true } },
            },
          },
        },
      });

      return { request: updatedRequest, product: updatedProduct };
    }

    const rejectedRequest = await this.prisma.productEditRequest.update({
      where: { id: requestId },
      data: {
        status: 'REJECTED',
        adminId,
        rejectionReason: rejectionReason?.trim() || 'Rejected by Admin',
        reviewedAt: new Date(),
      },
      include: {
        product: {
          include: {
            merchant: { select: { id: true, merchantCode: true, businessName: true } },
          },
        },
      },
    });

    return { request: rejectedRequest };
  }

  async cancelStockManageRequest(requestId: string, merchantIdOrCode?: string) {
    let resolvedMerchantId = merchantIdOrCode;
    if (merchantIdOrCode && merchantIdOrCode.toUpperCase().startsWith('MC-')) {
      const m = await this.prisma.merchant.findFirst({
        where: { merchantCode: { equals: merchantIdOrCode.toUpperCase(), mode: 'insensitive' } },
      });
      if (m) resolvedMerchantId = m.id;
    }

    const existing = await this.prisma.productEditRequest.findUnique({
      where: { id: requestId },
    });

    if (!existing) {
      throw new NotFoundException(`Stock manage request '${requestId}' not found`);
    }

    if (resolvedMerchantId && existing.merchantId !== resolvedMerchantId) {
      throw new BadRequestException('Unauthorized to cancel another merchant stock request');
    }

    if (existing.status !== 'PENDING') {
      throw new BadRequestException(
        `Only PENDING requests can be cancelled (current status: ${existing.status})`,
      );
    }

    await this.prisma.productEditRequest.delete({
      where: { id: requestId },
    });

    return { ok: true, id: requestId };
  }
}
