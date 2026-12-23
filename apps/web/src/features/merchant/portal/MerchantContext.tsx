'use client';

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiBaseUrl } from '@/lib/api/baseUrl';
import {
  MerchantAsnRecord,
  MerchantOrderItem,
  MerchantProductItem,
  MerchantProfileData,
  PayoutAccount,
  ResellerMemo,
  MerchantCategoryItem,
  MerchantSubcategoryItem,
  isOrderCancellable,
} from './types';
import { StockRequestItem, StockManageRequestRecord } from './products/types';
import { merchantApi } from './api';
import {
  buildRevisionSnapshotFromMerchantProduct,
  computeRevisionDiff,
} from '@/lib/productRevision';
import {
  ActiveMerchantSession,
  getActiveMerchantSession,
  setActiveMerchantSession,
  getStoredMerchantCategoriesForCode,
  saveMerchantCategoriesForCode,
  authorizedPortalFetch,
  notifyOrdersCrossTabSync,
} from '@/lib/warehouseSync';
import { clearMerchantQueryCache, merchantQueryKeys } from '@/lib/query-client';

function buildEmptyProfile(session?: ActiveMerchantSession | null): MerchantProfileData {
  return {
    id: '',
    merchantCode: session?.merchantCode || '',
    ownerName: session?.ownerName || '',
    storeName: session?.storeName || '',
    email: session?.email || '',
    phone: '',
    location: '',
    personalAddress: '',
    status: 'PENDING',
    verified: false,
    baseHandlingFee: 45,
    payoutMethod: 'Bank Transfer / bKash',
    payoutSchedule: 'Weekly',
    payoutAccount: {
      provider: '',
      accountHolder: session?.ownerName || '',
      accountNumber: '',
      branchName: '',
      routingNumber: '',
      bkashMerchantNumber: '',
      chequeLeafUrl: '',
      frequency: 'Weekly',
      status: 'UNVERIFIED',
    },
    kycData: {
      tradeLicenseNo: '',
      nidNumber: '',
      verificationStatus: 'UNVERIFIED',
    },
    socialChannels: [],
  };
}

function mapApiStockManageRequest(
  r: any,
  fallbackCode: string,
  fallbackStoreName = ''
): StockManageRequestRecord {
  const changes = r?.requestedChanges || {};
  const origSnap = r?.originalSnapshot || {};
  return {
    id: r.id,
    productId: r.productId,
    merchantId: r.merchantId,
    merchantCode: r.product?.merchant?.merchantCode || fallbackCode,
    merchantName: r.product?.merchant?.businessName || fallbackStoreName,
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

type OrderStockItemOp = {
  productId: string;
  qty: number;
  variantId?: string;
  variantSku?: string;
  color?: string;
  size?: string;
};

function resolveVariantForStockOp(p: MerchantProductItem, it: OrderStockItemOp) {
  const variants = p.variantsList || [];
  if (variants.length === 0) return undefined;
  const isGeneric = (s?: string) =>
    ['', 'standard', 'free size', 'free', 'default', 'one size'].includes(
      (s || '').trim().toLowerCase()
    );
  if (it.variantId) {
    const byId = variants.find((v) => v.id === it.variantId);
    if (byId) return byId;
  }
  if (it.variantSku) {
    const targetSku = it.variantSku.trim().toUpperCase();
    const bySku = variants.find((v) => v.variantSku?.trim().toUpperCase() === targetSku);
    if (bySku) return bySku;
  }
  if (it.color) {
    const tColor = it.color.trim().toLowerCase();
    const tSize = (it.size || '').trim().toLowerCase();
    return (
      variants.find(
        (v) =>
          (v.color || '').trim().toLowerCase() === tColor &&
          (!tSize || (v.size || '').trim().toLowerCase() === tSize)
      ) ||
      variants.find(
        (v) =>
          (v.color || '').trim().toLowerCase() === tColor &&
          isGeneric(tSize) &&
          isGeneric(v.size)
      ) ||
      variants.find((v) => (v.color || '').trim().toLowerCase() === tColor)
    );
  }
  if (variants.length === 1) return variants[0];
  return undefined;
}

interface MerchantContextType {
  profile: MerchantProfileData;
  products: MerchantProductItem[];
  orders: MerchantOrderItem[];
  memoList: ResellerMemo[];
  asns: MerchantAsnRecord[];
  stockRequests: StockRequestItem[];
  stockManageRequests: StockManageRequestRecord[];
  isLoadingOrders: boolean;
  isLoadingProducts: boolean;
  isLoadingMemos: boolean;
  isLoadingProfile: boolean;
  ordersError: string | null;
  productsError: string | null;
  memosError: string | null;
  profileError: string | null;
  refetchAll: () => Promise<void>;
  refreshStockManageRequests: () => Promise<void>;
  toastMessage: string | null;
  isMobileSidebarOpen: boolean;
  setIsMobileSidebarOpen: (open: boolean) => void;
  showToast: (msg: string) => void;
  clearToast: () => void;
  updateProfile: (updated: Partial<MerchantProfileData>) => Promise<boolean>;
  adjustStock: (id: string, delta: number) => void;
  deleteProduct: (id: string) => Promise<void>;
  addProducts: (newItems: MerchantProductItem[]) => Promise<{ ok: boolean; error?: string }>;
  updateProduct: (
    id: string,
    updated: Partial<MerchantProductItem>
  ) => Promise<{ ok: boolean; error?: string }>;
  toggleProductStatus: (id: string) => Promise<void>;
  bulkUpdateStatus: (ids: string[], status: 'PUBLISHED' | 'DRAFT') => Promise<void>;
  bulkDeleteProducts: (ids: string[]) => Promise<void>;
  requestStockAdd: (productId: string, requestedQty: number, note?: string) => void;
  requestStockOperation: (
    payload: import('./products/modals/ManageStockModal').SubmitStockRequestPayload
  ) => Promise<{ ok: boolean; error?: string }>;
  manageProductVariantsAndStock: (
    payload: import('./products/types').ManageVariantsAndStockPayload
  ) => Promise<{ ok: boolean; error?: string }>;
  cancelStockManageRequest: (requestId: string) => Promise<boolean>;
  requestEditAccess: (productId: string, reason: string) => Promise<boolean>;
  cancelPendingEdit: (productId: string) => Promise<boolean>;
  approveStockRequest: (requestId: string) => void;
  cancelStockRequest: (requestId: string) => void;
  createOrder: (
    order: MerchantOrderItem,
    productIdOrItems?:
      | string
      | {
          productId: string;
          qty: number;
          variantId?: string;
          variantSku?: string;
          color?: string;
          size?: string;
        }[],
    qty?: number
  ) => Promise<{ ok: boolean; error?: string }>;
  syncLocalOrdersToDatabase: () => Promise<{ uploaded: number; failed: number }>;
  cancelOrder: (orderId: string, reason?: string) => Promise<boolean>;
  updateOrderStatus: (orderId: string, status: MerchantOrderItem['status']) => Promise<void>;
  createAsn: (newAsn: MerchantAsnRecord) => Promise<boolean>;
  saveMemo: (newMemo: ResellerMemo) => Promise<boolean>;
  updateMemo: (id: string, updatedMemo: ResellerMemo) => Promise<boolean>;
  setDefaultMemo: (id: string) => Promise<boolean>;
  deleteMemo: (id: string) => Promise<boolean>;
  categories: MerchantCategoryItem[];
  addCategory: (item: { name: string; description?: string; subcategories?: string[] }) => void;
  updateCategory: (id: string, updated: Partial<MerchantCategoryItem>) => void;
  deleteCategory: (id: string) => void;
  addSubcategory: (
    categoryId: string,
    subcategory: { name: string; description?: string }
  ) => void;
  updateSubcategory: (
    categoryId: string,
    subcategoryId: string,
    updated: Partial<MerchantSubcategoryItem>
  ) => void;
  deleteSubcategory: (categoryId: string, subcategoryId: string) => void;
}

const MerchantContext = createContext<MerchantContextType | undefined>(undefined);

export function MerchantProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const [session, setSession] = useState<ActiveMerchantSession>(() =>
    typeof window !== 'undefined'
      ? getActiveMerchantSession()
      : { merchantCode: '', email: '', storeName: '', ownerName: '' }
  );
  const merchantCode = (session.merchantCode || '').trim().toUpperCase();
  const prevMerchantCodeRef = useRef<string>(merchantCode);

  const [stockRequests] = useState<StockRequestItem[]>([]);
  const [categories, setCategories] = useState<MerchantCategoryItem[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const isCreatingOrderRef = useRef(false);

  // Immediately wipe previous merchant's React Query cache on merchant switch or logout
  useEffect(() => {
    const prev = prevMerchantCodeRef.current;
    if (prev && prev !== merchantCode) {
      clearMerchantQueryCache(prev);
    }
    if (!merchantCode) {
      clearMerchantQueryCache();
    }
    prevMerchantCodeRef.current = merchantCode;
  }, [merchantCode]);

  // Listen for session changes (login/logout/switch across tabs)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncSession = () => {
      const next = getActiveMerchantSession();
      setSession((curr) =>
        curr.merchantCode === next.merchantCode && curr.email === next.email ? curr : next
      );
    };
    window.addEventListener('fulfillio-warehouse-sync', syncSession);
    window.addEventListener('storage', syncSession);
    return () => {
      window.removeEventListener('fulfillio-warehouse-sync', syncSession);
      window.removeEventListener('storage', syncSession);
    };
  }, []);

  // Load merchant categories when merchantCode changes
  useEffect(() => {
    if (!merchantCode) {
      setCategories([]);
      return;
    }
    setCategories(getStoredMerchantCategoriesForCode(merchantCode));
  }, [merchantCode]);

  // TanStack React Query — PostgreSQL API as Single Source of Truth
  const profileQuery = useQuery({
    queryKey: merchantQueryKeys.profile(merchantCode),
    queryFn: () => merchantApi.getProfile(merchantCode),
    enabled: Boolean(merchantCode),
  });

  const productsQuery = useQuery({
    queryKey: merchantQueryKeys.products(merchantCode),
    queryFn: () => merchantApi.getProducts(merchantCode),
    enabled: Boolean(merchantCode),
  });

  const ordersQuery = useQuery({
    queryKey: merchantQueryKeys.orders(merchantCode),
    queryFn: () => merchantApi.getOrders(merchantCode),
    enabled: Boolean(merchantCode),
  });

  const memosQuery = useQuery({
    queryKey: merchantQueryKeys.memos(merchantCode),
    queryFn: () => merchantApi.getMemos(merchantCode),
    enabled: Boolean(merchantCode),
  });

  const asnsQuery = useQuery({
    queryKey: merchantQueryKeys.asns(merchantCode),
    queryFn: () => merchantApi.getInboundAsns(merchantCode),
    enabled: Boolean(merchantCode),
  });

  const stockManageRequestsQuery = useQuery({
    queryKey: merchantQueryKeys.stockManageRequests(merchantCode),
    queryFn: async () => {
      const raw = await merchantApi.getStockManageRequests(merchantCode);
      return raw.map((r: any) =>
        mapApiStockManageRequest(r, merchantCode, session.storeName || '')
      );
    },
    enabled: Boolean(merchantCode),
  });

  const profile = useMemo<MerchantProfileData>(
    () => profileQuery.data || buildEmptyProfile(session),
    [profileQuery.data, session]
  );

  const products = useMemo<MerchantProductItem[]>(
    () => productsQuery.data ?? [],
    [productsQuery.data]
  );

  const orders = useMemo<MerchantOrderItem[]>(
    () => ordersQuery.data ?? [],
    [ordersQuery.data]
  );

  const memoList = useMemo<ResellerMemo[]>(
    () => memosQuery.data ?? [],
    [memosQuery.data]
  );

  const asns = useMemo<MerchantAsnRecord[]>(
    () => asnsQuery.data ?? [],
    [asnsQuery.data]
  );

  const stockManageRequests = useMemo<StockManageRequestRecord[]>(
    () => stockManageRequestsQuery.data ?? [],
    [stockManageRequestsQuery.data]
  );

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  const clearToast = useCallback(() => setToastMessage(null), []);

  const refetchAll = useCallback(async () => {
    if (!merchantCode) return;
    await queryClient.invalidateQueries({ queryKey: merchantQueryKeys.scope(merchantCode) });
  }, [merchantCode, queryClient]);

  const updateProfile = async (updated: Partial<MerchantProfileData>): Promise<boolean> => {
    const effectiveCode = profile.merchantCode || merchantCode;
    if (!effectiveCode) {
      showToast('No active merchant session.');
      return false;
    }
    const nowIso = new Date().toISOString();
    const normalizedPayout: PayoutAccount | undefined = updated.payoutAccount
      ? {
          ...updated.payoutAccount,
          status: 'PENDING_REVIEW',
          submittedAt: updated.payoutAccount.submittedAt || nowIso,
          updatedAt: nowIso,
          rejectionReason: undefined,
        }
      : undefined;

    try {
      const saved = await merchantApi.updateProfile(
        {
          ...updated,
          merchantCode: effectiveCode,
          ...(updated.email ? { email: updated.email.trim().toLowerCase() } : {}),
          ...(updated.storeName ? { storeName: updated.storeName } : {}),
          ...(normalizedPayout ? { payoutAccount: normalizedPayout } : {}),
        },
        effectiveCode
      );
      queryClient.setQueryData(merchantQueryKeys.profile(effectiveCode), saved);
      setActiveMerchantSession({
        merchantCode: saved.merchantCode || effectiveCode,
        email: saved.email || session.email,
        storeName: saved.storeName || session.storeName,
        ownerName: saved.ownerName || session.ownerName,
      });
      await queryClient.invalidateQueries({
        queryKey: merchantQueryKeys.profile(effectiveCode),
      });
      return true;
    } catch (err: any) {
      showToast(err?.message || 'Failed to update merchant profile.');
      return false;
    }
  };

  const adjustStock = (_id: string, _delta: number) => {
    showToast('Use Stock Requests to submit stock adjustments for warehouse approval.');
  };

  const deleteProduct = async (id: string) => {
    const target = products.find((p) => p.id === id);
    if (!target) return;

    if ((target.stock || 0) >= 1) {
      showToast(
        `Cannot delete "${target.title}": Warehouse currently holds ${target.stock} pcs in stock. Product must have 0 stock before it can be deleted.`
      );
      return;
    }

    const res = await merchantApi.deleteProduct(id, merchantCode);
    if (!res.ok) {
      showToast(res.error || `Failed to delete "${target.title}".`);
      return;
    }

    await queryClient.invalidateQueries({
      queryKey: merchantQueryKeys.products(merchantCode),
    });
    showToast(
      target.status === 'PENDING_APPROVAL'
        ? `Store request for "${target.title}" cancelled and removed.`
        : `"${target.title}" has been permanently deleted from the database.`
    );
  };

  const addProducts = async (
    newItems: MerchantProductItem[]
  ): Promise<{ ok: boolean; error?: string }> => {
    const preparedItems: MerchantProductItem[] = newItems.map((item) => {
      const isDraft = item.status === 'DRAFT';
      return {
        ...item,
        status: isDraft ? ('DRAFT' as const) : ('PENDING_APPROVAL' as const),
        bin: isDraft ? 'Pending Approval' : item.bin || 'Pending Approval',
      };
    });

    const results = await Promise.all(
      preparedItems.map((it) => merchantApi.createProduct(it, merchantCode))
    );

    const firstFailure = results.find((r) => !r.ok);
    const anySuccess = results.some((r) => r.ok);

    if (anySuccess) {
      await queryClient.invalidateQueries({
        queryKey: merchantQueryKeys.products(merchantCode),
      });
    }

    if (firstFailure && !anySuccess) {
      const errMsg = firstFailure.error || 'Failed to save product to database.';
      showToast(errMsg);
      return { ok: false, error: errMsg };
    }

    const hasDraft = preparedItems.some((it) => it.status === 'DRAFT');
    const hasPending = preparedItems.some((it) => it.status === 'PENDING_APPROVAL');
    if (hasDraft && !hasPending) {
      showToast('Product saved as Draft. Visible only in your Merchant Dashboard.');
    } else {
      showToast('Product submitted for Admin Approval (Pending Review).');
    }

    return { ok: true };
  };

  const updateProduct = async (
    id: string,
    updated: Partial<MerchantProductItem>
  ): Promise<{ ok: boolean; error?: string }> => {
    const targetProduct = products.find((p) => p.id === id || p.sku === id);

    if (targetProduct?.isSuspended) {
      const errorMsg = 'Cannot edit a suspended product. Please contact warehouse admin.';
      showToast(errorMsg);
      return { ok: false, error: errorMsg };
    }

    if (targetProduct?.status === 'REJECTED') {
      const errorMsg = 'Rejected products cannot be edited directly.';
      showToast(errorMsg);
      return { ok: false, error: errorMsg };
    }

    const isTargetDraft = targetProduct?.status === 'DRAFT' || Boolean(targetProduct?.isDraft);
    const isTargetPending =
      targetProduct &&
      !isTargetDraft &&
      (targetProduct.status === 'PENDING_APPROVAL' ||
        !targetProduct.bin ||
        targetProduct.bin === 'Pending Approval' ||
        targetProduct.bin === 'Assigned on intake');
    const isTargetApprovedOrPublished =
      Boolean(targetProduct) &&
      !isTargetDraft &&
      !isTargetPending &&
      (targetProduct?.status === 'STOCK_STORED' ||
        targetProduct?.status === 'APPROVED' ||
        targetProduct?.status === 'PUBLISHED' ||
        targetProduct?.stockAccepted === true);

    if (targetProduct && isTargetApprovedOrPublished) {
      const mergedProduct: MerchantProductItem = {
        ...targetProduct,
        ...updated,
        id: targetProduct.id,
        sku: targetProduct.sku,
        bin: targetProduct.bin,
        stock: targetProduct.stock,
        status: targetProduct.status,
      };

      const originalSnapshot = buildRevisionSnapshotFromMerchantProduct(targetProduct);
      const proposedSnapshot = buildRevisionSnapshotFromMerchantProduct(mergedProduct);
      const diff = computeRevisionDiff(originalSnapshot, proposedSnapshot);

      if (!diff.hasChanges) {
        const msg = 'No changes detected compared to the published product.';
        showToast(msg);
        return { ok: false, error: msg };
      }

      const res = await merchantApi.submitProductRevision(
        targetProduct.id,
        proposedSnapshot,
        undefined,
        merchantCode
      );
      if (!res.ok) {
        const errMsg = res.error || 'Failed to submit product revision.';
        showToast(errMsg);
        return { ok: false, error: errMsg };
      }

      await queryClient.invalidateQueries({
        queryKey: merchantQueryKeys.products(merchantCode),
      });
      showToast(
        'Product edits submitted for Admin Approval! Your published product stays live until approved.'
      );
      return { ok: true };
    }

    const mergedProduct: MerchantProductItem = {
      ...(targetProduct || ({} as MerchantProductItem)),
      ...updated,
      id: targetProduct ? targetProduct.id : id,
    };

    const res = await merchantApi.updateProduct(id, mergedProduct, merchantCode);
    if (!res.ok) {
      const errMsg = res.error || 'Failed to update product in database.';
      showToast(errMsg);
      return { ok: false, error: errMsg };
    }

    await queryClient.invalidateQueries({
      queryKey: merchantQueryKeys.products(merchantCode),
    });
    showToast('প্রোডাক্ট সফলভাবে PostgreSQL ডাটাবেজে আপডেট হয়েছে!');
    return { ok: true };
  };

  const toggleProductStatus = async (id: string) => {
    const target = products.find((p) => p.id === id);
    if (!target) return;

    const isTargetDraft = target.status === 'DRAFT';
    const isTargetRejected = target.status === 'REJECTED';
    const isPendingOrAwaiting =
      !isTargetRejected &&
      (target.status === 'PENDING_APPROVAL' ||
        target.status === 'APPROVED' ||
        target.stockStatus === 'AWAITING_STOCK' ||
        target.stockAccepted === false);
    const hasPhysicalStock = (target.stock || 0) > 0;
    const isTargetStockStored =
      !isTargetDraft &&
      !isTargetRejected &&
      !isPendingOrAwaiting &&
      (target.status === 'STOCK_STORED' || target.status === 'PUBLISHED') &&
      hasPhysicalStock;

    if (!isTargetDraft && !isTargetRejected && isTargetStockStored) {
      showToast(
        `Action Blocked: "${target.title}" has ${target.stock} units stored in warehouse. Please use "Request to Return" before drafting.`
      );
      return;
    }

    const newStatus: 'DRAFT' | 'PENDING_APPROVAL' =
      isTargetRejected || isTargetDraft ? 'PENDING_APPROVAL' : 'DRAFT';

    const res = await merchantApi.updateProductStatus(id, newStatus, merchantCode);
    if (!res.ok) {
      showToast(res.error || 'Failed to update product status.');
      return;
    }

    await queryClient.invalidateQueries({
      queryKey: merchantQueryKeys.products(merchantCode),
    });
    showToast(
      newStatus === 'DRAFT'
        ? `"${target.title}" moved to Draft.`
        : (target.stock || 0) > 0
          ? `"${target.title}" submitted for Warehouse Publish Approval (Waiting for Publish).`
          : `"${target.title}" submitted for Admin Approval.`
    );
  };

  const bulkUpdateStatus = async (ids: string[], status: 'PUBLISHED' | 'DRAFT') => {
    const idSet = new Set(ids);
    let blockedCount = 0;
    const updates: Array<{ id: string; nextStage: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'STOCK_STORED' }> = [];

    for (const p of products) {
      if (!idSet.has(p.id)) continue;

      if (status === 'DRAFT') {
        const isTargetDraft = p.status === 'DRAFT';
        const isTargetFirstTimePending =
          !isTargetDraft &&
          (p.status === 'PENDING_APPROVAL' ||
            !p.bin ||
            p.bin === 'Pending Approval' ||
            p.bin === 'Assigned on intake') &&
          (p.stock || 0) === 0;
        const isAcceptedByAdmin =
          !isTargetDraft &&
          !isTargetFirstTimePending &&
          (p.status === 'APPROVED' ||
            p.status === 'STOCK_STORED' ||
            (Boolean(p.bin) &&
              p.bin !== 'Pending Approval' &&
              p.bin !== 'Assigned on intake'));
        if (isAcceptedByAdmin) {
          blockedCount++;
          continue;
        }
      }

      let nextStage: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'STOCK_STORED' = 'DRAFT';
      if (status !== 'DRAFT') {
        if (p.status === 'DRAFT') {
          nextStage = 'PENDING_APPROVAL';
        } else {
          const hasApprovedBin =
            Boolean(p.bin) &&
            p.bin !== 'Pending Approval' &&
            p.bin !== 'Assigned on intake';
          nextStage =
            (p.stock || 0) > 0 && hasApprovedBin
              ? 'STOCK_STORED'
              : hasApprovedBin
                ? 'APPROVED'
                : 'PENDING_APPROVAL';
        }
      }
      updates.push({ id: p.id, nextStage });
    }

    if (updates.length > 0) {
      await Promise.all(
        updates.map((u) => merchantApi.updateProductStatus(u.id, u.nextStage, merchantCode))
      );
      await queryClient.invalidateQueries({
        queryKey: merchantQueryKeys.products(merchantCode),
      });
    }

    if (blockedCount > 0) {
      showToast(
        `${blockedCount} accepted product(s) skipped. After admin accepts a product, it cannot be drafted.`
      );
    } else {
      showToast(
        status === 'DRAFT'
          ? `Moved ${updates.length} product(s) to Draft.`
          : `Submitted ${updates.length} product(s) for Admin Approval.`
      );
    }
  };

  const bulkDeleteProducts = async (ids: string[]) => {
    const selected = products.filter((p) => ids.includes(p.id));
    const withStock = selected.filter((p) => (p.stock || 0) >= 1);
    const deletable = selected.filter((p) => (p.stock || 0) === 0);

    if (withStock.length > 0 && deletable.length === 0) {
      showToast(
        `Cannot delete: ${withStock.length} product(s) still have warehouse stock (> 0 pcs). Stock must be 0 to delete.`
      );
      return;
    }

    await Promise.all(deletable.map((p) => merchantApi.deleteProduct(p.id, merchantCode)));
    await queryClient.invalidateQueries({
      queryKey: merchantQueryKeys.products(merchantCode),
    });

    if (withStock.length > 0) {
      showToast(
        `Deleted ${deletable.length} product(s) with 0 stock. Skipped ${withStock.length} product(s) that have warehouse stock.`
      );
    } else {
      showToast(`Deleted ${deletable.length} product(s) from database.`);
    }
  };

  const requestStockOperation = async (
    payload: import('./products/modals/ManageStockModal').SubmitStockRequestPayload
  ): Promise<{ ok: boolean; error?: string }> => {
    const product = products.find((p) => p.id === payload.productId);
    if (!product || payload.requestedQty <= 0) {
      const errMsg = !product
        ? 'Product not found in store catalog.'
        : 'Requested quantity must be greater than 0.';
      showToast(errMsg);
      return { ok: false, error: errMsg };
    }

    const isReturn = payload.type === 'RETURN';

    if (isReturn) {
      let availableQty = Number(product.stock) || 0;
      if (
        payload.scope !== 'ALL_VARIANTS' &&
        product.variantsList &&
        product.variantsList.length > 0
      ) {
        const matchedV = product.variantsList.find(
          (v) =>
            (payload.variantId && v.id === payload.variantId) ||
            (payload.variantSku &&
              v.variantSku?.toUpperCase() === payload.variantSku.toUpperCase()) ||
            (payload.color &&
              (v.color || '').toLowerCase() === payload.color.toLowerCase() &&
              (!payload.size || (v.size || '').toLowerCase() === payload.size.toLowerCase()))
        );
        if (matchedV) {
          availableQty = Number(matchedV.stock) || 0;
        }
      }
      if (payload.requestedQty > availableQty) {
        const errMsg = `Cannot recall ${payload.requestedQty} units: only ${availableQty} units available in warehouse.`;
        showToast(errMsg);
        return { ok: false, error: errMsg };
      }
    }

    const apiResult = await merchantApi.submitStockManageRequest(
      payload.productId,
      {
        operationType: payload.type,
        scope: payload.scope,
        requestedQty: payload.requestedQty,
        variantId: payload.variantId,
        variantSku: payload.variantSku,
        color: payload.color,
        size: payload.size,
        destination: payload.destination,
        carrier: payload.carrier,
        trackingRef: payload.trackingRef,
        note: payload.note,
        reason: payload.reason || payload.note,
      },
      merchantCode
    );

    if (!apiResult.ok) {
      const errMsg =
        apiResult.error ||
        `Failed to submit ${isReturn ? 'recall / return' : 'restock'} request to server.`;
      showToast(errMsg);
      return { ok: false, error: errMsg };
    }

    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: merchantQueryKeys.stockManageRequests(merchantCode),
      }),
      queryClient.invalidateQueries({
        queryKey: merchantQueryKeys.products(merchantCode),
      }),
    ]);

    showToast(
      isReturn
        ? `Recall / Return request (-${payload.requestedQty} units) submitted for Admin approval! Stock updates & Gate Pass issue once approved.`
        : `Inbound restock request (+${payload.requestedQty} units) submitted for Admin approval!`
    );

    return { ok: true };
  };

  const requestStockAdd = (productId: string, requestedQty: number, note?: string) => {
    void requestStockOperation({
      productId,
      type: 'RESTOCK',
      requestedQty,
      note,
    });
  };

  const manageProductVariantsAndStock = async (
    payload: import('./products/types').ManageVariantsAndStockPayload
  ): Promise<{ ok: boolean; error?: string }> => {
    const targetProduct = products.find((p) => p.id === payload.productId);
    if (!targetProduct) {
      return { ok: false, error: 'Product not found' };
    }

    const enrichedAdjustments = payload.adjustments.map((adj) => {
      const matchedVar = (targetProduct.variantsList || []).find(
        (v) =>
          (adj.variantId && v.id === adj.variantId) ||
          (adj.variantSku && v.variantSku === adj.variantSku)
      );
      const prevQty = matchedVar
        ? Math.max(0, Number(matchedVar.stock) || 0)
        : Math.max(0, Number(targetProduct.stock) || 0);
      return {
        ...adj,
        previousQuantity: adj.previousQuantity ?? prevQty,
        reason: adj.reason || payload.reason,
      };
    });

    const apiResult = await merchantApi.submitStockManageRequest(
      payload.productId,
      {
        newVariants: payload.newVariants,
        adjustments: enrichedAdjustments,
        reason: payload.reason,
      },
      merchantCode
    );

    if (!apiResult.ok) {
      const errMsg = apiResult.error || 'Failed to submit stock manage request to server.';
      showToast(errMsg);
      return { ok: false, error: errMsg };
    }

    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: merchantQueryKeys.stockManageRequests(merchantCode),
      }),
      queryClient.invalidateQueries({
        queryKey: merchantQueryKeys.products(merchantCode),
      }),
    ]);

    const addedCount = payload.newVariants.length;
    const adjCount = payload.adjustments.length;
    const summaryParts: string[] = [];
    if (addedCount > 0) summaryParts.push(`${addedCount} new variant${addedCount > 1 ? 's' : ''}`);
    if (adjCount > 0) summaryParts.push(`${adjCount} qty adjustment${adjCount > 1 ? 's' : ''}`);
    showToast(
      summaryParts.length > 0
        ? `Submitted ${summaryParts.join(' & ')} for Admin approval! Live stock will update after approval.`
        : 'Stock update submitted for Admin approval!'
    );

    return { ok: true };
  };

  const refreshStockManageRequests = async () => {
    if (!merchantCode) return;
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: merchantQueryKeys.stockManageRequests(merchantCode),
      }),
      queryClient.invalidateQueries({
        queryKey: merchantQueryKeys.products(merchantCode),
      }),
    ]);
  };

  const cancelStockManageRequest = async (requestId: string): Promise<boolean> => {
    const res = await merchantApi.cancelStockManageRequest(requestId, merchantCode);
    if (!res.ok) {
      showToast(res.error || 'Failed to cancel stock request.');
      return false;
    }
    await queryClient.invalidateQueries({
      queryKey: merchantQueryKeys.stockManageRequests(merchantCode),
    });
    showToast('Stock request cancelled.');
    return true;
  };

  const approveStockRequest = (_requestId: string) => {
    showToast('Stock requests are approved by Warehouse Admin.');
  };

  const cancelStockRequest = (requestId: string) => {
    void cancelStockManageRequest(requestId);
  };

  const requestEditAccess = async (productId: string, reason: string): Promise<boolean> => {
    const target = products.find((p) => p.id === productId);
    if (!target) return false;

    try {
      const apiBase = getApiBaseUrl();
      const res = await authorizedPortalFetch(`${apiBase}/inventory/products/${productId}/request-edit`, {
        portal: 'merchant',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-merchant-code': merchantCode,
        },
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) {
        showToast('Failed to submit edit request.');
        return false;
      }
      await queryClient.invalidateQueries({
        queryKey: merchantQueryKeys.products(merchantCode),
      });
      showToast(`Edit request for "${target.title}" submitted to warehouse admin.`);
      return true;
    } catch {
      showToast('Failed to submit edit request.');
      return false;
    }
  };

  const cancelPendingEdit = async (productId: string): Promise<boolean> => {
    const target = products.find((p) => p.id === productId);
    if (!target) return false;

    const res = await merchantApi.cancelProductRevision(productId, merchantCode);
    if (!res.ok) {
      showToast(res.error || 'Failed to cancel pending edit.');
      return false;
    }

    await queryClient.invalidateQueries({
      queryKey: merchantQueryKeys.products(merchantCode),
    });
    showToast('Pending edit cancelled. Published product remains unchanged.');
    return true;
  };

  const createOrder = async (
    rawOrder: MerchantOrderItem & { idempotencyKey?: string },
    productIdOrItems?: string | OrderStockItemOp[],
    qty?: number
  ): Promise<{ ok: boolean; error?: string }> => {
    if (isCreatingOrderRef.current) {
      return { ok: false, error: 'Order submission is already in progress. Please wait...' };
    }
    const cleanId = (rawOrder.id || rawOrder.orderNumber || `ORD-${Date.now()}`)
      .replace(/^#/, '')
      .trim();
    const cleanOrderNumber = (rawOrder.orderNumber || cleanId).replace(/^#/, '').trim();
    const order: MerchantOrderItem & { idempotencyKey?: string } = {
      ...rawOrder,
      id: cleanId,
      orderNumber: cleanOrderNumber,
    };
    const itemsToDeduct: OrderStockItemOp[] = [];
    if (Array.isArray(productIdOrItems)) {
      itemsToDeduct.push(...productIdOrItems);
    } else if (typeof productIdOrItems === 'string') {
      itemsToDeduct.push({ productId: productIdOrItems, qty: qty || order.qty || 1 });
    } else if (order.lineItems && order.lineItems.length > 0) {
      order.lineItems.forEach((li) => {
        const vParts = (li.variant || '').split(/[·\/]/);
        itemsToDeduct.push({
          productId: li.productId || li.id,
          variantId: li.variantId,
          variantSku: li.sku,
          color: li.color || vParts[0]?.trim(),
          size: li.size || vParts[1]?.trim(),
          qty: li.quantity,
        });
      });
    } else if (order.productId) {
      itemsToDeduct.push({ productId: order.productId, qty: order.qty || 1 });
    }

    // Strict Business Logic: Merchant must create and select a custom memo
    if (!memoList || memoList.length === 0) {
      const err =
        'Cannot create order: You must create at least one custom Memo Template before placing orders. Please design your invoice memo in the Memo Designer.';
      showToast(err);
      return { ok: false, error: err };
    }

    if (!order.memoCode || !order.memoCode.trim()) {
      const err = 'Cannot create order: A custom Memo Template must be selected for every order.';
      showToast(err);
      return { ok: false, error: err };
    }

    const matchedMemo = memoList.find((m) => m.code === order.memoCode);
    if (!matchedMemo) {
      const err = `Cannot create order: Selected memo "${order.memoCode}" is not found in your created memo templates. Please choose a valid memo template.`;
      showToast(err);
      return { ok: false, error: err };
    }

    // Validate product approval & available stock before API call
    const requestedByProduct = new Map<string, { prod: MerchantProductItem; qty: number }>();
    const requestedByVariant = new Map<
      string,
      { label: string; available: number; requested: number }
    >();

    for (const it of itemsToDeduct) {
      const prod = products.find(
        (p) =>
          p.id === it.productId ||
          (it.variantId && p.variantsList?.some((v) => v.id === it.variantId)) ||
          (it.variantSku &&
            (p.sku?.toUpperCase() === it.variantSku.toUpperCase() ||
              p.variantsList?.some(
                (v) => v.variantSku?.toUpperCase() === it.variantSku?.toUpperCase()
              )))
      );
      if (prod) {
        if (Boolean((prod as any).isSuspended)) {
          const err = `Cannot order "${prod.title}": Product is currently suspended by warehouse admin.`;
          showToast(err);
          return { ok: false, error: err };
        }

        const isApprovedAndStocked =
          (prod.status === 'PUBLISHED' || prod.status === 'STOCK_STORED') &&
          prod.stockAccepted !== false &&
          prod.stockStatus !== 'AWAITING_STOCK';
        if (!isApprovedAndStocked) {
          const err = `Cannot create order: "${prod.title}" is waiting for warehouse stock intake. Orders can only be placed after the warehouse admin receives and publishes the stock into inventory.`;
          showToast(err);
          return { ok: false, error: err };
        }

        const prevProdReq = requestedByProduct.get(prod.id);
        requestedByProduct.set(prod.id, {
          prod,
          qty: (prevProdReq?.qty || 0) + (Number(it.qty) || 0),
        });

        const matchedVar = resolveVariantForStockOp(prod, it);
        if (matchedVar) {
          const varKey =
            matchedVar.id ||
            matchedVar.variantSku ||
            `${prod.id}:${matchedVar.color}:${matchedVar.size}`;
          const prevVarReq = requestedByVariant.get(varKey);
          requestedByVariant.set(varKey, {
            label: `${prod.title} (${matchedVar.color || ''} ${matchedVar.size || ''})`.trim(),
            available: matchedVar.stock || 0,
            requested: (prevVarReq?.requested || 0) + (Number(it.qty) || 0),
          });
        }
      }
    }

    for (const entry of requestedByVariant.values()) {
      if (entry.available < entry.requested) {
        const err = `Cannot create order: "${entry.label}" has insufficient warehouse stock (Available: ${entry.available}, Requested: ${entry.requested}).`;
        showToast(err);
        return { ok: false, error: err };
      }
    }
    for (const entry of requestedByProduct.values()) {
      if ((entry.prod.stock || 0) < entry.qty) {
        const err = `Cannot create order: "${entry.prod.title}" has insufficient warehouse stock (Available: ${entry.prod.stock || 0}, Requested: ${entry.qty}). Please wait for stock intake.`;
        showToast(err);
        return { ok: false, error: err };
      }
    }

    isCreatingOrderRef.current = true;
    let res: { ok: boolean; data?: any; error?: string };
    try {
      res = await merchantApi.createOrder(order, merchantCode);
    } finally {
      isCreatingOrderRef.current = false;
    }

    if (!res.ok) {
      const err =
        res.error || 'অর্ডার তৈরি করা যায়নি। অনুগ্রহ করে পর্যাপ্ত স্টক যাচাই করে আবার চেষ্টা করুন।';
      showToast(err);
      return { ok: false, error: err };
    }

    // Invalidate orders & products so TanStack Query refetches authoritative PostgreSQL stock & orders
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: merchantQueryKeys.orders(merchantCode) }),
      queryClient.invalidateQueries({ queryKey: merchantQueryKeys.products(merchantCode) }),
    ]);

    // Notify any open Admin / Staff portal tabs immediately so they refetch from PostgreSQL
    notifyOrdersCrossTabSync('MerchantOrderCreated');

    const createdStatus = String(res.data?.status || '').toUpperCase();
    if (createdStatus === 'ON_HOLD_FRAUD') {
      showToast(
        `অর্ডার ${order.orderNumber || order.id} সেভ হয়েছে (Fraud Hold / Waiting স্টেজে — Admin/Staff Waiting ট্যাবে দেখা যাবে)।`
      );
    } else if (createdStatus === 'ON_HOLD_STOCK') {
      showToast(
        `অর্ডার ${order.orderNumber || order.id} সেভ হয়েছে (Stock Hold / Waiting স্টেজে — Admin/Staff Waiting ট্যাবে দেখা যাবে)।`
      );
    } else {
      showToast(`অর্ডার ${order.orderNumber || order.id} সফলভাবে PostgreSQL ডাটাবেজে সেভ হয়েছে!`);
    }
    return { ok: true };
  };

  const syncLocalOrdersToDatabase = async (): Promise<{ uploaded: number; failed: number }> => {
    if (!merchantCode) return { uploaded: 0, failed: 0 };
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: merchantQueryKeys.orders(merchantCode) }),
      queryClient.invalidateQueries({ queryKey: merchantQueryKeys.products(merchantCode) }),
    ]);
    showToast('সব অর্ডার ও স্টক PostgreSQL ডাটাবেজ থেকে রিফ্রেশ করা হয়েছে।');
    return { uploaded: 0, failed: 0 };
  };

  const cancelOrder = async (orderId: string, _reason?: string): Promise<boolean> => {
    if (!orderId) return false;
    const cleanReqId = orderId.replace(/^#/, '').toLowerCase().trim();

    const target = orders.find((o) => {
      const oId = (o.id || '').replace(/^#/, '').toLowerCase().trim();
      const oNum = (o.orderNumber || '').replace(/^#/, '').toLowerCase().trim();
      return (
        oId === cleanReqId ||
        oNum === cleanReqId ||
        o.id === orderId ||
        o.orderNumber === orderId
      );
    });

    const cleanTargetId = target?.id || target?.orderNumber || cleanReqId;
    const displayOrderNum = (target?.orderNumber || cleanTargetId).startsWith('#')
      ? target?.orderNumber || cleanTargetId
      : `#${target?.orderNumber || cleanTargetId}`;

    if (target && !isOrderCancellable(target.status, target.courierStatus)) {
      showToast(
        `Cannot cancel order ${displayOrderNum}: Parcel is already handed over to courier (${target.courier || 'partner'}) or in transit.`
      );
      return false;
    }

    let cancelRes = await merchantApi.cancelOrder(cleanTargetId, merchantCode);
    if (!cancelRes.ok && target?.orderNumber && target.orderNumber !== cleanTargetId) {
      cancelRes = await merchantApi.cancelOrder(target.orderNumber, merchantCode);
    }

    if (!cancelRes.ok) {
      showToast(cancelRes.error || `Failed to cancel order ${displayOrderNum}.`);
      return false;
    }

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: merchantQueryKeys.orders(merchantCode) }),
      queryClient.invalidateQueries({ queryKey: merchantQueryKeys.products(merchantCode) }),
    ]);

    notifyOrdersCrossTabSync('MerchantOrderCancelled');

    showToast(
      `Order ${displayOrderNum} cancelled successfully & stock restored in PostgreSQL database.`
    );
    return true;
  };

  const updateOrderStatus = async (orderId: string, status: MerchantOrderItem['status']) => {
    const res = await merchantApi.updateOrderStatus(orderId, status, merchantCode);
    if (!res.ok) {
      showToast(res.error || `Failed to update order ${orderId} status.`);
      return;
    }
    await queryClient.invalidateQueries({
      queryKey: merchantQueryKeys.orders(merchantCode),
    });
    notifyOrdersCrossTabSync('MerchantOrderUpdated');
    showToast(`Order ${orderId} status updated to ${status}.`);
  };

  const createAsn = async (newAsn: MerchantAsnRecord): Promise<boolean> => {
    const res = await merchantApi.createInboundAsn(newAsn, merchantCode);
    if (!res.ok) {
      showToast(res.error || 'Failed to create inbound ASN.');
      return false;
    }
    await queryClient.invalidateQueries({
      queryKey: merchantQueryKeys.asns(merchantCode),
    });
    showToast(`Inbound ASN ${res.data?.asnCode || newAsn.asnCode} created.`);
    return true;
  };

  const saveMemo = async (newMemo: ResellerMemo): Promise<boolean> => {
    const res = await merchantApi.createMemo(newMemo, merchantCode);
    if (!res.ok) {
      showToast(res.error || `Failed to save memo template ${newMemo.code}.`);
      return false;
    }
    await queryClient.invalidateQueries({
      queryKey: merchantQueryKeys.memos(merchantCode),
    });
    showToast(`Memo template ${res.data?.code || newMemo.code} saved to database!`);
    return true;
  };

  const updateMemo = async (id: string, updatedMemo: ResellerMemo): Promise<boolean> => {
    const res = await merchantApi.updateMemo(id, updatedMemo, merchantCode);
    if (!res.ok) {
      showToast(res.error || `Failed to update memo template ${updatedMemo.code}.`);
      return false;
    }
    await queryClient.invalidateQueries({
      queryKey: merchantQueryKeys.memos(merchantCode),
    });
    showToast(`Memo template ${res.data?.code || updatedMemo.code} updated!`);
    return true;
  };

  const setDefaultMemo = async (id: string): Promise<boolean> => {
    const res = await merchantApi.setDefaultMemo(id, merchantCode);
    if (!res.ok) {
      showToast(res.error || 'Failed to update default memo design.');
      return false;
    }
    await queryClient.invalidateQueries({
      queryKey: merchantQueryKeys.memos(merchantCode),
    });
    showToast('Default memo design updated.');
    return true;
  };

  const deleteMemo = async (id: string): Promise<boolean> => {
    const res = await merchantApi.deleteMemo(id, merchantCode);
    if (!res.ok) {
      showToast(res.error || 'Failed to delete memo design.');
      return false;
    }
    await queryClient.invalidateQueries({
      queryKey: merchantQueryKeys.memos(merchantCode),
    });
    showToast('Memo design deleted.');
    return true;
  };

  const addCategory = (item: { name: string; description?: string; subcategories?: string[] }) => {
    const slug = item.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const newCat: MerchantCategoryItem = {
      id: `cat-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: item.name.trim(),
      slug: slug || `cat-${Date.now()}`,
      description: item.description?.trim(),
      createdAt: new Date().toISOString(),
      subcategories: (item.subcategories || []).map((subName) => ({
        id: `sub-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        name: subName.trim(),
        slug: subName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, ''),
        createdAt: new Date().toISOString(),
      })),
    };
    setCategories((prev) => {
      const next = [newCat, ...prev];
      if (merchantCode) saveMerchantCategoriesForCode(merchantCode, next);
      return next;
    });
    showToast(`Category "${newCat.name}" added successfully.`);
  };

  const updateCategory = (id: string, updated: Partial<MerchantCategoryItem>) => {
    setCategories((prev) => {
      const next = prev.map((c) => (c.id === id ? { ...c, ...updated } : c));
      if (merchantCode) saveMerchantCategoriesForCode(merchantCode, next);
      return next;
    });
    showToast('Category updated.');
  };

  const deleteCategory = (id: string) => {
    setCategories((prev) => {
      const target = prev.find((c) => c.id === id);
      const next = prev.filter((c) => c.id !== id);
      if (merchantCode) saveMerchantCategoriesForCode(merchantCode, next);
      if (target) {
        showToast(`Category "${target.name}" removed.`);
      }
      return next;
    });
  };

  const addSubcategory = (
    categoryId: string,
    subcategory: { name: string; description?: string }
  ) => {
    const slug = subcategory.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const newSub: MerchantSubcategoryItem = {
      id: `sub-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: subcategory.name.trim(),
      slug: slug || `sub-${Date.now()}`,
      description: subcategory.description?.trim(),
      createdAt: new Date().toISOString(),
    };
    setCategories((prev) => {
      const next = prev.map((c) =>
        c.id === categoryId ? { ...c, subcategories: [...c.subcategories, newSub] } : c
      );
      if (merchantCode) saveMerchantCategoriesForCode(merchantCode, next);
      return next;
    });
    showToast(`Sub-category "${newSub.name}" added.`);
  };

  const updateSubcategory = (
    categoryId: string,
    subcategoryId: string,
    updated: Partial<MerchantSubcategoryItem>
  ) => {
    setCategories((prev) => {
      const next = prev.map((c) =>
        c.id === categoryId
          ? {
              ...c,
              subcategories: c.subcategories.map((s) =>
                s.id === subcategoryId ? { ...s, ...updated } : s
              ),
            }
          : c
      );
      if (merchantCode) saveMerchantCategoriesForCode(merchantCode, next);
      return next;
    });
    showToast('Sub-category updated.');
  };

  const deleteSubcategory = (categoryId: string, subcategoryId: string) => {
    setCategories((prev) => {
      const next = prev.map((c) =>
        c.id === categoryId
          ? {
              ...c,
              subcategories: c.subcategories.filter((s) => s.id !== subcategoryId),
            }
          : c
      );
      if (merchantCode) saveMerchantCategoriesForCode(merchantCode, next);
      return next;
    });
    showToast('Sub-category removed.');
  };

  return (
    <MerchantContext.Provider
      value={{
        profile,
        products,
        orders,
        memoList,
        asns,
        stockRequests,
        stockManageRequests,
        isLoadingOrders: ordersQuery.isLoading,
        isLoadingProducts: productsQuery.isLoading,
        isLoadingMemos: memosQuery.isLoading,
        isLoadingProfile: profileQuery.isLoading,
        ordersError: ordersQuery.error ? (ordersQuery.error as Error).message : null,
        productsError: productsQuery.error ? (productsQuery.error as Error).message : null,
        memosError: memosQuery.error ? (memosQuery.error as Error).message : null,
        profileError: profileQuery.error ? (profileQuery.error as Error).message : null,
        refetchAll,
        refreshStockManageRequests,
        toastMessage,
        isMobileSidebarOpen,
        setIsMobileSidebarOpen,
        showToast,
        clearToast,
        updateProfile,
        adjustStock,
        deleteProduct,
        addProducts,
        updateProduct,
        toggleProductStatus,
        bulkUpdateStatus,
        bulkDeleteProducts,
        requestStockAdd,
        requestStockOperation,
        manageProductVariantsAndStock,
        cancelStockManageRequest,
        requestEditAccess,
        cancelPendingEdit,
        approveStockRequest,
        cancelStockRequest,
        createOrder,
        syncLocalOrdersToDatabase,
        cancelOrder,
        updateOrderStatus,
        createAsn,
        saveMemo,
        updateMemo,
        setDefaultMemo,
        deleteMemo,
        categories,
        addCategory,
        updateCategory,
        deleteCategory,
        addSubcategory,
        updateSubcategory,
        deleteSubcategory,
      }}
    >
      {children}
    </MerchantContext.Provider>
  );
}

export function useMerchant() {
  const context = useContext(MerchantContext);
  if (!context) {
    throw new Error('useMerchant must be used within a MerchantProvider');
  }
  return context;
}
