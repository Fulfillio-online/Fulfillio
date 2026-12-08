import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PackingService } from './packing.service';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { resolveOptionalScopedMerchant } from '../../common/utils/tenant-scope.util';
import { UserRole } from '@fulfillio/contracts';
import { PackingBatchPrintDto, VerifyPackingBarcodeDto } from './dto/packing.dto';

@Controller('packing')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
export class PackingController {
  constructor(
    private readonly packingService: PackingService,
    private readonly prisma: PrismaService,
  ) {}

  private async extractActor(req: any, body?: any) {
    const u = req?.user;
    if (!u) return undefined;

    const jwtRole = u.role as string | undefined;
    const rawHId = req?.headers?.['x-staff-id'];
    const hId = Array.isArray(rawHId) ? rawHId[0] : rawHId;
    const requestedOverrideId =
      typeof body?.actorStaffId === 'string' && body.actorStaffId.trim()
        ? body.actorStaffId.trim()
        : typeof hId === 'string' && hId.trim()
          ? hId.trim()
          : undefined;

    if (
      jwtRole === UserRole.SUPER_ADMIN &&
      requestedOverrideId &&
      requestedOverrideId !== u.sub
    ) {
      if (typeof this.prisma?.user?.findUnique !== 'function') {
        throw new ForbiddenException(
          'Staff override verification is unavailable in this execution context.',
        );
      }
      const targetUser = await this.prisma.user.findUnique({
        where: { id: requestedOverrideId },
        select: {
          id: true,
          staffCode: true,
          name: true,
          role: true,
          isActive: true,
        },
      });
      const allowedStaffRoles = new Set<string>([
        UserRole.SUPER_ADMIN,
        UserRole.WAREHOUSE_OPERATOR,
        UserRole.COURIER_AGENT,
      ]);
      if (
        !targetUser ||
        targetUser.isActive === false ||
        !allowedStaffRoles.has(targetUser.role)
      ) {
        throw new BadRequestException(
          `Invalid or inactive staff override target '${requestedOverrideId}'.`,
        );
      }
      return {
        staffId: targetUser.id,
        staffCode: targetUser.staffCode || null,
        staffName: targetUser.name || 'Warehouse Staff',
      };
    }

    const staffId = u.sub ? String(u.sub) : null;
    const staffCode = u.staffCode ? String(u.staffCode) : null;
    const staffName =
      u.name || (jwtRole === UserRole.SUPER_ADMIN ? 'Super Admin' : u.email || null);
    if (!staffName && !staffId) return undefined;
    return {
      staffId,
      staffCode,
      staffName: String(staffName || 'Warehouse Staff'),
    };
  }

  /**
   * Fetch active packing queue for packing station
   */
  @Get('queue')
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async getPackingQueue(@Req() req: any, @Query('merchantId') merchantId?: string) {
    const scopedMerchant = resolveOptionalScopedMerchant(req, merchantId);
    return this.packingService.getPackingQueue(scopedMerchant);
  }

  /**
   * Batch print thermal invoices and mark orders as PACKED
   */
  @Post('batch-print')
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async batchPrint(@Req() req: any, @Body() body: PackingBatchPrintDto) {
    return this.packingService.batchPrintAndMarkPacked(
      body.orderIds,
      body.packagingType,
      await this.extractActor(req, body),
    );
  }

  /**
   * Fetch single order and items for verification
   */
  @Get('orders/:id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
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
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR)
  async verifyBarcode(@Req() req: any, @Body() body: VerifyPackingBarcodeDto) {
    return this.packingService.verifyItemBarcode(
      body.orderId,
      body.barcode,
      await this.extractActor(req, body),
    );
  }
}
