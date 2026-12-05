import { Controller, Post, Get, Patch, Delete, Param, Query, Body, UseGuards, Request } from '@nestjs/common';
import { MemoEngineService } from './memo-engine.service';
import { JwtOrApiKeyGuard } from '../auth/guards/jwt-or-api-key.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import {
  requireScopedMerchant,
  resolveOptionalScopedMerchant,
} from '../../common/utils/tenant-scope.util';
import { MemoTemplateLayout } from '@fulfillio/contracts';

@Controller('memos')
@UseGuards(JwtOrApiKeyGuard, RolesGuard)
export class MemoEngineController {
  constructor(private readonly memoEngineService: MemoEngineService) {}

  /**
   * Save a custom memo template with unique memo_code
   */
  @Post()
  async createTemplate(
    @Request() req: any,
    @Body()
    body: {
      memoCode?: string;
      name: string;
      isDefault?: boolean;
      layout: MemoTemplateLayout;
    },
  ) {
    const merchantId = requireScopedMerchant(req);
    return this.memoEngineService.createTemplate(merchantId, body);
  }

  /**
   * List memo designs: scoped to the authenticated merchant for MERCHANT callers,
   * or all / optionally filtered merchants for SUPER_ADMIN / WAREHOUSE_OPERATOR.
   */
  @Get()
  async listTemplates(
    @Request() req: any,
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
  ) {
    const scopedMerchant = resolveOptionalScopedMerchant(req, merchantId || merchantCode);
    return this.memoEngineService.listTemplates(scopedMerchant);
  }

  /**
   * Set a memo template as default for merchant
   */
  @Patch(':id/default')
  async setDefaultTemplate(@Request() req: any, @Param('id') id: string) {
    const merchantId = requireScopedMerchant(req);
    return this.memoEngineService.setDefaultTemplate(merchantId, id);
  }

  /**
   * Delete a memo template for merchant
   */
  @Delete(':id')
  async deleteTemplate(@Request() req: any, @Param('id') id: string) {
    const merchantId = requireScopedMerchant(req);
    return this.memoEngineService.deleteTemplate(merchantId, id);
  }

  /**
   * Preview compiled invoice for an order (Authenticated & tenant-scoped to prevent PII leak)
   */
  @Get('preview/:orderId')
  async previewInvoice(@Request() req: any, @Param('orderId') orderId: string) {
    const scopedMerchantId = resolveOptionalScopedMerchant(req);
    return this.memoEngineService.compileInvoice(orderId, scopedMerchantId);
  }
}
