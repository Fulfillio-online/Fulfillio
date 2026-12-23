'use client';

import { getApiBaseUrl } from '@/lib/api/baseUrl';
const API_BASE = getApiBaseUrl();

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  MerchantRecord,
  MerchantProductItem,
  MerchantOrderItem,
  MerchantMemoItem,
  OrderPeriodFilter,
} from './types';
import {
  MERCHANTS_DATA,
  ALL_PRODUCTS,
  ALL_ORDERS,
  ALL_MEMOS,
  STORAGE_KEY,
} from './mockData';
import {
  addAdminCatalogProductForMerchant,
  adjustAdminProductStock,
  approveAdminProductSubmission,
  getSyncedMerchantDirectoryLists,
  getSyncedMerchantMemos,
  getStoredMerchantDirectory,
  rejectAdminProductSubmission,
  syncMerchantDirectoryToProfiles,
  authorizedPortalFetch,
} from '@/lib/warehouseSync';

function hasPayoutCoords(p?: MerchantRecord['payoutAccount'] | null): boolean {
  return Boolean(
    p &&
      (String(p.accountNumber || '').trim() ||
        String(p.bkashNumber || '').trim())
  );
}

function getPayoutTime(p?: MerchantRecord['payoutAccount'] | null): number {
  if (!p) return 0;
  const raw = p.updatedAt || p.submittedAt;
  if (!raw) return 0;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : 0;
}

function pickFresherAdminPayout(
  localPayout?: MerchantRecord['payoutAccount'],
  dbPayout?: MerchantRecord['payoutAccount'],
): MerchantRecord['payoutAccount'] {
  if (!localPayout) return dbPayout!;
  if (!dbPayout) return localPayout;
  const localHas = hasPayoutCoords(localPayout);
  const dbHas = hasPayoutCoords(dbPayout);
  if (localHas && !dbHas) return localPayout;
  if (dbHas && !localHas) return dbPayout;

  const localTs = getPayoutTime(localPayout);
  const dbTs = getPayoutTime(dbPayout);
  if (dbTs > 0 && localTs > 0) {
    return dbTs >= localTs ? dbPayout : localPayout;
  }
  if (dbTs > 0) return dbPayout;
  if (localTs > 0) return localPayout;
  return dbPayout;
}

function hasKycDocs(k?: MerchantRecord['kycData'] | null): boolean {
  return Boolean(
    k && String(k.nidDocUrl || '').trim() && String(k.selfieDocUrl || '').trim(),
  );
}

function getKycTime(k?: MerchantRecord['kycData'] | null): number {
  if (!k) return 0;
  const raw = k.reviewedAt || k.submittedAt;
  if (!raw) return 0;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : 0;
}

function pickFresherAdminKyc(
  localKyc?: MerchantRecord['kycData'],
  dbKyc?: MerchantRecord['kycData'],
): MerchantRecord['kycData'] | undefined {
  if (!localKyc) return dbKyc;
  if (!dbKyc) return localKyc;
  const localHas = hasKycDocs(localKyc);
  const dbHas = hasKycDocs(dbKyc);
  if (localHas && !dbHas) return localKyc;
  if (dbHas && !localHas) return dbKyc;

  const localTs = getKycTime(localKyc);
  const dbTs = getKycTime(dbKyc);
  if (dbTs > 0 && localTs > 0) {
    return dbTs >= localTs ? dbKyc : localKyc;
  }
  if (dbTs > 0) return dbKyc;
  if (localTs > 0) return localKyc;
  return dbKyc;
}

function computeOrderPeriodBucket(createdAt?: string): OrderPeriodFilter {
  if (!createdAt) return 'ALL';
  const parsedMs = Date.parse(createdAt);
  if (!Number.isFinite(parsedMs)) return 'ALL';
  const ageDays = (Date.now() - parsedMs) / (1000 * 60 * 60 * 24);
  if (ageDays <= 1) return 'DAY';
  if (ageDays <= 7) return 'WEEK';
  if (ageDays <= 30) return '1M';
  if (ageDays <= 90) return '3M';
  if (ageDays <= 180) return '6M';
  if (ageDays <= 365) return '1Y';
  return 'ALL';
}

function normalizeAdminMerchantOrderStatus(rawStatus?: string): MerchantOrderItem['status'] {
  const upper = String(rawStatus || '').trim().toUpperCase();
  switch (upper) {
    case 'PENDING':
    case 'ALLOCATED':
    case 'ON_HOLD_STOCK':
    case 'ON_HOLD_FRAUD':
      return 'ALLOCATED';
    case 'PICKING':
    case 'PICKED':
      return 'PICKING';
    case 'PACKED':
      return 'PACKED';
    case 'DISPATCHED':
      return 'DISPATCHED';
    case 'DELIVERED':
    case 'PARTIAL_DELIVERED':
      return 'DELIVERED';
    case 'CANCELLED':
    case 'RETURNED':
      return 'CANCELLED';
    default:
      return 'ALLOCATED';
  }
}

/**
 * Shared data layer for the admin merchant list page and the dedicated
 * merchant profile page (/admin/merchants/[id]). Both read from the same
 * localStorage-backed warehouse store and stay in sync with the merchant portal.
 */
export function useMerchantDirectory() {
  const [merchants, setMerchants] = useState<MerchantRecord[]>(MERCHANTS_DATA);
  const [productsList, setProductsList] = useState<MerchantProductItem[]>(ALL_PRODUCTS);
  const [ordersList, setOrdersList] = useState<MerchantOrderItem[]>(ALL_ORDERS);
  const [memosList, setMemosList] = useState<MerchantMemoItem[]>(ALL_MEMOS);
  const [hydrated, setHydrated] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const triggerToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  }, []);

  // Last known backend snapshots. Re-applied synchronously on every reload so the UI never
  // flips between "localStorage-only" and "backend-merged" states (that flip caused the
  // tab counts / pending badges / status pills on the merchant profile page to blink).
  const dbMerchantsRef = useRef<MerchantRecord[] | null>(null);
  const backendProductsRef = useRef<MerchantProductItem[] | null>(null);
  const backendOrdersRef = useRef<MerchantOrderItem[] | null>(null);
  const backendMemosRef = useRef<MerchantMemoItem[] | null>(null);
  const lastFetchAtRef = useRef(0);
  const fetchInFlightRef = useRef(false);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Only commit state when the content actually changed (prevents no-op re-renders). */
  const setIfChanged = useCallback(<T,>(setter: React.Dispatch<React.SetStateAction<T>>, next: T) => {
    setter((prev) => {
      try {
        return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
      } catch {
        return next;
      }
    });
  }, []);

  const mergeMerchants = (local: MerchantRecord[], db: MerchantRecord[] | null): MerchantRecord[] => {
    if (db === null) return local;
    return db.map((dbItem) => {
      const existing = local.find(
        (p) =>
          p.merchantCode === dbItem.merchantCode ||
          p.email?.toLowerCase() === dbItem.email?.toLowerCase() ||
          p.id === dbItem.id
      );
      if (!existing) return dbItem;
      return {
        ...existing,
        ...dbItem,
        id: dbItem.id || existing.id,
        storeName: dbItem.storeName || existing.storeName,
        ownerName:
          dbItem.ownerName && dbItem.ownerName !== 'Store Owner'
            ? dbItem.ownerName
            : existing.ownerName || dbItem.ownerName,
        phone:
          dbItem.phone && dbItem.phone !== '01700-000000'
            ? dbItem.phone
            : existing.phone || dbItem.phone,
        location: dbItem.location || existing.location,
        personalAddress: dbItem.personalAddress || existing.personalAddress || '',
        kycData: pickFresherAdminKyc(existing.kycData, dbItem.kycData),
        joinedDate: dbItem.joinedDate || existing.joinedDate,
        avatarUrl: dbItem.avatarUrl || existing.avatarUrl,
        avatarBg: dbItem.avatarBg || existing.avatarBg,
        avatarInitials: dbItem.avatarInitials || existing.avatarInitials,
        payoutAccount: pickFresherAdminPayout(existing.payoutAccount, dbItem.payoutAccount),
        status: dbItem.status || existing.status,
        verified: dbItem.verified !== undefined ? dbItem.verified : existing.verified,
      };
    });
  };

  const mergeProducts = (
    local: MerchantProductItem[],
    backend: MerchantProductItem[] | null,
    prev: MerchantProductItem[],
  ): MerchantProductItem[] => {
    const combined: MerchantProductItem[] =
      backend !== null
        ? backend.map((bp) => {
            const existing = local.find((cp) => cp.id === bp.id || cp.sku === bp.sku);
            if (!existing) return bp;
            const isDraft =
              bp.status === 'DRAFT' ||
              Boolean(bp.isDraft) ||
              existing.status === 'DRAFT' ||
              Boolean(existing.isDraft);
            return {
              ...existing,
              ...bp,
              isDraft,
              status: isDraft ? 'DRAFT' : bp.status || existing.status,
            };
          })
        : [...local];
    // Keep generated barcodes stable between reloads (they are randomised when missing).
    return combined.map((p) => {
      const old = prev.find((o) => o.id === p.id);
      return old && old.barcode && p.barcode !== old.barcode ? { ...p, barcode: old.barcode } : p;
    });
  };

  const productsRef = useRef<MerchantProductItem[]>(ALL_PRODUCTS);
  useEffect(() => {
    productsRef.current = productsList;
  }, [productsList]);

  /** Apply localStorage + last backend snapshot synchronously in ONE commit. */
  const applyLocal = useCallback(() => {
    const localMerchants = getStoredMerchantDirectory();
    if (dbMerchantsRef.current !== null) {
      const authoritative = mergeMerchants(localMerchants, dbMerchantsRef.current);
      setIfChanged(setMerchants, authoritative);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(authoritative));
      } catch {}
    } else {
      setIfChanged(setMerchants, localMerchants || []);
    }

    const { products } = getSyncedMerchantDirectoryLists(ALL_PRODUCTS, ALL_ORDERS);
    setIfChanged(
      setProductsList,
      mergeProducts(products, backendProductsRef.current, productsRef.current),
    );
    if (backendOrdersRef.current !== null) {
      setIfChanged(setOrdersList, backendOrdersRef.current);
    } else {
      setIfChanged(setOrdersList, [] as MerchantOrderItem[]);
    }
    if (backendMemosRef.current !== null) {
      setIfChanged(setMemosList, backendMemosRef.current);
    } else {
      setIfChanged(setMemosList, getSyncedMerchantMemos(ALL_MEMOS));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setIfChanged]);

  /** Refresh backend snapshots (throttled), then re-apply in a single commit. */
  const fetchBackend = useCallback(
    (force = false) => {
      const now = Date.now();
      if (fetchInFlightRef.current) return;
      if (!force && now - lastFetchAtRef.current < 5000) return;
      fetchInFlightRef.current = true;
      lastFetchAtRef.current = now;

      const merchantsReq = authorizedPortalFetch(`${API_BASE}/merchants/public-directory`, {
        portal: 'admin',
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data?.items || !Array.isArray(data.items)) return;
          dbMerchantsRef.current = data.items.map((m: any) => {
            const rawPayout = m.payoutAccount;
            const hasPayoutDetails = Boolean(
              rawPayout &&
                (String(rawPayout.accountNumber || '').trim() ||
                  String(rawPayout.bkashNumber || '').trim() ||
                  String(rawPayout.bkashMerchantNumber || '').trim())
            );
            const payoutStatus: MerchantRecord['payoutAccount']['status'] = hasPayoutDetails
              ? rawPayout.status || 'PENDING_REVIEW'
              : rawPayout?.status === 'REJECTED'
                ? 'REJECTED'
                : 'UNVERIFIED';

            return {
              id: m.id,
              merchantCode: m.merchantCode,
              storeName: m.businessName,
              ownerName: m.ownerName || m.users?.[0]?.name || 'Store Owner',
              email: m.email,
              phone: m.phone || '',
              location: m.location || 'Dhaka, Bangladesh',
              personalAddress: m.personalAddress || '',
              kycData: m.kycData || undefined,
              deliveryArea: 'Nationwide Bangladesh',
              status: m.status === 'APPROVED' ? 'Active' : m.status === 'SUSPENDED' ? 'Suspended' : 'Pending',
              verified: m.status === 'APPROVED',
              joinedDate: new Date(m.createdAt).toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              }),
              avatarInitials: (m.businessName || 'MC').slice(0, 2).toUpperCase(),
              avatarBg: 'from-orange-500 to-amber-600',
              payoutAccount: {
                provider:
                  rawPayout?.provider ||
                  rawPayout?.bankName ||
                  rawPayout?.method ||
                  (hasPayoutDetails ? 'Bank / MFS Account' : 'Not Configured'),
                accountHolder:
                  rawPayout?.accountHolder ||
                  rawPayout?.accountName ||
                  m.ownerName ||
                  m.businessName ||
                  'Store Owner',
                accountNumber: String(rawPayout?.accountNumber || ''),
                branchName: rawPayout?.branchName || (hasPayoutDetails ? '—' : ''),
                routingNumber: rawPayout?.routingNumber || (hasPayoutDetails ? '—' : ''),
                bkashNumber:
                  rawPayout?.bkashNumber ||
                  rawPayout?.bkashMerchantNumber ||
                  (rawPayout?.method === 'BKASH' ? rawPayout?.accountNumber : '') ||
                  '',
                frequency: rawPayout?.frequency || 'Weekly (Every Friday)',
                status: payoutStatus,
                chequeLeafUrl: rawPayout?.chequeLeafUrl || '',
                rejectionReason: rawPayout?.rejectionReason || undefined,
                submittedAt: rawPayout?.submittedAt,
                updatedAt: rawPayout?.updatedAt || rawPayout?.submittedAt,
                availableBalance: Number(rawPayout?.availableBalance ?? 0),
                lastPayoutAmount: Number(rawPayout?.lastPayoutAmount ?? 0),
              },
            };
          });
        })
        .catch(() => {});

      const productsReq = authorizedPortalFetch(`${API_BASE}/inventory/products`, {
        portal: 'admin',
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((backendProds) => {
          if (!Array.isArray(backendProds)) return;
          backendProductsRef.current = backendProds.map((p: any) => {
            const variants = p.variants || [];
            const rawProdStatus = String(p.status || p.lifecycleStatus || '').trim().toUpperCase();
            const isProdStocked = [
              'IN_STOCK',
              'STOCKED',
              'STOCK_STORED',
              'APPROVED',
              'PUBLISHED',
              'ACTIVE',
            ].includes(rawProdStatus);
            const computeVariantStock = (v: any) => {
              const invItems = Array.isArray(v?.inventoryItems) ? v.inventoryItems : [];
              const phys = invItems.reduce(
                (s: number, ii: any) => s + (Number(ii?.quantityAvailable) || 0),
                0
              );
              const resv = invItems.reduce(
                (s: number, ii: any) => s + (Number(ii?.quantityReserved) || 0),
                0
              );
              const decl = Number(v?.attributes?.declaredStock ?? v?.attributes?.stock ?? 0);
              const usePhysical = invItems.length > 0 && (isProdStocked || phys > 0 || resv > 0);
              return usePhysical ? phys : decl;
            };
            const totalStock = variants.reduce(
              (sum: number, v: any) => sum + computeVariantStock(v),
              0
            );
            const firstVariant = variants[0];
            const skuPrefixMatch =
              typeof firstVariant?.sku === 'string'
                ? firstVariant.sku.match(/^(MC-\d+)-/i)
                : null;
            const mCode =
              p.merchant?.merchantCode ||
              p.merchantCode ||
              skuPrefixMatch?.[1]?.toUpperCase() ||
              'UNKNOWN';
            const rawDbStatus = (p.status || '').trim().toUpperCase();
            const isDraft = rawDbStatus === 'DRAFT';
            const isPending =
              !isDraft &&
              (rawDbStatus === 'PENDING_APPROVAL' ||
                (!rawDbStatus && variants.some((v: any) => v.defaultBinCode === 'Pending Approval')));
            const isApproved =
              !isDraft &&
              !isPending &&
              (rawDbStatus === 'APPROVED' ||
                rawDbStatus === 'PUBLISHED' ||
                rawDbStatus === 'STOCK_STORED' ||
                variants.some(
                  (v: any) =>
                    v.defaultBinCode &&
                    v.defaultBinCode !== 'Pending Approval' &&
                    v.defaultBinCode !== 'Assigned on intake'
                ));
            const variantParts = (firstVariant?.title || '').split(/[/|-]/).map((s: string) => s.trim());
            const color = firstVariant?.attributes?.color || variantParts[0] || 'Standard';
            const size = firstVariant?.attributes?.size || variantParts[1] || 'Standard';

            return {
              id: p.id,
              merchantCode: mCode,
              title: p.title,
              category: (firstVariant?.attributes as any)?.category || 'Fashion',
              sku: firstVariant?.sku || `${mCode}-${p.baseSku}-STD`,
              barcode: firstVariant?.barcode || '',
              color,
              size,
              price: Number(firstVariant?.price) || 0,
              wholesalePrice:
                Number(firstVariant?.wholesalePrice) || Math.round((Number(firstVariant?.price) || 0) * 0.75),
              stock: totalStock,
              reserved: 0,
              damaged: 0,
              bin: isApproved || isDraft ? firstVariant?.defaultBinCode || 'A-01-02' : 'Pending Approval',
              isDraft,
              status: isDraft
                ? ('DRAFT' as const)
                : isApproved
                  ? ('APPROVED' as const)
                  : ('PENDING_APPROVAL' as const),
              imageUrl: p.imageUrl || '',
            } as MerchantProductItem;
          });
        })
        .catch(() => {});

      const memosReq = authorizedPortalFetch(`${API_BASE}/memos`, {
        portal: 'admin',
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((backendMemos) => {
          if (!Array.isArray(backendMemos)) return;
          backendMemosRef.current = backendMemos.map((m: any) => {
            const cfg = m?.layout || {};
            const header = cfg?.header || {};
            const footer = cfg?.footer || {};
            return {
              id: m.id,
              merchantCode: String(m?.merchant?.merchantCode || m?.merchantCode || '').toUpperCase(),
              code: m.memoCode || m.code || 'MEMO-DEFAULT',
              resellerName: cfg.resellerName || header.storeName || m.name || m?.merchant?.businessName || 'Brand Store',
              brandColor: cfg.accentColor || header.brandColor || '#4f46e5',
              phone: cfg.phone || header.phone || m?.merchant?.phone || '',
              address: cfg.address || header.address || m?.merchant?.location || '',
              terms: String(cfg.note || footer.note || footer.terms || footer.thankYouMessage || '').trim(),
              isDefault: Boolean(m.isDefault),
              logoUrl: cfg.logoUrl || header.logoUrl || undefined,
            } as MerchantMemoItem;
          });
        })
        .catch(() => {});

      const ordersReq = authorizedPortalFetch(`${API_BASE}/orders?limit=500`, {
        portal: 'admin',
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          const rawList = Array.isArray(data?.items)
            ? data.items
            : Array.isArray(data)
              ? data
              : null;
          if (rawList === null) return;
          backendOrdersRef.current = rawList.map((o: any): MerchantOrderItem => {
            const lineItems = Array.isArray(o?.items) ? o.items : [];
            const itemSummary =
              lineItems.length > 0
                ? lineItems
                    .map((it: any) => {
                      const title =
                        it?.productTitle ||
                        it?.variant?.product?.title ||
                        it?.variant?.title ||
                        'Product';
                      const qty = Number(it?.quantity) || 1;
                      return `${title} x ${qty}`;
                    })
                    .join(', ')
                : 'Ordered Items';
            const totalQty =
              lineItems.length > 0
                ? lineItems.reduce((sum: number, it: any) => sum + (Number(it?.quantity) || 1), 0)
                : 1;
            const firstItem = lineItems[0];
            const createdDate = o?.createdAt ? new Date(o.createdAt) : null;
            const hasValidDate = Boolean(createdDate && !Number.isNaN(createdDate.getTime()));

            return {
              id: String(o?.externalOrderId || o?.id || '').replace(/^#/, '').trim(),
              merchantCode: String(o?.merchant?.merchantCode || o?.merchantCode || '')
                .trim()
                .toUpperCase(),
              date: hasValidDate
                ? createdDate!.toLocaleString('en-GB', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '',
              isoDate: hasValidDate
                ? createdDate!.toISOString().slice(0, 10)
                : new Date().toISOString().slice(0, 10),
              periodBucket: computeOrderPeriodBucket(o?.createdAt),
              customer: o?.customerName || 'Customer',
              phone: o?.customerPhone || '',
              address: o?.customerAddress || '',
              city: o?.city || 'Dhaka',
              items: itemSummary,
              sku: firstItem?.sku || firstItem?.variant?.sku || '',
              qty: totalQty,
              memoCode: o?.memoCode || 'MEMO-DEFAULT',
              courier: o?.courierProvider || 'Unassigned',
              status: normalizeAdminMerchantOrderStatus(o?.status),
              amount: Number(o?.totalAmount ?? o?.codAmount ?? 0) || 0,
              fraudRatio: Number(o?.customerRiskScore ?? 100) || 100,
            };
          });
        })
        .catch(() => {});

      Promise.all([merchantsReq, productsReq, memosReq, ordersReq]).finally(() => {
        fetchInFlightRef.current = false;
        applyLocal();
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [applyLocal]
  );

  const reload = useCallback(() => {
    try {
      applyLocal();
      fetchBackend();
    } catch (err) {
      console.warn('Could not read from localStorage', err);
    }
  }, [applyLocal, fetchBackend]);

  useEffect(() => {
    applyLocal();
    fetchBackend(true);
    setHydrated(true);

    // Debounce bursts of sync/storage events into a single reload.
    const onSync = (e: Event) => {
      const ce = e as CustomEvent | undefined;
      // Ignore events this page's own merchant-directory writes dispatched (state is already current).
      if (ce?.detail?.source === 'AdminMerchantDirectory') return;
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = setTimeout(() => {
        reloadTimerRef.current = null;
        applyLocal();
        fetchBackend(true);
      }, 200);
    };
    window.addEventListener('fulfillio-warehouse-sync', onSync);
    window.addEventListener('storage', onSync);
    return () => {
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      window.removeEventListener('fulfillio-warehouse-sync', onSync);
      window.removeEventListener('storage', onSync);
    };
  }, [applyLocal, fetchBackend, reload]);

  const handleToggleStatus = (merchantId: string, currentStatus: string) => {
    const nextStatus: MerchantRecord['status'] = currentStatus === 'Active' ? 'Suspended' : 'Active';
    const target = merchants.find((m) => m.id === merchantId || m.merchantCode === merchantId);
    const updated = merchants.map((m) =>
      m.id === merchantId || m.merchantCode === merchantId
        ? { ...m, status: nextStatus, verified: nextStatus === 'Active' }
        : m,
    );
    setMerchants(updated);
    syncMerchantDirectoryToProfiles(updated);
    const targetIdentifier = target?.merchantCode || target?.id || merchantId;
    authorizedPortalFetch(`${API_BASE}/merchants/${encodeURIComponent(targetIdentifier)}/status`, {
      portal: 'admin',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus === 'Active' ? 'APPROVED' : 'SUSPENDED' }),
    }).catch(() => {});
    triggerToast(`Status changed to ${nextStatus}`);
  };

  const handleBulkUpdateStatus = async (merchantIds: string[], nextStatus: 'Active' | 'Suspended') => {
    const targets = merchants.filter(
      (m) => merchantIds.includes(m.id) || (m.merchantCode && merchantIds.includes(m.merchantCode)),
    );
    const dbStatus = nextStatus === 'Active' ? 'APPROVED' : 'SUSPENDED';

    const results = await Promise.all(
      targets.map(async (m) => {
        const targetIdentifier = m.merchantCode || m.id;
        try {
          const res = await authorizedPortalFetch(
            `${API_BASE}/merchants/${encodeURIComponent(targetIdentifier)}/status`,
            {
              portal: 'admin',
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ status: dbStatus }),
            },
          );
          return { id: m.id, code: m.merchantCode, ok: res.ok };
        } catch {
          return { id: m.id, code: m.merchantCode, ok: false };
        }
      }),
    );

    const succeededKeys = new Set<string>();
    for (const r of results) {
      if (r.ok) {
        succeededKeys.add(r.id);
        if (r.code) succeededKeys.add(r.code);
      }
    }

    if (succeededKeys.size === 0) {
      triggerToast('Failed to update merchant status in database. Please retry.');
      return;
    }

    const updated = merchants.map((m) =>
      succeededKeys.has(m.id) || (m.merchantCode && succeededKeys.has(m.merchantCode))
        ? { ...m, status: nextStatus, verified: nextStatus === 'Active' }
        : m,
    );
    setMerchants(updated);
    syncMerchantDirectoryToProfiles(updated);

    const okCount = results.filter((r) => r.ok).length;
    const failCount = results.length - okCount;
    triggerToast(
      failCount > 0
        ? `${nextStatus === 'Active' ? 'Approved' : 'Suspended'} ${okCount} merchant(s), ${failCount} failed.`
        : `${nextStatus === 'Active' ? 'Approved' : 'Suspended'} ${okCount} merchant${okCount > 1 ? 's' : ''}`,
    );
  };

  const handleUpdateMerchant = (updatedMerchant: MerchantRecord) => {
    const updated = merchants.map((m) =>
      m.id === updatedMerchant.id || m.merchantCode === updatedMerchant.merchantCode
        ? { ...m, ...updatedMerchant }
        : m
    );
    setMerchants(updated);
    syncMerchantDirectoryToProfiles(updated);

    if (updatedMerchant.status === 'Active') {
      triggerToast(`Merchant "${updatedMerchant.storeName}" Approved Successfully!`);
    } else if (updatedMerchant.status === 'Suspended') {
      triggerToast(`Merchant "${updatedMerchant.storeName}" Suspended.`);
    } else {
      triggerToast(`Saved settings for ${updatedMerchant.storeName}!`);
    }

    // Sync status & profile fields with backend API (PostgreSQL)
    const targetIdentifier = updatedMerchant.merchantCode || updatedMerchant.id;
    authorizedPortalFetch(`${API_BASE}/merchants/${encodeURIComponent(targetIdentifier)}/status`, {
      portal: 'admin',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: updatedMerchant.status === 'Active' ? 'APPROVED' : 'SUSPENDED',
      }),
    }).catch(() => {});

    authorizedPortalFetch(`${API_BASE}/merchants/profile?merchantCode=${encodeURIComponent(targetIdentifier)}`, {
      portal: 'admin',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merchantCode: targetIdentifier,
        businessName: updatedMerchant.storeName,
        ownerName: updatedMerchant.ownerName,
        ...(updatedMerchant.email ? { email: updatedMerchant.email.trim().toLowerCase() } : {}),
        phone: updatedMerchant.phone,
        location: updatedMerchant.location,
        personalAddress: updatedMerchant.personalAddress ?? '',
      }),
    }).catch(() => {});
  };

  const handleAdjustStock = (productId: string, delta: number) => {
    const persisted = adjustAdminProductStock(productId, delta);
    if (persisted) {
      reload();
      return;
    }
    // Demo/seed rows that are not in the warehouse catalog: adjust in-memory only.
    setProductsList((prev) =>
      prev.map((item) =>
        item.id === productId ? { ...item, stock: Math.max(0, item.stock + delta) } : item,
      ),
    );
  };

  const handleAddProduct = (newProduct: MerchantProductItem) => {
    const owner = merchants.find((m) => m.merchantCode === newProduct.merchantCode);
    const persisted = addAdminCatalogProductForMerchant(
      newProduct,
      owner?.storeName || newProduct.merchantCode,
    );
    if (persisted) {
      reload();
    } else {
      setProductsList((prev) => [newProduct, ...prev]);
    }
    triggerToast(`Added product "${newProduct.title}" (${newProduct.sku})`);
  };

  /** Admin approves a pending product -> Published everywhere (warehouse + merchant portal). */
  const handleApproveProduct = (productId: string, finalQty: number, finalBin: string) => {
    const approved = approveAdminProductSubmission(productId, finalQty, finalBin);
    if (!approved) {
      setProductsList((prev) =>
        prev.map((p) =>
          p.id === productId
            ? { ...p, status: 'APPROVED' as const, stock: Math.max(0, finalQty), bin: finalBin || 'A-01-02' }
            : p
        )
      );
      triggerToast('Approved & published product to catalog!');
      return;
    }
    reload();
    triggerToast(
      `Approved & published "${approved.title}" (${approved.fullSku}) with ${approved.stock} units in Bin ${approved.binCode}.`,
    );
  };

  const handleRejectProduct = (productId: string) => {
    const rejected = rejectAdminProductSubmission(productId);
    if (!rejected) {
      setProductsList((prev) => prev.filter((p) => p.id !== productId));
      triggerToast('Product submission rejected.');
      return;
    }
    reload();
    triggerToast(`Rejected product submission "${rejected.title}" (${rejected.fullSku}).`);
  };

  const applyPayoutReview = (
    merchantIds: string[],
    action: 'APPROVE' | 'REJECT',
    rejectionReason?: string,
  ): MerchantRecord[] => {
    const idSet = new Set(merchantIds);
    const nextStatus: 'VERIFIED' | 'REJECTED' = action === 'APPROVE' ? 'VERIFIED' : 'REJECTED';
    const nowIso = new Date().toISOString();
    const resolvedReason =
      nextStatus === 'REJECTED'
        ? rejectionReason?.trim() || 'Payout details verification failed'
        : undefined;

    const patchList = (list: MerchantRecord[]) =>
      list.map((m) =>
        idSet.has(m.id) || (m.merchantCode && idSet.has(m.merchantCode))
          ? {
              ...m,
              payoutAccount: {
                ...m.payoutAccount,
                status: nextStatus,
                updatedAt: nowIso,
                rejectionReason: resolvedReason,
              },
            }
          : m,
      );

    const matchedTargets = merchants.filter(
      (m) => idSet.has(m.id) || (m.merchantCode && idSet.has(m.merchantCode)),
    );
    const updated = patchList(merchants);

    if (dbMerchantsRef.current) {
      dbMerchantsRef.current = patchList(dbMerchantsRef.current);
    }

    setMerchants(updated);
    syncMerchantDirectoryToProfiles(updated);

    const identifiers =
      matchedTargets.length > 0
        ? matchedTargets.map((m) => m.merchantCode || m.id)
        : merchantIds;

    for (const targetIdentifier of identifiers) {
      authorizedPortalFetch(`${API_BASE}/merchants/${encodeURIComponent(targetIdentifier)}/payout-status`, {
        portal: 'admin',
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          ...(resolvedReason ? { rejectionReason: resolvedReason } : {}),
        }),
      }).catch(() => {});
    }

    return matchedTargets;
  };

  const handleReviewPayoutAccount = (
    merchantId: string,
    action: 'APPROVE' | 'REJECT',
    rejectionReason?: string,
  ) => {
    const matched = applyPayoutReview([merchantId], action, rejectionReason);
    const target = matched[0];
    const targetLabel = target?.storeName || target?.merchantCode || merchantId;
    triggerToast(
      action === 'APPROVE'
        ? `Payout account for "${targetLabel}" verified!`
        : `Payout account for "${targetLabel}" rejected.`,
    );
  };

  const handleBulkReviewPayoutAccounts = (
    merchantIds: string[],
    action: 'APPROVE' | 'REJECT',
    rejectionReason?: string,
  ) => {
    if (!merchantIds.length) return;
    const matched = applyPayoutReview(merchantIds, action, rejectionReason);
    const count = matched.length || merchantIds.length;
    triggerToast(
      action === 'APPROVE'
        ? `Verified ${count} payout account${count > 1 ? 's' : ''}!`
        : `Rejected ${count} payout account${count > 1 ? 's' : ''}.`,
    );
  };

  const handleReviewKyc = (
    merchantId: string,
    action: 'APPROVE' | 'REJECT',
    rejectionReason?: string,
  ) => {
    const nextStatus: 'VERIFIED' | 'REJECTED' = action === 'APPROVE' ? 'VERIFIED' : 'REJECTED';
    const nowIso = new Date().toISOString();
    const resolvedReason =
      nextStatus === 'REJECTED'
        ? rejectionReason?.trim() || 'KYC verification failed'
        : undefined;

    const patchList = (list: MerchantRecord[]) =>
      list.map((m) =>
        m.id === merchantId || m.merchantCode === merchantId
          ? {
              ...m,
              kycData: {
                ...(m.kycData || {}),
                verificationStatus: nextStatus,
                reviewedAt: nowIso,
                verifiedAt: nextStatus === 'VERIFIED' ? nowIso : undefined,
                rejectionReason: resolvedReason,
              },
            }
          : m,
      );

    const target = merchants.find((m) => m.id === merchantId || m.merchantCode === merchantId);
    const updated = patchList(merchants);
    if (dbMerchantsRef.current) {
      dbMerchantsRef.current = patchList(dbMerchantsRef.current);
    }
    setMerchants(updated);
    syncMerchantDirectoryToProfiles(updated);

    const targetIdentifier = target?.merchantCode || target?.id || merchantId;
    authorizedPortalFetch(`${API_BASE}/merchants/${encodeURIComponent(targetIdentifier)}/kyc-status`, {
      portal: 'admin',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: nextStatus,
        ...(resolvedReason ? { rejectionReason: resolvedReason } : {}),
      }),
    })
      .then(async (res) => {
        // If DB didn't have the merchant's kycData yet (e.g. uploaded while offline), sync it first then retry
        if (!res.ok && target?.kycData) {
          await authorizedPortalFetch(
            `${API_BASE}/merchants/profile?merchantCode=${encodeURIComponent(targetIdentifier)}`,
            {
              portal: 'admin',
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                merchantCode: targetIdentifier,
                kycData: target.kycData,
              }),
            },
          );
          await authorizedPortalFetch(`${API_BASE}/merchants/${encodeURIComponent(targetIdentifier)}/kyc-status`, {
            portal: 'admin',
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              status: nextStatus,
              ...(resolvedReason ? { rejectionReason: resolvedReason } : {}),
            }),
          });
        }
      })
      .catch(() => {});

    const targetLabel = target?.storeName || target?.merchantCode || merchantId;
    triggerToast(
      action === 'APPROVE'
        ? `KYC for "${targetLabel}" verified!`
        : `KYC for "${targetLabel}" rejected.`,
    );
  };

  return {
    merchants,
    productsList,
    ordersList,
    memosList,
    hydrated,
    toastMessage,
    triggerToast,
    handleToggleStatus,
    handleBulkUpdateStatus,
    handleUpdateMerchant,
    handleReviewPayoutAccount,
    handleBulkReviewPayoutAccounts,
    handleReviewKyc,
    handleAdjustStock,
    handleAddProduct,
    handleApproveProduct,
    handleRejectProduct,
  };
}
