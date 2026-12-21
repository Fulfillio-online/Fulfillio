export type PipelineMainTab = 'pick' | 'pack' | 'dispatch';

export type OrderStage =
  | 'PICK'
  | 'WAITING'
  | 'PACK'
  | 'DISPATCH'
  | 'HANDED_OVER'
  | 'CANCELLED';

export type AllOrdersStatusFilter =
  | 'ALL'
  | 'PICK'
  | 'WAITING'
  | 'PACK'
  | 'DISPATCH'
  | 'COURIER_BOOKED'
  | 'HANDED_OVER'
  | 'DELIVERED'
  | 'RETURNED'
  | 'CANCELLED';

export type DateRangePreset =
  | 'ALL_TIME'
  | 'TODAY'
  | 'YESTERDAY'
  | 'LAST_7_DAYS'
  | 'LAST_30_DAYS'
  | 'THIS_MONTH'
  | 'CUSTOM';

export type CourierPartner = 'Steadfast' | 'Pathao' | 'RedX' | '';

export interface OrderItem {
  id?: string;
  sku: string;
  title: string;
  image: string;
  color: string;
  size: string;
  qty: number;
  unitPrice: number;
  bin: string;
  isPicked?: boolean;
  pickedAt?: string | null;
  pickedByStaffId?: string | null;
  pickedByStaffName?: string | null;
}

export interface OrderPickProgress {
  totalItems: number;       // line items count (min 1)
  totalUnits: number;       // total qty across line items
  pickedItems: number;      // line items with isPicked === true
  remainingItems: number;   // totalItems - pickedItems
  isSingleItem: boolean;    // totalItems === 1
  allPicked: boolean;       // remainingItems === 0
  canMoveToPack: boolean;   // isSingleItem || allPicked
}

export interface OrderStaffActivityEntry {
  id: string;
  orderId?: string;
  staffId?: string | null;
  staffCode?: string | null;
  staffName: string;
  action: string;
  fromStage?: string | null;
  toStage?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface WarehousePipelineOrder {
  id: string;
  dbId?: string;
  createdAt: string;
  createdAtIso?: string;
  dbStatus?: string;
  merchantCode: string;
  merchantName: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  city: string;
  notes?: string;
  personalNote?: string;
  courierNote?: string;
  // single item fields for backward compatibility
  productTitle: string;
  productImage: string;
  bin: string;
  color: string;
  size: string;
  sku: string;
  qty: number;
  stockAvailable: number;
  // multiple items support
  items?: OrderItem[];
  memoCode: string;
  memoNote?: string;
  resellerName: string;
  resellerPhone: string;
  resellerEmail?: string;
  resellerAddress: string;
  resellerLogo?: string;
  codAmount: number;
  totalAmount?: number;
  subtotal?: number;
  deliveryFee?: number;
  discount?: number;
  advancePayment?: number;
  advancePaymentMethod?: string;
  paymentStatus?: 'Paid' | 'Partial' | 'Unpaid';
  courier: CourierPartner;
  trackingCode?: string;
  courierTrackingLink?: string;
  consignmentId?: string;
  stage: OrderStage;
  holdReason?: string;
  isMemoPrinted?: boolean;
  isCourierBooked?: boolean;
  returnStatus?: string;
  handedOverAt?: string;
  // Staff Assignment & Handling Audit
  assignedStaffId?: string | null;
  assignedStaffCode?: string | null;
  assignedStaffName?: string | null;
  assignedAt?: string | null;
  assignedByName?: string | null;
  lastHandledByStaffId?: string | null;
  lastHandledByStaffCode?: string | null;
  lastHandledByStaffName?: string | null;
  lastHandledAt?: string | null;
  pickedByStaffId?: string | null;
  pickedByStaffName?: string | null;
  pickedAt?: string | null;
  packedByStaffId?: string | null;
  packedByStaffName?: string | null;
  packedAt?: string | null;
  dispatchedByStaffId?: string | null;
  dispatchedByStaffName?: string | null;
  dispatchedAt?: string | null;
  deliveredAt?: string | null;
  staffActivities?: OrderStaffActivityEntry[];
}

export interface CatalogProductItem {
  merchantCode: string;
  merchantName: string;
  title: string;
  productImage: string;
  bin: string;
  color: string;
  size: string;
  sku: string;
  price: number;
  stock: number;
}

export interface ResellerMemoItem {
  code: string;
  resellerName: string;
  phone: string;
  address: string;
  logoUrl?: string;
  note?: string;
}

export type PendingConfirmationAction =
  | {
      type: 'MARK_PICKED';
      orders: WarehousePipelineOrder[];
    }
  | {
      type: 'MARK_WAITING';
      orders: WarehousePipelineOrder[];
    }
  | {
      type: 'RESUME_PICK';
      orders: WarehousePipelineOrder[];
    }
  | {
      type: 'PRINT_AND_PACK';
      orders: WarehousePipelineOrder[];
    }
  | {
      type: 'BOOK_COURIER';
      orders: WarehousePipelineOrder[];
    }
  | {
      type: 'CONFIRM_HANDOVER';
      orders: WarehousePipelineOrder[];
    }
  | {
      type: 'CANCEL_ORDER';
      orders: WarehousePipelineOrder[];
    }
  | {
      type: 'ASSIGN_STAFF';
      orders: WarehousePipelineOrder[];
      initialStaffId?: string | null;
    };

/**
 * Format date string for Order table row (Today / Yesterday / Clean Date without time)
 */
export function formatOrderDate(createdAt: string): string {
  if (!createdAt) return 'Today';
  const lower = createdAt.toLowerCase();
  if (lower.includes('today')) return 'Today';
  if (lower.includes('yesterday')) return 'Yesterday';

  // Strip timestamp part after comma or space
  const withoutTime = createdAt.split(',')[0].trim();
  return withoutTime || createdAt;
}

export function parseOrderDate(
  order: Pick<WarehousePipelineOrder, 'createdAt' | 'createdAtIso'>
): Date | null {
  if (order.createdAtIso) {
    const iso = new Date(order.createdAtIso);
    if (!Number.isNaN(iso.getTime())) return iso;
  }
  const raw = (order.createdAt || '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const now = new Date();
  if (lower.includes('just now') || lower.includes('today')) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
  }
  if (lower.includes('yesterday')) {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    return y;
  }
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  const datePart = raw.split(',')[0].trim();
  const parsedPart = new Date(datePart);
  return Number.isNaN(parsedPart.getTime()) ? null : parsedPart;
}

export function formatFullOrderDate(
  order: Pick<WarehousePipelineOrder, 'createdAt' | 'createdAtIso'>
): { label: string; full: string } {
  const parsed = parseOrderDate(order);
  if (!parsed) {
    const fallback = formatOrderDate(order.createdAt);
    return { label: fallback, full: order.createdAt || fallback };
  }
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfOrder = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  const diffDays = Math.round(
    (startOfToday.getTime() - startOfOrder.getTime()) / (1000 * 60 * 60 * 24)
  );
  const full = parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const shortDate = parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  if (diffDays === 0) return { label: `Today · ${shortDate}`, full };
  if (diffDays === 1) return { label: `Yesterday · ${shortDate}`, full };
  return { label: shortDate, full };
}

export function getOrderPickProgress(order: WarehousePipelineOrder): OrderPickProgress {
  if (order.items && order.items.length > 0) {
    const totalItems = order.items.length;
    const totalUnits = order.items.reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
    const pickedItems = order.items.filter((item) => item.isPicked === true).length;
    const remainingItems = Math.max(0, totalItems - pickedItems);
    const isSingleItem = totalItems === 1;
    const allPicked = remainingItems === 0;
    return {
      totalItems,
      totalUnits,
      pickedItems,
      remainingItems,
      isSingleItem,
      allPicked,
      canMoveToPack: isSingleItem || allPicked,
    };
  }

  const totalItems = 1;
  const totalUnits = Math.max(1, Number(order.qty) || 1);
  const pickedItems = order.stage !== 'PICK' && order.stage !== 'WAITING' ? 1 : 0;
  const remainingItems = totalItems - pickedItems;
  return {
    totalItems,
    totalUnits,
    pickedItems,
    remainingItems,
    isSingleItem: true,
    allPicked: remainingItems === 0,
    canMoveToPack: true,
  };
}

export function getOrderHistoryStatus(
  order: WarehousePipelineOrder
): Exclude<AllOrdersStatusFilter, 'ALL'> {
  const dbUpper = (order.dbStatus || '').toUpperCase();
  if (dbUpper === 'RETURNED') return 'RETURNED';
  if (dbUpper === 'DELIVERED' || dbUpper === 'PARTIAL_DELIVERED') {
    return 'DELIVERED';
  }
  if (dbUpper === 'CANCELLED' || order.stage === 'CANCELLED') {
    return 'CANCELLED';
  }
  if (dbUpper === 'DISPATCHED' || order.stage === 'HANDED_OVER') {
    return 'HANDED_OVER';
  }
  if (order.stage === 'DISPATCH' && order.isCourierBooked) {
    return 'COURIER_BOOKED';
  }
  return order.stage;
}
