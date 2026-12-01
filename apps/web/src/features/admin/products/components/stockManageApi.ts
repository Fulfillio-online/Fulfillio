'use client';

import type { StockManageRequestRecord } from '@/features/merchant/portal/products/types';

export const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export function getAdminAuthHeader(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const token =
    localStorage.getItem('fulfillio_admin_token') ||
    localStorage.getItem('fulfillio_token') ||
    localStorage.getItem('token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function mapApiStockManageRequest(r: any): StockManageRequestRecord {
  const changes = r.requestedChanges || {};
  const origSnap = r.originalSnapshot || {};
  return {
    id: r.id,
    productId: r.productId,
    merchantId: r.merchantId,
    merchantCode: r.product?.merchant?.merchantCode || '',
    merchantName: r.product?.merchant?.businessName || '',
    productTitle: r.product?.title || 'Product',
    productSku: r.product?.baseSku || '',
    productImageUrl: r.product?.imageUrl || '',
    currentTotalStock: Number(origSnap.totalStock ?? 0),
    status: r.status || 'PENDING',
    operationType: changes.operationType || 'ADJUST',
    requestedQty:
      changes.requestedQty !== undefined ? Number(changes.requestedQty) : undefined,
    variantId: changes.variantId || undefined,
    variantSku: changes.variantSku || undefined,
    color: changes.color || undefined,
    size: changes.size || undefined,
    destination: changes.destination || undefined,
    carrier: changes.carrier || undefined,
    trackingRef: changes.trackingRef || undefined,
    note: changes.note || undefined,
    gatePassNo: changes.gatePassNo || undefined,
    reason: changes.reason || r.reason || '',
    rejectionReason: r.rejectionReason || undefined,
    newVariants: Array.isArray(changes.newVariants) ? changes.newVariants : [],
    adjustments: Array.isArray(changes.adjustments) ? changes.adjustments : [],
    createdAt: r.createdAt || new Date().toISOString(),
    reviewedAt: r.reviewedAt || undefined,
  };
}

export async function migrateLegacyLocalStockRequests(): Promise<void> {
  if (typeof window === 'undefined') return;
  const isUuid = (val?: string) =>
    Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(val.trim()));

  const headers = {
    'Content-Type': 'application/json',
    ...getAdminAuthHeader(),
  };

  try {
    const rawWith = localStorage.getItem('fulfillio_admin_stock_withdrawals_v1');
    if (rawWith) {
      const parsed = JSON.parse(rawWith);
      if (Array.isArray(parsed)) {
        const migratedIds = new Set<string>();
        for (const w of parsed) {
          if (w?.status === 'PENDING_APPROVAL' && isUuid(w?.productId)) {
            try {
              const res = await fetch(
                `${API_BASE}/inventory/products/${encodeURIComponent(w.productId)}/stock-manage-requests`,
                {
                  method: 'POST',
                  headers: {
                    ...headers,
                    ...(w.merchantCode ? { 'x-merchant-code': String(w.merchantCode) } : {}),
                  },
                  body: JSON.stringify({
                    merchantCode: w.merchantCode || 'MC-101',
                    operationType: 'RETURN',
                    requestedQty: Number(w.withdrawQty) || 1,
                    variantSku: w.productSku,
                    destination: w.destination,
                    trackingRef: w.trackingRef,
                    reason: w.reason,
                  }),
                }
              );
              if (res.ok) migratedIds.add(w.id);
            } catch {}
          }
        }
        if (migratedIds.size > 0) {
          localStorage.setItem(
            'fulfillio_admin_stock_withdrawals_v1',
            JSON.stringify(parsed.filter((w: any) => !migratedIds.has(w.id)))
          );
        }
      }
    }
  } catch {}

  try {
    const keysToCheck: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('fulfillio_merchant_stock_requests_')) {
        keysToCheck.push(k);
      }
    }
    for (const key of keysToCheck) {
      const mCode = key.replace('fulfillio_merchant_stock_requests_', '') || 'MC-101';
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;
      const migratedIds = new Set<string>();
      for (const mr of parsed) {
        if (mr?.status === 'PENDING_APPROVAL' && isUuid(mr?.productId)) {
          try {
            const opType = mr.type === 'RETURN' ? 'RETURN' : 'RESTOCK';
            const res = await fetch(
              `${API_BASE}/inventory/products/${encodeURIComponent(mr.productId)}/stock-manage-requests`,
              {
                method: 'POST',
                headers: { ...headers, 'x-merchant-code': mCode },
                body: JSON.stringify({
                  merchantCode: mCode,
                  operationType: opType,
                  requestedQty: Number(mr.requestedQty) || 1,
                  variantSku: mr.variantSku,
                  color: mr.color,
                  size: mr.size,
                  destination: mr.destination,
                  carrier: mr.carrier,
                  trackingRef: mr.trackingRef,
                  note: mr.note,
                  reason: mr.reason || mr.note,
                }),
              }
            );
            if (res.ok) migratedIds.add(mr.id);
          } catch {}
        }
      }
      if (migratedIds.size > 0) {
        localStorage.setItem(
          key,
          JSON.stringify(parsed.filter((mr: any) => !migratedIds.has(mr.id)))
        );
      }
    }
  } catch {}
}

export async function fetchAllStockManageRequests(): Promise<StockManageRequestRecord[]> {
  await migrateLegacyLocalStockRequests();
  const res = await fetch(`${API_BASE}/inventory/stock-manage-requests`, {
    headers: { ...getAdminAuthHeader() },
  });
  if (!res.ok) return [];
  const data = await res.json();
  if (!Array.isArray(data)) return [];
  return data.map(mapApiStockManageRequest);
}

export async function reviewStockManageRequestApi(
  requestId: string,
  action: 'APPROVE' | 'REJECT',
  rejectionReason?: string
): Promise<{ ok: boolean; data?: any; error?: string }> {
  try {
    const res = await fetch(
      `${API_BASE}/inventory/stock-manage-requests/${encodeURIComponent(requestId)}/review`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeader(),
        },
        body: JSON.stringify({
          action,
          ...(rejectionReason ? { rejectionReason } : {}),
        }),
      }
    );
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('fulfillio-warehouse-sync', {
            detail: { source: 'AdminStockManageApproval' },
          })
        );
      }
      return { ok: true, data };
    }
    const errData = await res.json().catch(() => ({}));
    const errMsg = Array.isArray(errData?.message)
      ? errData.message.join(', ')
      : errData?.message || `Failed to process request (HTTP ${res.status})`;
    return { ok: false, error: errMsg };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Network error while reviewing request.' };
  }
}

export function computeRequestNetDelta(req: StockManageRequestRecord): number {
  const opType = req.operationType || 'ADJUST';
  if (opType === 'RETURN') {
    return -Math.abs(Number(req.requestedQty || 0));
  }
  if (opType === 'RESTOCK') {
    return Math.abs(Number(req.requestedQty || 0));
  }
  const newVarTotal = (req.newVariants || []).reduce(
    (sum, nv) => sum + (Number(nv.stock) || 0),
    0
  );
  const adjDelta = (req.adjustments || []).reduce((sum, adj) => {
    const prev = Number(adj.previousQuantity ?? 0);
    const next = Number(adj.newQuantity ?? prev);
    return sum + (next - prev);
  }, 0);
  return newVarTotal + adjDelta;
}
