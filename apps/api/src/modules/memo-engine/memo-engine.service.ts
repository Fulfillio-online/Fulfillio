import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MemoEngineRepository } from './memo-engine.repository';
import { MemoTemplateLayout, MemoPaperSize } from '@fulfillio/contracts';
import { assertSafeWebOrMediaUrl } from '../../common/utils/url-safety.util';

const MAX_MEMO_LOGO_BYTES = 2 * 1024 * 1024;

@Injectable()
export class MemoEngineService {
  constructor(private readonly memoRepo: MemoEngineRepository) {}

  private detectRasterImageMime(
    buffer: Buffer,
  ): 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' | null {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return 'image/png';
    }

    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return 'image/jpeg';
    }

    // GIF: GIF87a or GIF89a
    const gifHeader = buffer.subarray(0, 6).toString('ascii');
    if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') {
      return 'image/gif';
    }

    // WEBP: RIFF....WEBP
    if (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'image/webp';
    }

    return null;
  }

  private sanitizeLogoInput(raw: string, fieldName: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    return assertSafeWebOrMediaUrl(trimmed, fieldName, {
      allowDataImage: true,
      allowDataPdf: false,
      allowRelativeUploads: true,
    });
  }

  private sanitizeLayout(
    layout: MemoTemplateLayout | Record<string, any> | undefined,
    topLevelLogoUrl?: string,
    topLevelNote?: string,
  ) {
    const layoutCopy: any = layout && typeof layout === 'object' ? { ...layout } : {};
    if (layoutCopy.header && typeof layoutCopy.header === 'object') {
      layoutCopy.header = { ...layoutCopy.header };
    }
    if (layoutCopy.footer && typeof layoutCopy.footer === 'object') {
      layoutCopy.footer = { ...layoutCopy.footer };
    }

    const hasTopLevelLogo = typeof topLevelLogoUrl === 'string';
    const hasLayoutLogo = typeof layoutCopy.logoUrl === 'string';
    const hasHeaderLogo =
      Boolean(layoutCopy.header) && typeof layoutCopy.header.logoUrl === 'string';

    const sanitizedTop = hasTopLevelLogo
      ? this.sanitizeLogoInput(topLevelLogoUrl as string, 'logoUrl')
      : undefined;
    const sanitizedLayout = hasLayoutLogo
      ? this.sanitizeLogoInput(layoutCopy.logoUrl, 'layout.logoUrl')
      : undefined;
    const sanitizedHeader = hasHeaderLogo
      ? this.sanitizeLogoInput(layoutCopy.header.logoUrl, 'layout.header.logoUrl')
      : undefined;

    if (hasHeaderLogo || hasLayoutLogo || hasTopLevelLogo) {
      const resolvedLogo =
        (hasHeaderLogo ? sanitizedHeader : undefined) ??
        (hasLayoutLogo ? sanitizedLayout : undefined) ??
        sanitizedTop ??
        '';

      layoutCopy.logoUrl = resolvedLogo;
      layoutCopy.header = {
        ...(layoutCopy.header && typeof layoutCopy.header === 'object' ? layoutCopy.header : {}),
        logoUrl: resolvedLogo,
      };
      if (layoutCopy.header.showLogo === undefined) {
        layoutCopy.header.showLogo = Boolean(resolvedLogo);
      }
    }

    const hasTopNote = typeof topLevelNote === 'string';
    const hasLayoutNote = typeof layoutCopy.note === 'string';
    const hasLayoutFooterNote = typeof layoutCopy.footerNote === 'string';
    const hasFooterNote =
      Boolean(layoutCopy.footer) && typeof layoutCopy.footer.note === 'string';
    const hasFooterTerms =
      Boolean(layoutCopy.footer) && typeof layoutCopy.footer.terms === 'string';
    const hasFooterThankYou =
      Boolean(layoutCopy.footer) && typeof layoutCopy.footer.thankYouMessage === 'string';

    const rawFooterNote = layoutCopy.footerNote;
    delete layoutCopy.footerNote;

    if (hasLayoutNote || hasLayoutFooterNote || hasFooterNote || hasTopNote) {
      const resolvedNote = hasLayoutNote
        ? layoutCopy.note.trim()
        : hasLayoutFooterNote
          ? rawFooterNote.trim()
          : hasFooterNote
            ? layoutCopy.footer.note.trim()
            : (topLevelNote as string).trim();

      layoutCopy.note = resolvedNote;
      layoutCopy.footer = {
        ...(layoutCopy.footer && typeof layoutCopy.footer === 'object' ? layoutCopy.footer : {}),
        note: resolvedNote,
      };

      if (resolvedNote === '') {
        if (!hasFooterThankYou || !layoutCopy.footer.thankYouMessage.trim()) {
          layoutCopy.footer.thankYouMessage = '';
        }
        if (!hasFooterTerms || !layoutCopy.footer.terms.trim()) {
          layoutCopy.footer.terms = '';
        }
      } else {
        if (!hasFooterThankYou) {
          layoutCopy.footer.thankYouMessage = resolvedNote;
        }
      }
    } else if (hasFooterTerms || hasFooterThankYou) {
      if (hasFooterTerms) {
        layoutCopy.footer.terms = layoutCopy.footer.terms.trim();
      }
      if (hasFooterThankYou) {
        layoutCopy.footer.thankYouMessage = layoutCopy.footer.thankYouMessage.trim();
      }
      const derivedNote =
        (hasFooterTerms && layoutCopy.footer.terms) ||
        (hasFooterThankYou && layoutCopy.footer.thankYouMessage) ||
        '';
      layoutCopy.note = derivedNote;
      layoutCopy.footer.note = derivedNote;
    }

    return layoutCopy;
  }

  private mergeLayouts(existingLayout: any, incomingLayout: any) {
    const base: Record<string, any> =
      existingLayout && typeof existingLayout === 'object' ? { ...existingLayout } : {};
    const patch: Record<string, any> =
      incomingLayout && typeof incomingLayout === 'object' ? incomingLayout : {};

    const merged: Record<string, any> = { ...base };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      if (
        (key === 'header' || key === 'fields' || key === 'footer') &&
        value &&
        typeof value === 'object'
      ) {
        const existingSection =
          base[key] && typeof base[key] === 'object' ? { ...base[key] } : {};
        const nextSection: Record<string, any> = { ...existingSection };
        for (const [subKey, subVal] of Object.entries(value)) {
          if (subVal !== undefined) {
            nextSection[subKey] = subVal;
          }
        }
        merged[key] = nextSection;
      } else {
        merged[key] = value;
      }
    }
    return merged as MemoTemplateLayout;
  }

  /**
   * Create a custom memo design with a unique Memo Code
   */
  async createTemplate(
    merchantIdOrCode: string,
    data: {
      memoCode?: string;
      name: string;
      isDefault?: boolean;
      logoUrl?: string;
      note?: string;
      footerNote?: string;
      layout?: MemoTemplateLayout;
    },
  ) {
    const layoutCopy = this.sanitizeLayout(
      data.layout,
      data.logoUrl,
      data.note ?? data.footerNote,
    );

    const merchantId =
      (await this.memoRepo.resolveMerchantId(merchantIdOrCode)) || merchantIdOrCode;
    const memoCode = data.memoCode?.trim() || `MEMO-${Math.floor(100000 + Math.random() * 900000)}`;
    const existing = await this.memoRepo.findByCode(merchantId, memoCode);

    if (existing) {
      throw new ConflictException(`Memo Code '${memoCode}' already exists for this merchant.`);
    }

    if (data.isDefault) {
      await this.memoRepo.unsetDefault(merchantId);
    }

    return this.memoRepo.create({
      merchantId,
      memoCode,
      name: data.name,
      isDefault: data.isDefault ?? false,
      layout: layoutCopy,
    });
  }

  /**
   * Update an existing memo template owned by merchant (memoCode remains immutable)
   */
  async updateTemplate(
    merchantIdOrCode: string,
    id: string,
    data: {
      name?: string;
      isDefault?: boolean;
      logoUrl?: string;
      note?: string;
      footerNote?: string;
      layout?: MemoTemplateLayout;
    },
  ) {
    const merchantId =
      (await this.memoRepo.resolveMerchantId(merchantIdOrCode)) || merchantIdOrCode;
    const existing = await this.memoRepo.findByIdForMerchant(merchantId, id);
    if (!existing) {
      throw new NotFoundException(`Memo template '${id}' not found.`);
    }

    let trimmedName: string | undefined;
    if (data.name !== undefined) {
      trimmedName = data.name.trim();
      if (!trimmedName) {
        throw new BadRequestException('Memo template name cannot be empty.');
      }
    }

    let mergedLayout: MemoTemplateLayout | undefined;
    if (
      data.layout !== undefined ||
      data.logoUrl !== undefined ||
      data.note !== undefined ||
      data.footerNote !== undefined
    ) {
      const sanitizedIncoming = this.sanitizeLayout(
        data.layout,
        data.logoUrl,
        data.note ?? data.footerNote,
      );
      mergedLayout = this.mergeLayouts(existing.layout, sanitizedIncoming);
    }

    return this.memoRepo.updateById(merchantId, id, {
      name: trimmedName,
      isDefault: data.isDefault,
      layout: mergedLayout,
    });
  }

  /**
   * Upload or attach a logo image (multipart binary or URL/base64) to an existing memo template
   */
  async uploadTemplateLogo(
    merchantIdOrCode: string,
    id: string,
    input: {
      file?: { buffer?: Buffer; mimetype?: string; originalname?: string; size?: number };
      logoUrl?: string;
      base64Data?: string;
    },
  ) {
    const merchantId =
      (await this.memoRepo.resolveMerchantId(merchantIdOrCode)) || merchantIdOrCode;
    const existing = await this.memoRepo.findByIdForMerchant(merchantId, id);
    if (!existing) {
      throw new NotFoundException(`Memo template '${id}' not found.`);
    }

    let resolvedLogo = '';
    if (input?.file) {
      const buf = input.file.buffer;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        throw new BadRequestException('Uploaded logo file is empty or invalid.');
      }
      if (buf.length > MAX_MEMO_LOGO_BYTES) {
        throw new BadRequestException('Logo file size must not exceed 2MB.');
      }
      const detectedMime = this.detectRasterImageMime(buf);
      if (!detectedMime) {
        throw new BadRequestException(
          'Unsupported logo image format. Only PNG, JPEG, WEBP, and GIF raster images are allowed.',
        );
      }
      const dataUrl = `data:${detectedMime};base64,${buf.toString('base64')}`;
      resolvedLogo = assertSafeWebOrMediaUrl(dataUrl, 'file', {
        allowDataImage: true,
        allowDataPdf: false,
        allowRelativeUploads: false,
      });
    } else if (typeof input?.logoUrl === 'string' && input.logoUrl.trim()) {
      resolvedLogo = assertSafeWebOrMediaUrl(input.logoUrl.trim(), 'logoUrl', {
        allowDataImage: true,
        allowDataPdf: false,
        allowRelativeUploads: true,
      });
    } else if (typeof input?.base64Data === 'string' && input.base64Data.trim()) {
      resolvedLogo = assertSafeWebOrMediaUrl(input.base64Data.trim(), 'base64Data', {
        allowDataImage: true,
        allowDataPdf: false,
        allowRelativeUploads: true,
      });
    } else {
      throw new BadRequestException(
        'Provide a logo image file (multipart field "file") or a valid logoUrl / base64Data.',
      );
    }

    const mergedLayout = this.mergeLayouts(existing.layout, {
      logoUrl: resolvedLogo,
      header: {
        logoUrl: resolvedLogo,
        showLogo: true,
      },
    });

    const updated = await this.memoRepo.updateById(merchantId, id, {
      layout: mergedLayout,
    });

    return {
      ...updated,
      logoUrl: resolvedLogo,
    };
  }

  /**
   * Remove the brand logo from an existing memo template
   */
  async removeTemplateLogo(merchantIdOrCode: string, id: string) {
    const updated = await this.updateTemplate(merchantIdOrCode, id, { logoUrl: '' });
    return {
      ...updated,
      logoUrl: '',
    };
  }

  /**
   * List templates for a merchant (or all merchants when called by staff/admin without filter)
   */
  async listTemplates(merchantIdOrCode?: string) {
    const clean = (merchantIdOrCode || '').trim();
    if (!clean || clean.toUpperCase() === 'ALL') {
      return this.memoRepo.listByMerchant(undefined);
    }
    const resolvedId = await this.memoRepo.resolveMerchantId(clean);
    if (!resolvedId) {
      return [];
    }
    return this.memoRepo.listByMerchant(resolvedId);
  }

  /**
   * Set default template for merchant
   */
  async setDefaultTemplate(merchantIdOrCode: string, id: string) {
    const merchantId =
      (await this.memoRepo.resolveMerchantId(merchantIdOrCode)) || merchantIdOrCode;
    const existing = await this.memoRepo.findByIdForMerchant(merchantId, id);
    if (!existing) {
      throw new NotFoundException(`Memo template '${id}' not found.`);
    }
    return this.memoRepo.setDefaultById(merchantId, id);
  }

  /**
   * Delete a template owned by merchant
   */
  async deleteTemplate(merchantIdOrCode: string, id: string) {
    const merchantId =
      (await this.memoRepo.resolveMerchantId(merchantIdOrCode)) || merchantIdOrCode;
    const existing = await this.memoRepo.findByIdForMerchant(merchantId, id);
    if (!existing) {
      throw new NotFoundException(`Memo template '${id}' not found.`);
    }
    await this.memoRepo.deleteById(id);
    return { deleted: true, id };
  }

  /**
   * Get template by Memo Code, or fallback to default
   */
  async resolveTemplate(merchantId: string, memoCode?: string) {
    if (memoCode) {
      const template = await this.memoRepo.findByCode(merchantId, memoCode);
      if (template) return template;
    }

    const defaultTemplate = await this.memoRepo.findDefault(merchantId);
    if (defaultTemplate) return defaultTemplate;

    // Standard fallback layout if merchant has not designed any template yet
    return {
      memoCode: 'MEMO-SYSTEM-DEFAULT',
      name: 'System Default Invoice',
      layout: {
        header: {
          showLogo: false,
          storeName: 'Merchant Store',
        },
        fields: {
          showBarcode: true,
          showCustomerNotes: true,
          showSKU: true,
          showUnitPrice: true,
          showTaxTotal: false,
        },
        footer: {},
        paperSize: MemoPaperSize.A4,
      },
    };
  }

  /**
   * Compile order data with template into printable payload
   */
  async compileInvoice(orderId: string, merchantId?: string) {
    const order = await this.memoRepo.findOrderWithItemsAndMerchant(orderId);

    if (!order || (merchantId && order.merchantId !== merchantId)) {
      throw new NotFoundException(`Order with id '${orderId}' not found.`);
    }

    const template = await this.resolveTemplate(order.merchantId, order.memoCode ?? undefined);
    const layoutObj =
      template.layout && typeof template.layout === 'object'
        ? (template.layout as Record<string, any>)
        : {};
    const footerObj =
      layoutObj.footer && typeof layoutObj.footer === 'object'
        ? (layoutObj.footer as Record<string, any>)
        : {};
    const footerNote =
      [layoutObj.note, footerObj.note, footerObj.terms, footerObj.thankYouMessage]
        .find((v) => typeof v === 'string' && v.trim().length > 0)
        ?.trim() || undefined;

    return {
      orderId: order.id,
      memoCode: template.memoCode,
      template: template.layout,
      footerNote,
      merchant: {
        name: order.merchant.businessName,
        email: order.merchant.email ?? null,
        phone: order.merchant.phone,
        logoUrl: order.merchant.logoUrl ?? null,
      },
      customer: {
        name: order.customerName,
        phone: order.customerPhone,
        address: order.customerAddress,
        city: order.city,
      },
      courierNote: order.courierNote?.trim() || undefined,
      items: order.items.map((item) => ({
        productTitle:
          item.productTitle || item.variant?.product?.title || item.variant?.title || 'Product Item',
        variantLabel: item.variantLabel || item.variant?.title || undefined,
        sku: item.sku || item.variant?.sku || '',
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
        total: Number(item.unitPrice) * item.quantity,
      })),
      financials: {
        subtotal:
          Number(order.subtotal ?? 0) ||
          order.items.reduce((sum, it) => sum + Number(it.unitPrice) * it.quantity, 0),
        deliveryFee: Number(order.deliveryFee ?? 0),
        discount: Number(order.discount ?? 0),
        totalAmount: Number(order.totalAmount ?? 0),
        advancePayment: Number(order.advancePayment ?? 0),
        advancePaymentMethod: order.advancePaymentMethod || undefined,
        codAmount: Number(order.codAmount ?? 0),
        paymentMethod: order.paymentMethod || undefined,
        paymentStatus: order.paymentStatus || undefined,
      },
      compiledAt: new Date().toISOString(),
    };
  }
}
