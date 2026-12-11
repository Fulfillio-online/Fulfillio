export type ReturnStatus =
  | 'RETURN_REQUESTED'
  | 'COURIER_ASSIGNED'
  | 'PICKUP_SCHEDULED'
  | 'IN_RETURN_TRANSIT'
  | 'ARRIVED_AT_WAREHOUSE'
  | 'RESTOCKED'
  | 'UNSELLABLE'
  | 'PARTIAL_RESTOCKED';

export interface ReturnTransitEvent {
  status: string;
  courier?: string | null;
  trackingCode?: string | null;
  message?: string;
  timestamp?: string;
}

export type ReturnsTabMode = 'ALL' | 'CANCELLED' | 'RETURNS' | 'STOCK_LEDGER';

export interface CancelledOrderItemRecord {
  id: string; // e.g. 'ORD-9603' or 'ORD-9603-item-1'
  orderId: string;
  externalOrderId?: string;
  merchantCode: string;
  merchantName: string;
  customerName: string;
  customerPhone: string;
  city: string;
  productTitle: string;
  fullSku: string;
  color?: string;
  size?: string;
  qty: number;
  unitPrice: number;
  codAmount: number;
  targetBin: string;
  currentStockSnapshot: number;
  cancelledAt: string;
  cancelReason: string;
  isRestocked: boolean;
  restockedAt?: string;
  restockedBin?: string;
  imageUrl?: string;
  items?: Array<{
    sku: string;
    title: string;
    color?: string;
    size?: string;
    qty: number;
    unitPrice: number;
    bin?: string;
  }>;
}

export interface WarehouseReturnRecord {
  id: string;
  orderId: string;
  externalOrderId?: string;
  trackingCode: string;
  courier: string;
  originalCourier?: string | null;
  returnCourier?: string | null;
  returnTrackingCode?: string | null;
  courierStatus?: string | null;
  source?: string;
  merchantCode: string;
  merchantName: string;
  productTitle: string;
  fullSku: string;
  color?: string;
  size?: string;
  qty: number;
  targetBin: string;
  restockedBin?: string | null;
  restockedQty?: number;
  unsellableQty?: number;
  totalAmount?: number;
  currentStockSnapshot: number;
  returnReason: string;
  status: ReturnStatus;
  receivedAt: string;
  requestedAt?: string | null;
  courierAssignedAt?: string | null;
  arrivedAt?: string | null;
  completedAt?: string | null;
  processedAt?: string;
  inspectorNote?: string;
  transitHistory?: ReturnTransitEvent[];
  imageUrl: string;
  items?: Array<{
    variantId?: string | null;
    sku: string;
    title: string;
    qty: number;
  }>;
}

export interface RecoveryLedgerEntry {
  id: string; // PRF-2026-XXXX
  timestamp: string;
  sourceType: 'ORDER_CANCELLED' | 'COURIER_RETURN' | 'DAMAGED_QUARANTINE' | 'INITIAL_INTAKE';
  referenceId: string; // Order ID or Tracking ID
  internalOrderId?: string;
  externalOrderId?: string;
  merchantCode: string;
  merchantName: string;
  productTitle: string;
  sku: string;
  color?: string;
  size?: string;
  deltaQty: number;
  sellableDelta?: number;
  damagedDelta?: number;
  previousStock: number;
  newStock: number;
  liveSellableStock?: number;
  liveDamagedStock?: number;
  previousDamagedStock?: number;
  newDamagedStock?: number;
  binCode: string;
  operator: string;
  digitalProofHash: string;
  notes?: string;
}

export type { StockAuditLogItem } from '@/features/admin/stock';
