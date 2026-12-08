import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { MemoEngineRepository } from './memo-engine.repository';
import { MemoTemplateLayout, MemoPaperSize } from '@fulfillio/contracts';
import { assertSafeWebOrMediaUrl } from '../../common/utils/url-safety.util';

@Injectable()
export class MemoEngineService {
  constructor(private readonly memoRepo: MemoEngineRepository) {}

  /**
   * Create or update a custom memo design with a unique Memo Code
   */
  async createTemplate(
    merchantIdOrCode: string,
    data: {
      memoCode?: string;
      name: string;
      isDefault?: boolean;
      layout: MemoTemplateLayout;
    },
  ) {
    const layoutCopy: any = data.layout && typeof data.layout === 'object' ? { ...data.layout } : {};
    const rawTopLogo = typeof layoutCopy.logoUrl === 'string' ? layoutCopy.logoUrl.trim() : '';
    if (rawTopLogo) {
      layoutCopy.logoUrl = assertSafeWebOrMediaUrl(rawTopLogo, 'layout.logoUrl', {
        allowDataImage: true,
        allowDataPdf: false,
        allowRelativeUploads: true,
      });
    }
    if (layoutCopy.header && typeof layoutCopy.header === 'object') {
      layoutCopy.header = { ...layoutCopy.header };
      const rawHeaderLogo =
        typeof layoutCopy.header.logoUrl === 'string' ? layoutCopy.header.logoUrl.trim() : '';
      if (rawHeaderLogo) {
        layoutCopy.header.logoUrl = assertSafeWebOrMediaUrl(rawHeaderLogo, 'layout.header.logoUrl', {
          allowDataImage: true,
          allowDataPdf: false,
          allowRelativeUploads: true,
        });
      }
    }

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
        footer: {
          thankYouMessage: 'Thank you for your order!',
        },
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

    return {
      orderId: order.id,
      memoCode: template.memoCode,
      template: template.layout,
      merchant: {
        name: order.merchant.businessName,
        phone: order.merchant.phone,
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
