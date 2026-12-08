import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import {
  CreateStaffDto,
  StaffProfileDto,
  UpdateStaffDto,
  UserRole,
} from '@fulfillio/contracts';
import { StaffRepository } from './staff.repository';
import { RedisService } from '../../redis/redis.service';

@Injectable()
export class StaffService {
  constructor(
    private readonly staffRepo: StaffRepository,
    @Optional() private readonly redis?: RedisService,
  ) {}

  private normalizeBins(bins?: string[] | null): string[] {
    if (!Array.isArray(bins)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const raw of bins) {
      const clean = String(raw || '').trim().toUpperCase();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        result.push(clean);
      }
    }
    return result;
  }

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
      assignedBins: Array.isArray(user.assignedBins) ? user.assignedBins : [],
      // Never expose plaintext/hashed workerPin in API responses
      workerPin: null,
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
    if (!password || password.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters long.');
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
    const rawPin = dto.workerPin?.trim();
    if (rawPin && rawPin.length < 4) {
      throw new BadRequestException('Worker PIN must be at least 4 characters long.');
    }
    const workerPinHash = rawPin ? await bcrypt.hash(rawPin, 10) : null;

    const created = await this.staffRepo.create({
      staffCode,
      name,
      email,
      phone: dto.phone?.trim() || null,
      passwordHash,
      workerPin: workerPinHash,
      role: allowedRole,
      designation: dto.designation?.trim() || 'Warehouse Operator',
      department: dto.department?.trim() || 'Warehouse Operations',
      shift: dto.shift?.trim() || 'Morning (08:00 - 16:00)',
      assignedStation: dto.assignedStation?.trim() || 'Pack Station 01',
      assignedZone: dto.assignedZone?.trim() || 'All Zones',
      assignedBins: this.normalizeBins(dto.assignedBins),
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
    if (existing.role === UserRole.SUPER_ADMIN || existing.role === UserRole.MERCHANT) {
      throw new BadRequestException('Cannot modify non-staff user from Staff Management.');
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
    if (dto.workerPin !== undefined) {
      const cleanPin = dto.workerPin?.trim() || '';
      if (!cleanPin) {
        updateData.workerPin = null;
      } else if (cleanPin.length < 4) {
        throw new BadRequestException('Worker PIN must be at least 4 characters long.');
      } else {
        updateData.workerPin = await bcrypt.hash(cleanPin, 10);
      }
    }
    if (dto.designation !== undefined) updateData.designation = dto.designation?.trim() || null;
    if (dto.department !== undefined) updateData.department = dto.department?.trim() || null;
    if (dto.shift !== undefined) updateData.shift = dto.shift?.trim() || null;
    if (dto.assignedStation !== undefined)
      updateData.assignedStation = dto.assignedStation?.trim() || null;
    if (dto.assignedZone !== undefined) updateData.assignedZone = dto.assignedZone?.trim() || null;
    if (dto.assignedBins !== undefined) updateData.assignedBins = this.normalizeBins(dto.assignedBins);
    if (dto.notes !== undefined) updateData.notes = dto.notes?.trim() || null;
    if (dto.isActive !== undefined) updateData.isActive = Boolean(dto.isActive);

    if (dto.role !== undefined) {
      updateData.role =
        dto.role === UserRole.COURIER_AGENT
          ? UserRole.COURIER_AGENT
          : UserRole.WAREHOUSE_OPERATOR;
    }

    if (dto.password !== undefined && dto.password !== '') {
      const trimmedPass = dto.password.trim();
      if (trimmedPass.length < 8) {
        throw new BadRequestException('Password must be at least 8 characters long.');
      }
      updateData.passwordHash = await bcrypt.hash(trimmedPass, 10);
    }

    const updated = await this.staffRepo.update(existing.id, updateData);
    if (dto.isActive !== undefined || dto.role !== undefined) {
      await this.redis?.del(`auth:user:active:${updated.id}`);
    }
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
    await this.redis?.del(`auth:user:active:${existing.id}`);
    return { success: true, id: existing.id };
  }

  async getProductFulfillmentAudit(filters?: {
    search?: string;
    staffId?: string;
    stage?: string;
    merchantCode?: string;
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    limit?: number;
  }) {
    const result = await this.staffRepo.findProductFulfillmentAudit(filters);

    const rows = result.items.map((item) => {
      const ord = item.order;
      const attrs = (item.variant?.attributes as any) || {};
      const resolvedTitle =
        item.productTitle || item.variant?.product?.title || 'Warehouse Item';
      const resolvedSku = item.sku || item.variant?.sku || 'SKU-N/A';
      const resolvedImage =
        item.variant?.imageUrl || item.variant?.product?.imageUrl || '';
      const resolvedVariant =
        item.variantLabel ||
        [attrs?.color, attrs?.size].filter(Boolean).join(' / ') ||
        item.variant?.title ||
        'Standard';

      return {
        itemId: item.id,
        orderId: ord.id,
        displayOrderId: ord.externalOrderId || ord.id,
        orderStatus: ord.status,
        orderCreatedAt: ord.createdAt ? new Date(ord.createdAt).toISOString() : new Date().toISOString(),
        merchantCode: ord.merchant?.merchantCode || '—',
        merchantName: ord.merchant?.businessName || 'Merchant',
        customerName: ord.customerName,
        customerPhone: ord.customerPhone,
        productTitle: resolvedTitle,
        sku: resolvedSku,
        variantLabel: resolvedVariant,
        productImage: resolvedImage,
        binCode: item.variant?.defaultBinCode || 'A-01-01',
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice || 0),
        courierProvider: ord.courierProvider || null,
        trackingCode: ord.trackingCode || null,
        consignmentId: ord.consignmentId || null,
        isMemoPrinted: Boolean(ord.isMemoPrinted),
        pickedBy: ord.pickedByStaffName
          ? {
              staffId: ord.pickedByStaffId || null,
              staffCode: ord.pickedByStaffId
                ? result.staffCodeMap.get(ord.pickedByStaffId) || null
                : null,
              staffName: ord.pickedByStaffName,
              at: ord.pickedAt ? new Date(ord.pickedAt).toISOString() : null,
            }
          : null,
        packedBy: ord.packedByStaffName
          ? {
              staffId: ord.packedByStaffId || null,
              staffCode: ord.packedByStaffId
                ? result.staffCodeMap.get(ord.packedByStaffId) || null
                : null,
              staffName: ord.packedByStaffName,
              at: ord.packedAt ? new Date(ord.packedAt).toISOString() : null,
            }
          : null,
        dispatchedBy: ord.dispatchedByStaffName
          ? {
              staffId: ord.dispatchedByStaffId || null,
              staffCode: ord.dispatchedByStaffId
                ? result.staffCodeMap.get(ord.dispatchedByStaffId) || null
                : null,
              staffName: ord.dispatchedByStaffName,
              at: ord.dispatchedAt ? new Date(ord.dispatchedAt).toISOString() : null,
            }
          : null,
      };
    });

    return {
      items: rows,
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
      summary: result.summary,
    };
  }
}
