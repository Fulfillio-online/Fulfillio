import { Controller, Post, Body, UseGuards, Request, ForbiddenException } from '@nestjs/common';
import { IntegrationsService } from './integrations.service';
import { ApiKeyGuard } from '../auth/guards/api-key.guard';
import { SyncWooCommerceProductDto, WooCommerceOrderWebhookDto } from './dto/integrations.dto';

@Controller('integrations')
@UseGuards(ApiKeyGuard)
export class IntegrationsController {
  constructor(private readonly integrationsService: IntegrationsService) {}

  @Post('woocommerce/products')
  async syncProduct(@Request() req: any, @Body() body: SyncWooCommerceProductDto) {
    const merchantId = req?.merchant?.id;
    if (!merchantId) {
      throw new ForbiddenException('Authenticated merchant context is required.');
    }
    return this.integrationsService.syncWooCommerceProduct(merchantId, body);
  }

  @Post('woocommerce/orders')
  async receiveOrderWebhook(@Request() req: any, @Body() body: WooCommerceOrderWebhookDto) {
    const merchantId = req?.merchant?.id;
    if (!merchantId) {
      throw new ForbiddenException('Authenticated merchant context is required.');
    }
    return this.integrationsService.processWooCommerceOrder(merchantId, body);
  }
}
