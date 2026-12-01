import { Controller, Post, Get, Param, Body, UseGuards, Query } from '@nestjs/common';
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
    @Body()
    body: {
      orderIds: string[];
      packagingType?: string;
    },
  ) {
    return this.packingService.batchPrintAndMarkPacked(body.orderIds, body.packagingType);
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
    @Body('orderId') orderId: string,
    @Body('barcode') barcode: string,
  ) {
    return this.packingService.verifyItemBarcode(orderId, barcode);
  }
}
