import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import {
  CreateStaffDto,
  StaffProfileDto,
  UpdateStaffDto,
  UserRole,
} from '@fulfillio/contracts';
import { StaffRepository } from './staff.repository';

@Injectable()
export class StaffService {
  constructor(private readonly staffRepo: StaffRepository) {}

  private toDto(user: any, stats?: StaffProfileDto['stats']): StaffProfileDto {
    return {
      id: user.id,
      staffCode: user.staffCode || `STF-${user.id.slice(0, 4).toUpperCase()}`,
      name: user.name,
      email: user.email,
      phone: user.phone || null,
      role: user.role as UserRole,
      designation: user.designation || 'Warehouse Operator',
      department: user.department || 'Warehouse Operations',
      shift: user.shift || 'Morning (08:00 - 16:00)',
      assignedStation: user.assignedStation || 'Pack Station 01',
      assignedZone: user.assignedZone || 'All Zones',
      workerPin: user.workerPin || null,
      isActive: user.isActive !== false,
      avatarUrl: user.avatarUrl || null,
      notes: user.notes || null,
      lastActiveAt: user.lastActiveAt ? new Date(user.lastActiveAt).toISOString() : null,
      createdAt: user.createdAt ? new Date(user.createdAt).toISOString() : new Date().toISOString(),
      updatedAt: user.updatedAt ? new Date(user.updatedAt).toISOString() : new Date().toISOString(),
      stats: stats || {
        assignedActive: 0,
        pickedCount: 0,
        packedCount: 0,
        dispatchedCount: 0,
        totalHandled: 0,
      },
    };
  }

  async listStaff(filters?: {
    search?: string;
    status?: string;
    shift?: string;
    department?: string;
    role?: UserRole;
  }): Promise<{ items: StaffProfileDto[]; total: number }> {
    const isActive =
      filters?.status === 'ACTIVE'
        ? true
        : filters?.status === 'SUSPENDED' || filters?.status === 'INACTIVE'
        ? false
        : undefined;

    const users = await this.staffRepo.findMany({
      search: filters?.search,
      isActive,
      shift: filters?.shift,
      department: filters?.department,
      role: filters?.role,
    });

    const statsMap = await this.staffRepo.getStaffWorkloadStats(users.map((u) => u.id));
    const items = users.map((u) => this.toDto(u, statsMap.get(u.id)));

    return { items, total: items.length };
  }

  async getStaffProfile(id: string) {
    const user = await this.staffRepo.findById(id);
    if (!user) {
      throw new NotFoundException(`Staff member '${id}' not found.`);
    }
    const [statsMap, workload] = await Promise.all([
      this.staffRepo.getStaffWorkloadStats([user.id]),
      this.staffRepo.findStaffOrdersAndActivities(user.id),
    ]);

    return {
      profile: this.toDto(user, statsMap.get(user.id)),
      assignedOrders: workload.assignedOrders,
      handledOrders: workload.handledOrders,
      activities: workload.activities,
    };
  }

  async createStaff(dto: CreateStaffDto): Promise<StaffProfileDto> {
    const name = (dto.name || '').trim();
    const email = (dto.email || '').trim().toLowerCase();
    const password = (dto.password || '').trim();

    if (!name) throw new BadRequestException('Staff full name is required.');
    if (!email) throw new BadRequestException('Staff email is required.');
    if (!password || password.length < 4) {
      throw new BadRequestException('Password must be at least 4 characters long.');
    }

    const existingEmail = await this.staffRepo.findByEmail(email);
    if (existingEmail) {
      throw new ConflictException(`A user with email '${email}' already exists.`);
    }

    let staffCode = dto.staffCode?.trim().toUpperCase();
    if (staffCode) {
      const existingCode = await this.staffRepo.findByStaffCode(staffCode);
      if (existingCode) {
        throw new ConflictException(`Staff code '${staffCode}' is already in use.`);
      }
    } else {
      staffCode = await this.staffRepo.generateNextStaffCode();
    }

    const allowedRole =
      dto.role === UserRole.COURIER_AGENT
        ? UserRole.COURIER_AGENT
        : UserRole.WAREHOUSE_OPERATOR;

    const passwordHash = await bcrypt.hash(password, 10);

    const created = await this.staffRepo.create({
      staffCode,
      name,
      email,
      phone: dto.phone?.trim() || null,
      passwordHash,
      workerPin: dto.workerPin?.trim() || null,
      role: allowedRole,
      designation: dto.designation?.trim() || 'Warehouse Operator',
      department: dto.department?.trim() || 'Warehouse Operations',
      shift: dto.shift?.trim() || 'Morning (08:00 - 16:00)',
      assignedStation: dto.assignedStation?.trim() || 'Pack Station 01',
      assignedZone: dto.assignedZone?.trim() || 'All Zones',
      isActive: dto.isActive !== false,
      notes: dto.notes?.trim() || null,
    });

    return this.toDto(created);
  }

  async updateStaff(id: string, dto: UpdateStaffDto): Promise<StaffProfileDto> {
    const existing = await this.staffRepo.findById(id);
    if (!existing) {
      throw new NotFoundException(`Staff member '${id}' not found.`);
    }

    const updateData: Record<string, any> = {};

    if (dto.name !== undefined) {
      const trimmed = dto.name.trim();
      if (!trimmed) throw new BadRequestException('Staff name cannot be empty.');
      updateData.name = trimmed;
    }

    if (dto.email !== undefined) {
      const normalized = dto.email.trim().toLowerCase();
      if (!normalized) throw new BadRequestException('Staff email cannot be empty.');
      if (normalized !== existing.email.toLowerCase()) {
        const conflict = await this.staffRepo.findByEmail(normalized);
        if (conflict && conflict.id !== existing.id) {
          throw new ConflictException(`Email '${normalized}' is already registered.`);
        }
      }
      updateData.email = normalized;
    }

    if (dto.staffCode !== undefined) {
      const normalizedCode = dto.staffCode.trim().toUpperCase();
      if (normalizedCode && normalizedCode !== existing.staffCode) {
        const conflict = await this.staffRepo.findByStaffCode(normalizedCode);
        if (conflict && conflict.id !== existing.id) {
          throw new ConflictException(`Staff code '${normalizedCode}' is already in use.`);
        }
        updateData.staffCode = normalizedCode;
      }
    }

    if (dto.phone !== undefined) updateData.phone = dto.phone?.trim() || null;
    if (dto.workerPin !== undefined) updateData.workerPin = dto.workerPin?.trim() || null;
    if (dto.designation !== undefined) updateData.designation = dto.designation?.trim() || null;
    if (dto.department !== undefined) updateData.department = dto.department?.trim() || null;
    if (dto.shift !== undefined) updateData.shift = dto.shift?.trim() || null;
    if (dto.assignedStation !== undefined)
      updateData.assignedStation = dto.assignedStation?.trim() || null;
    if (dto.assignedZone !== undefined) updateData.assignedZone = dto.assignedZone?.trim() || null;
    if (dto.notes !== undefined) updateData.notes = dto.notes?.trim() || null;
    if (dto.isActive !== undefined) updateData.isActive = Boolean(dto.isActive);

    if (dto.role !== undefined) {
      updateData.role =
        dto.role === UserRole.COURIER_AGENT
          ? UserRole.COURIER_AGENT
          : UserRole.WAREHOUSE_OPERATOR;
    }

    if (dto.password && dto.password.trim().length >= 4) {
      updateData.passwordHash = await bcrypt.hash(dto.password.trim(), 10);
    }

    const updated = await this.staffRepo.update(existing.id, updateData);
    const statsMap = await this.staffRepo.getStaffWorkloadStats([updated.id]);
    return this.toDto(updated, statsMap.get(updated.id));
  }

  async toggleStaffStatus(id: string, isActive: boolean): Promise<StaffProfileDto> {
    return this.updateStaff(id, { isActive });
  }

  async deleteStaff(id: string) {
    const existing = await this.staffRepo.findById(id);
    if (!existing) {
      throw new NotFoundException(`Staff member '${id}' not found.`);
    }
    if (existing.role === UserRole.SUPER_ADMIN || existing.role === UserRole.MERCHANT) {
      throw new BadRequestException('Cannot delete non-staff user from Staff Management.');
    }

    await this.staffRepo.delete(existing.id);
    return { success: true, id: existing.id };
  }
}
