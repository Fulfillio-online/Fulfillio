import { Injectable, NotImplementedException } from '@nestjs/common';
import { IntegrationsRepository } from './integrations.repository';

@Injectable()
export class IntegrationsService {
  constructor(private readonly integrationsRepo: IntegrationsRepository) {}

  async syncWooCommerceProduct(
    merchantId: string,
    payload: {
      externalId: string;
      title: string;
      sku: string;
      price: number;
      barcode?: string;
    },
  ) {
    return this.integrationsRepo.upsertWooCommerceProduct(merchantId, payload);
  }

  async processWooCommerceOrder(_merchantId: string, _payload: any) {
    throw new NotImplementedException(
      'Direct WooCommerce order webhook ingestion is not yet enabled. Submit orders via POST /api/orders with X-Fulfillio-Api-Key.',
    );
  }
}
