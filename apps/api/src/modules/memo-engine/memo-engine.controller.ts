import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Request,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { MemoEngineService } from './memo-engine.service';
import { JwtOrApiKeyGuard } from '../auth/guards/jwt-or-api-key.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  requireScopedMerchant,
  resolveOptionalScopedMerchant,
} from '../../common/utils/tenant-scope.util';
import { UserRole } from '@fulfillio/contracts';
import { CreateMemoDto, UpdateMemoDto, UploadMemoLogoDto } from './dto/memo-engine.dto';

@Controller('memos')
@UseGuards(JwtOrApiKeyGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.MERCHANT, UserRole.RESELLER)
export class MemoEngineController {
  constructor(private readonly memoEngineService: MemoEngineService) {}

  /**
   * Save a custom memo template with unique memo_code
   */
  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.MERCHANT, UserRole.RESELLER)
  async createTemplate(
    @Request() req: any,
    @Body() body: CreateMemoDto,
  ) {
    const merchantId = requireScopedMerchant(req, body?.merchantId || body?.merchantCode);
    return this.memoEngineService.createTemplate(merchantId, body as any);
  }

  /**
   * List memo designs: scoped to the authenticated merchant for MERCHANT/RESELLER callers,
   * or all / optionally filtered merchants for SUPER_ADMIN / WAREHOUSE_OPERATOR.
   */
  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.MERCHANT, UserRole.RESELLER)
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
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.MERCHANT, UserRole.RESELLER)
  async setDefaultTemplate(
    @Request() req: any,
    @Param('id') id: string,
    @Query('merchantId') merchantIdQuery?: string,
    @Query('merchantCode') merchantCodeQuery?: string,
  ) {
    const merchantId = requireScopedMerchant(req, merchantIdQuery || merchantCodeQuery);
    return this.memoEngineService.setDefaultTemplate(merchantId, id);
  }

  /**
   * Upload or set a brand logo on an existing memo template (multipart file or JSON logoUrl/base64Data)
   */
  @Post(':id/logo')
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.MERCHANT, UserRole.RESELLER)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 2 * 1024 * 1024,
        files: 1,
      },
    }),
  )
  async uploadTemplateLogo(
    @Request() req: any,
    @Param('id') id: string,
    @UploadedFile()
    file:
      | { buffer?: Buffer; mimetype?: string; originalname?: string; size?: number }
      | undefined,
    @Body() body: UploadMemoLogoDto,
    @Query('merchantId') merchantIdQuery?: string,
    @Query('merchantCode') merchantCodeQuery?: string,
  ) {
    const merchantId = requireScopedMerchant(
      req,
      body?.merchantId || body?.merchantCode || merchantIdQuery || merchantCodeQuery,
    );
    return this.memoEngineService.uploadTemplateLogo(merchantId, id, {
      file,
      logoUrl: body?.logoUrl,
      base64Data: body?.base64Data,
    });
  }

  /**
   * Remove the brand logo from an existing memo template
   */
  @Delete(':id/logo')
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.MERCHANT, UserRole.RESELLER)
  async removeTemplateLogo(
    @Request() req: any,
    @Param('id') id: string,
    @Query('merchantId') merchantIdQuery?: string,
    @Query('merchantCode') merchantCodeQuery?: string,
  ) {
    const merchantId = requireScopedMerchant(req, merchantIdQuery || merchantCodeQuery);
    return this.memoEngineService.removeTemplateLogo(merchantId, id);
  }

  /**
   * Update an existing memo template owned by merchant (memoCode remains immutable)
   */
  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.MERCHANT, UserRole.RESELLER)
  async updateTemplate(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: UpdateMemoDto,
    @Query('merchantId') merchantIdQuery?: string,
    @Query('merchantCode') merchantCodeQuery?: string,
  ) {
    const merchantId = requireScopedMerchant(
      req,
      body?.merchantId || body?.merchantCode || merchantIdQuery || merchantCodeQuery,
    );
    return this.memoEngineService.updateTemplate(merchantId, id, body as any);
  }

  /**
   * Delete a memo template for merchant
   */
  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.MERCHANT, UserRole.RESELLER)
  async deleteTemplate(
    @Request() req: any,
    @Param('id') id: string,
    @Query('merchantId') merchantIdQuery?: string,
    @Query('merchantCode') merchantCodeQuery?: string,
  ) {
    const merchantId = requireScopedMerchant(req, merchantIdQuery || merchantCodeQuery);
    return this.memoEngineService.deleteTemplate(merchantId, id);
  }

  /**
   * Preview compiled invoice for an order (Authenticated & tenant-scoped to prevent PII leak)
   */
  @Get('preview/:orderId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.MERCHANT, UserRole.RESELLER)
  async previewInvoice(
    @Request() req: any,
    @Param('orderId') orderId: string,
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
  ) {
    const scopedMerchantId = resolveOptionalScopedMerchant(req, merchantId || merchantCode);
    return this.memoEngineService.compileInvoice(orderId, scopedMerchantId);
  }
}
