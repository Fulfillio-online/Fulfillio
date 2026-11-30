import { Controller, Post, Get, Param, Body, UseGuards, Request } from '@nestjs/common';
import { MemoEngineService } from './memo-engine.service';
import { JwtOrApiKeyGuard } from '../auth/guards/jwt-or-api-key.guard';
import { MemoTemplateLayout } from '@fulfillio/contracts';

@Controller('memos')
export class MemoEngineController {
  constructor(private readonly memoEngineService: MemoEngineService) {}

  /**
   * Save a custom memo template with unique memo_code
   */
  @Post()
  @UseGuards(JwtOrApiKeyGuard)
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
    const merchantId = req.merchant?.id || req.user?.merchantId;
    return this.memoEngineService.createTemplate(merchantId, body);
  }

  /**
   * List all memo designs for merchant
   */
  @Get()
  @UseGuards(JwtOrApiKeyGuard)
  async listTemplates(@Request() req: any) {
    const merchantId = req.merchant?.id || req.user?.merchantId;
    return this.memoEngineService.listTemplates(merchantId);
  }

  /**
   * Preview compiled invoice for an order
   */
  @Get('preview/:orderId')
  async previewInvoice(@Param('orderId') orderId: string) {
    return this.memoEngineService.compileInvoice(orderId);
  }
}
