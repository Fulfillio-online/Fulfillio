import { Controller, Post, Get, Param, Query, Body, UseGuards, Request } from '@nestjs/common';
import { InboundService } from './inbound.service';
import { JwtOrApiKeyGuard } from '../auth/guards/jwt-or-api-key.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  isStaffRole,
  requireScopedMerchant,
  resolveOptionalScopedMerchant,
} from '../../common/utils/tenant-scope.util';
import { UserRole } from '@fulfillio/contracts';
import { CreateInboundAsnDto, ReceiveInboundShipmentDto } from './dto/inbound.dto';

@Controller('inbound')
@UseGuards(JwtOrApiKeyGuard, RolesGuard)
export class InboundController {
  constructor(private readonly inboundService: InboundService) {}

  /**
   * Merchant creates an Inbound Stock Shipment (ASN) before sending goods to warehouse
   */
  @Post()
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  async createAsn(
    @Request() req: any,
    @Body() body: CreateInboundAsnDto,
  ) {
    const merchantId = requireScopedMerchant(req, body?.merchantId || body?.merchantCode);
    return this.inboundService.createInboundAsn(merchantId, body);
  }

  /**
   * List Inbound Shipments (Merchants see their own; Workers & Admins see all or filtered dock arrivals)
   */
  @Get()
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.WAREHOUSE_OPERATOR, UserRole.SUPER_ADMIN)
  async listShipments(
    @Request() req: any,
    @Query('merchantId') merchantId?: string,
    @Query('merchantCode') merchantCode?: string,
  ) {
    const scopedMerchant = resolveOptionalScopedMerchant(req, merchantId || merchantCode);
    return this.inboundService.listInboundShipments(scopedMerchant, isStaffRole(req?.user?.role));
  }

  /**
   * Warehouse Operator verifies physical stock count, separates damaged units, and puts away into shelf bins
   */
  @Post(':id/receive')
  @Roles(UserRole.WAREHOUSE_OPERATOR, UserRole.SUPER_ADMIN)
  async receiveShipment(
    @Param('id') shipmentId: string,
    @Request() req: any,
    @Body() body: ReceiveInboundShipmentDto,
  ) {
    return this.inboundService.confirmWarehouseReceipt(shipmentId, req.user.sub, body.items);
  }
}
