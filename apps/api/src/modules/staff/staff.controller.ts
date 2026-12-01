import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
} from '@nestjs/common';
import { CreateStaffDto, UpdateStaffDto, UserRole } from '@fulfillio/contracts';
import { StaffService } from './staff.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('staff')
@UseGuards(JwtAuthGuard, RolesGuard)
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async listStaff(
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('shift') shift?: string,
    @Query('department') department?: string,
    @Query('role') role?: UserRole,
  ) {
    return this.staffService.listStaff({
      search,
      status,
      shift,
      department,
      role,
    });
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async getStaffProfile(@Param('id') id: string) {
    return this.staffService.getStaffProfile(id);
  }

  @Get(':id/orders')
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT)
  async getStaffOrders(@Param('id') id: string) {
    const data = await this.staffService.getStaffProfile(id);
    return {
      staffId: data.profile.id,
      staffCode: data.profile.staffCode,
      staffName: data.profile.name,
      assignedOrders: data.assignedOrders,
      handledOrders: data.handledOrders,
      activities: data.activities,
    };
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN)
  async createStaff(@Body() body: CreateStaffDto) {
    return this.staffService.createStaff(body);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN)
  async updateStaff(@Param('id') id: string, @Body() body: UpdateStaffDto) {
    return this.staffService.updateStaff(id, body);
  }

  @Patch(':id/status')
  @Roles(UserRole.SUPER_ADMIN)
  async toggleStaffStatus(
    @Param('id') id: string,
    @Body('isActive') isActive: boolean,
  ) {
    return this.staffService.toggleStaffStatus(id, Boolean(isActive));
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  async deleteStaff(@Param('id') id: string) {
    return this.staffService.deleteStaff(id);
  }
}
