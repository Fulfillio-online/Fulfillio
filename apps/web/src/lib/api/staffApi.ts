import { fetchApi } from './client';
import type {
  CreateStaffDto,
  OrderStaffActivityDto,
  StaffProfileDto,
  UpdateStaffDto,
  UserRole,
} from '@fulfillio/contracts';

export const STORAGE_KEY_STAFF_DIRECTORY = 'fulfillio_staff_directory_v1';

// Do not ship hardcoded staff accounts or plaintext worker PINs in client bundles.
export const DEFAULT_SEED_STAFF: StaffProfileDto[] = [];

export function getCachedStaffDirectory(): StaffProfileDto[] {
  if (typeof window === 'undefined') return DEFAULT_SEED_STAFF;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_STAFF_DIRECTORY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return DEFAULT_SEED_STAFF;
}

export function setCachedStaffDirectory(list: StaffProfileDto[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_STAFF_DIRECTORY, JSON.stringify(list));
    window.dispatchEvent(
      new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'StaffDirectory' } }),
    );
  } catch {
    // ignore
  }
}

export interface StaffStageActor {
  staffId: string | null;
  staffCode: string | null;
  staffName: string;
  at: string | null;
}

export interface ProductFulfillmentAuditRow {
  itemId: string;
  orderId: string;
  displayOrderId: string;
  orderStatus: string;
  orderCreatedAt: string;
  merchantCode: string;
  merchantName: string;
  customerName: string;
  customerPhone: string;
  productTitle: string;
  sku: string;
  variantLabel: string;
  productImage: string;
  binCode: string;
  quantity: number;
  unitPrice: number;
  courierProvider: string | null;
  trackingCode: string | null;
  consignmentId: string | null;
  isMemoPrinted: boolean;
  pickedBy: StaffStageActor | null;
  packedBy: StaffStageActor | null;
  dispatchedBy: StaffStageActor | null;
}

export interface ProductFulfillmentAuditResponse {
  items: ProductFulfillmentAuditRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    totalItems: number;
    pickedItems: number;
    packedItems: number;
    handedOverItems: number;
  };
}

export interface StaffProfileDetailResponse {
  profile: StaffProfileDto;
  assignedOrders: any[];
  handledOrders: any[];
  activities: Array<
    OrderStaffActivityDto & {
      order?: {
        id: string;
        externalOrderId?: string | null;
        customerName?: string;
        status?: string;
        codAmount?: number | string;
      };
    }
  >;
}

export const staffApi = {
  async listStaff(params?: {
    search?: string;
    status?: string;
    shift?: string;
    department?: string;
  }): Promise<StaffProfileDto[]> {
    try {
      const res = await fetchApi<{ items: StaffProfileDto[]; total: number }>('/staff', {
        params,
      });
      if (res && Array.isArray(res.items)) {
        if (!params?.search && (!params?.status || params.status === 'ALL') && (!params?.shift || params.shift === 'ALL')) {
          setCachedStaffDirectory(res.items);
        }
        return res.items;
      }
    } catch {
      // Fallback to local cache
    }
    const cached = getCachedStaffDirectory();
    const q = (params?.search || '').trim().toLowerCase();
    return cached.filter((s) => {
      if (params?.status === 'ACTIVE' && !s.isActive) return false;
      if (params?.status === 'SUSPENDED' && s.isActive) return false;
      if (params?.shift && params.shift !== 'ALL' && !(s.shift || '').toLowerCase().includes(params.shift.toLowerCase())) {
        return false;
      }
      if (params?.department && params.department !== 'ALL' && (s.department || '') !== params.department) {
        return false;
      }
      if (q) {
        return (
          s.name.toLowerCase().includes(q) ||
          s.staffCode.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q) ||
          (s.phone || '').toLowerCase().includes(q) ||
          (s.designation || '').toLowerCase().includes(q) ||
          (s.assignedStation || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  },

  async getStaffProfile(id: string): Promise<StaffProfileDetailResponse> {
    return fetchApi<StaffProfileDetailResponse>(`/staff/${encodeURIComponent(id)}`);
  },

  async createStaff(payload: CreateStaffDto): Promise<StaffProfileDto> {
    const created = await fetchApi<StaffProfileDto>('/staff', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const current = getCachedStaffDirectory();
    setCachedStaffDirectory([...current.filter((s) => s.id !== created.id), created]);
    return created;
  },

  async updateStaff(id: string, payload: UpdateStaffDto): Promise<StaffProfileDto> {
    const updated = await fetchApi<StaffProfileDto>(`/staff/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const current = getCachedStaffDirectory();
    setCachedStaffDirectory(current.map((s) => (s.id === updated.id ? updated : s)));
    return updated;
  },

  async toggleStaffStatus(id: string, isActive: boolean): Promise<StaffProfileDto> {
    const updated = await fetchApi<StaffProfileDto>(`/staff/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
    const current = getCachedStaffDirectory();
    setCachedStaffDirectory(current.map((s) => (s.id === updated.id ? updated : s)));
    return updated;
  },

  async deleteStaff(id: string): Promise<{ success: boolean; id: string }> {
    const res = await fetchApi<{ success: boolean; id: string }>(`/staff/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const current = getCachedStaffDirectory();
    setCachedStaffDirectory(current.filter((s) => s.id !== id));
    return res;
  },

  async assignOrderStaff(orderId: string, staffId: string | null, notes?: string): Promise<any> {
    const cleanId = orderId.replace(/^#/, '').trim();
    return fetchApi(`/orders/${encodeURIComponent(cleanId)}/assign`, {
      method: 'PATCH',
      body: JSON.stringify({ staffId, notes }),
    });
  },

  async bulkAssignOrderStaff(
    orderIds: string[],
    staffId: string | null,
    notes?: string,
  ): Promise<{
    total: number;
    succeeded: number;
    failed: number;
    staffId: string | null;
    results: Array<{ orderId: string; success: boolean; error?: string }>;
  }> {
    return fetchApi('/orders/bulk-assign', {
      method: 'POST',
      body: JSON.stringify({
        orderIds: orderIds.map((id) => id.replace(/^#/, '').trim()),
        staffId,
        notes,
      }),
    });
  },

  async getOrderStaffActivities(orderId: string): Promise<OrderStaffActivityDto[]> {
    const cleanId = orderId.replace(/^#/, '').trim();
    return fetchApi<OrderStaffActivityDto[]>(`/orders/${encodeURIComponent(cleanId)}/staff-activity`);
  },

  async getProductFulfillmentAudit(params?: {
    search?: string;
    staffId?: string;
    stage?: string;
    merchantCode?: string;
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    limit?: number;
  }): Promise<ProductFulfillmentAuditResponse> {
    return fetchApi<ProductFulfillmentAuditResponse>('/staff/fulfillment-audit', {
      params,
    });
  },
};
