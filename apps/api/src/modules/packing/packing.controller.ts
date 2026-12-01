import { Controller, Post, Get, Param, Body, UseGuards, Query, Req } from '@nestjs/common';
import { PackingService } from './packing.service';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '@fulfillio/contracts';

@Controller('packing')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
export class PackingController {
  constructor(
    private readonly packingService: PackingService,
    private readonly prisma: PrismaService,
  ) {}

  private extractActor(req: any) {
    const u = req?.user;
    const hId = req?.headers?.['x-staff-id'];
    const hCode = req?.headers?.['x-staff-code'];
    const hName = req?.headers?.['x-staff-name'];
    const staffId = (Array.isArray(hId) ? hId[0] : hId) || u?.sub || null;
    const staffCode = (Array.isArray(hCode) ? hCode[0] : hCode) || u?.staffCode || null;
    const staffName =
      (Array.isArray(hName) ? hName[0] : hName) ||
      u?.name ||
      (u?.role === 'SUPER_ADMIN' ? 'Super Admin' : u?.email || null);
    if (!staffName && !staffId) return undefined;
    return { staffId, staffCode, staffName: staffName || 'Warehouse Staff' };
  }

  /**
   * Fetch active packing queue for packing station
   */
  @Get('queue')
  async getPackingQueue(@Query('merchantId') merchantId?: string) {
    return this.packingService.getPackingQueue(merchantId);
  }

  /**
   * Batch print thermal invoices and mark orders as PACKED
   */
  @Post('batch-print')
  async batchPrint(
    @Req() req: any,
    @Body()
    body: {
      orderIds: string[];
      packagingType?: string;
    },
  ) {
    return this.packingService.batchPrintAndMarkPacked(
      body.orderIds,
      body.packagingType,
      this.extractActor(req),
    );
  }

  /**
   * Fetch single order and items for verification
   */
  @Get('orders/:id')
  async getOrderForPacking(@Param('id') orderId: string) {
    return this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            variant: {
              include: {
                product: true,
              },
            },
          },
        },
      },
    });
  }

  /**
   * Operator scan verification endpoint
   */
  @Post('verify')
  async verifyBarcode(
    @Req() req: any,
    @Body('orderId') orderId: string,
    @Body('barcode') barcode: string,
  ) {
    return this.packingService.verifyItemBarcode(orderId, barcode, this.extractActor(req));
  }
}
