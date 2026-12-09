import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class IntegrationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async upsertWooCommerceProduct(
    merchantId: string,
    payload: {
      externalId: string;
      title: string;
      sku: string;
      price: number;
      barcode?: string;
    },
  ) {
    const merchant = await this.prisma.merchant.findUnique({
      where: { id: merchantId },
      select: { id: true, merchantCode: true },
    });
    if (!merchant) {
      throw new NotFoundException(`Merchant '${merchantId}' not found.`);
    }

    const merchantCode = String(merchant.merchantCode || '').trim().toUpperCase();
    const rawSku = String(payload.sku || '').trim().toUpperCase().replace(/\s+/g, '-');
    if (!merchantCode || !rawSku) {
      throw new BadRequestException('Valid merchantCode and sku are required to sync WooCommerce product.');
    }

    const scopedSku = rawSku.startsWith(`${merchantCode}-`)
      ? rawSku
      : `${merchantCode}-${rawSku}`;

    const existingVariant = await this.prisma.productVariant.findFirst({
      where: {
        sku: scopedSku,
        product: { merchantId },
      },
      select: { id: true, productId: true },
    });

    if (existingVariant) {
      await this.prisma.productVariant.update({
        where: { id: existingVariant.id },
        data: {
          title: payload.title,
          price: payload.price,
          ...(payload.barcode ? { barcode: payload.barcode } : {}),
        },
      });
      return this.prisma.product.update({
        where: { id: existingVariant.productId },
        data: { title: payload.title },
        include: {
          merchant: {
            select: { id: true, merchantCode: true, businessName: true },
          },
          variants: true,
        },
      });
    }

    return this.prisma.product.upsert({
      where: {
        merchantId_baseSku: {
          merchantId,
          baseSku: rawSku,
        },
      },
      update: {
        title: payload.title,
        variants: {
          create: {
            sku: scopedSku,
            barcode: payload.barcode,
            title: payload.title,
            price: payload.price,
          },
        },
      },
      create: {
        merchantId,
        title: payload.title,
        baseSku: rawSku,
        variants: {
          create: {
            sku: scopedSku,
            barcode: payload.barcode,
            title: payload.title,
            price: payload.price,
          },
        },
      },
      include: {
        merchant: {
          select: { id: true, merchantCode: true, businessName: true },
        },
        variants: true,
      },
    });
  }
}
