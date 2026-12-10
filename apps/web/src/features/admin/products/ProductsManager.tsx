'use client';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Package, CheckCircle2, Plus, MapPin, ShieldCheck } from 'lucide-react';
import {
  InboundStockReplenishment,
  StockWithdrawalRequest,
  StockMovementRecord,
  UnifiedApprovalItem,
  WarehouseBin,
  WarehouseProductItem,
  WarehouseProductSubTab,
} from './types';
import {
  INITIAL_BINS,
  INITIAL_PRODUCTS,
  INITIAL_STOCK_REPLENISHMENTS,
  INITIAL_STOCK_WITHDRAWALS,
  INITIAL_STOCK_MOVEMENTS,
  STORAGE_KEY_BINS,
  STORAGE_KEY_PRODUCTS,
  STORAGE_KEY_STOCK_REQUESTS,
  STORAGE_KEY_STOCK_WITHDRAWALS,
  STORAGE_KEY_STOCK_LEDGER,
  cleanBinCode,
  generateDigitalProofHash,
} from './mockData';
import { ProductsStatsOverview } from './components/ProductsStatsOverview';
import { ProductsCatalogTab } from './components/tabs/ProductsCatalogTab';
import { ProductsApprovalTab } from './components/tabs/ProductsApprovalTab';
import { WarehouseBinsTab } from './components/tabs/WarehouseBinsTab';
import { WarehouseStockLedgerTab } from './components/tabs/WarehouseStockLedgerTab';
import { authorizedPortalFetch } from '@/lib/warehouseSync';
import { StockAdjustModal } from './components/modals/StockAdjustModal';
import { ApprovalActionModal } from './components/modals/ApprovalActionModal';
import { AcceptStockModal } from './components/modals/AcceptStockModal';
import { RestockIntakeModal } from './components/modals/RestockIntakeModal';
import { BulkSlotAssignment } from './components/modals/BulkApprovalModal';
import { AddProductModal } from './components/modals/AddProductModal';
import { CreateBinModal } from './components/modals/CreateBinModal';
import {
  reconcileAdminProductsWithMerchant,
  syncAdminProductsToMerchant,
  approveProductInDatabase,
  shiftProductBinInDatabase,
  syncProductBinToCachedOrders,
  acceptStockInDatabase,
  syncProductStatusToDatabase,
  deleteProductFromDatabase,
  rejectProductInDatabase,
  reviewProductRevisionInDatabase,
} from '@/lib/warehouseSync';
import {
  extractPendingEditFromApiProduct,
  applyRevisionSnapshotToWarehouseProduct,
} from '@/lib/productRevision';
import { ProductRevisionReviewModal } from '@/features/shared';

export interface ProductsManagerProps {
  activeTab?: WarehouseProductSubTab;
  onTabChange?: (tab: WarehouseProductSubTab) => void;
}

export function ProductsManager({
  activeTab = 'all',
  onTabChange,
}: ProductsManagerProps) {
  const [subTab, setSubTab] = useState<WarehouseProductSubTab>(activeTab as any);
  const [catalogTab, setCatalogTab] = useState<any>(() => {
    const t = (activeTab || '').toUpperCase();
    if (t === 'APPROVAL') return 'APPROVAL';
    if (t === 'EDIT_APPROVAL') return 'EDIT_APPROVAL';
    if (t === 'RESTOCK') return 'RESTOCK';
    if (t === 'PUBLIC') return 'PUBLIC';
    if (t === 'OUT_OF_STOCK') return 'OUT_OF_STOCK';
    if (t === 'DRAFT') return 'DRAFT';
    return 'ALL';
  });

  useEffect(() => {
    const t = (activeTab || '').toUpperCase();
    if (t === 'APPROVAL') setCatalogTab('APPROVAL');
    else if (t === 'EDIT_APPROVAL') setCatalogTab('EDIT_APPROVAL');
    else if (t === 'RESTOCK') setCatalogTab('RESTOCK');
    else if (t === 'PUBLIC') setCatalogTab('PUBLIC');
    else if (t === 'OUT_OF_STOCK') setCatalogTab('OUT_OF_STOCK');
    else if (t === 'DRAFT') setCatalogTab('DRAFT');
    else if (t === 'ALL') setCatalogTab('ALL');
  }, [activeTab]);

  const handleCatalogTabChange = (tab: any) => {
    setCatalogTab(tab);
    onTabChange?.(tab.toLowerCase());
  };

  const handleBulkApproveProducts = (productIds: string[]) => {
    const idSet = new Set(productIds);
    setProducts((prev) => {
      const next = prev.map((p) => {
        if (!idSet.has(p.id)) return p;
        const validBin = p.binCode && p.binCode !== 'Pending Approval' ? p.binCode : bins[0]?.code || 'A-01-02';
        return {
          ...p,
          status: 'APPROVED' as const,
          isDraft: false,
          binCode: validBin,
          submittedAt: 'Approved just now',
        };
      });
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {}
      return next;
    });
    triggerToast(`Approved & published ${productIds.length} product(s).`);
    productIds.forEach((pid) => {
      const prod = products.find((p) => p.id === pid);
      const validBin = prod?.binCode && prod.binCode !== 'Pending Approval' ? prod.binCode : bins[0]?.code || 'A-01-02';
      approveProductInDatabase(pid, validBin, prod?.stock || 0, (prod?.stock || 0) > 0);
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleBulkApproveWithSlots = (assignments: BulkSlotAssignment[]) => {
    const slotMap = new Map<string, BulkSlotAssignment>();
    assignments.forEach((a) => slotMap.set(a.productId, a));

    setProducts((prev) => {
      const next = prev.map((p) => {
        const slot = slotMap.get(p.id);
        if (!slot) return p;
        return {
          ...p,
          status: 'APPROVED' as const,
          isDraft: false,
          binCode: slot.binCode,
          stock: slot.qty,
          submittedAt: 'Approved just now',
        };
      });
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {}
      return next;
    });

    assignments.forEach((a) => {
      approveProductInDatabase(a.productId, a.binCode, a.qty, a.qty > 0);
      const prod = products.find((p) => p.id === a.productId);
      if (prod) {
        appendStockMovement({
          type: 'INITIAL_INTAKE',
          merchantCode: prod.merchantCode,
          merchantName: prod.merchantName,
          productId: prod.id,
          productTitle: prod.title,
          sku: prod.fullSku,
          deltaQty: a.qty,
          previousStock: 0,
          newStock: a.qty,
          binCode: a.binCode,
          referenceDocType: 'INWARD_CHALLAN',
          referenceNumber: `CHL-${Date.now().toString().slice(-6)}`,
          operator: 'Warehouse Receiving Officer',
          carrierOrCourier: 'Initial Catalog Intake Consignment',
          notes: `Bulk approved and slotted ${a.qty} units into Bin ${a.binCode}.`,
        });
      }
    });

    triggerToast(`Approved & slotted ${assignments.length} product(s) into warehouse bins.`);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleBulkApproveRequests = (requestIds: string[]) => {
    const idSet = new Set(requestIds);
    setStockReplenishments((prev) => {
      const next = prev.map((r) =>
        idSet.has(r.id) || idSet.has(r.productId) ? { ...r, status: 'APPROVED' as const } : r
      );
      try {
        localStorage.setItem(STORAGE_KEY_STOCK_REQUESTS, JSON.stringify(next));
      } catch {}
      return next;
    });

    setStockWithdrawals((prev) => {
      const next = prev.map((w) =>
        idSet.has(w.id) || idSet.has(w.productId) ? { ...w, status: 'APPROVED' as const } : w
      );
      try {
        localStorage.setItem(STORAGE_KEY_STOCK_WITHDRAWALS, JSON.stringify(next));
      } catch {}
      return next;
    });

    setProducts((prev) => {
      const next = prev.map((p) => {
        let currentStock = p.stock;
        const matchingRepl = stockReplenishments.find(
          (r) => (idSet.has(r.id) || idSet.has(r.productId)) && (r.productId === p.id || r.productSku === p.fullSku)
        );
        if (matchingRepl) {
          currentStock += matchingRepl.requestedQty;
        }
        const matchingWith = stockWithdrawals.find(
          (w) => (idSet.has(w.id) || idSet.has(w.productId)) && (w.productId === p.id || w.productSku === p.fullSku)
        );
        if (matchingWith) {
          currentStock = Math.max(0, currentStock - matchingWith.withdrawQty);
        }
        return { ...p, stock: currentStock };
      });
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {}
      return next;
    });

    triggerToast(`Approved ${requestIds.length} inventory request(s).`);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleBulkRejectRequests = (requestIds: string[]) => {
    const idSet = new Set(requestIds);
    setStockReplenishments((prev) => {
      const next = prev.map((r) =>
        idSet.has(r.id) || idSet.has(r.productId) ? { ...r, status: 'REJECTED' as const } : r
      );
      try {
        localStorage.setItem(STORAGE_KEY_STOCK_REQUESTS, JSON.stringify(next));
      } catch {}
      return next;
    });

    setStockWithdrawals((prev) => {
      const next = prev.map((w) =>
        idSet.has(w.id) || idSet.has(w.productId) ? { ...w, status: 'REJECTED' as const } : w
      );
      try {
        localStorage.setItem(STORAGE_KEY_STOCK_WITHDRAWALS, JSON.stringify(next));
      } catch {}
      return next;
    });

    triggerToast(`Declined ${requestIds.length} inventory request(s).`);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleBulkRejectProducts = (productIds: string[]) => {
    const idSet = new Set(productIds);
    const reason = 'Bulk rejected by admin';
    const targetProducts = products.filter((p) => idSet.has(p.id));

    const nextProducts = products.map((p) =>
      idSet.has(p.id)
        ? { ...p, status: 'REJECTED' as const, isDraft: false, rejectionReason: reason }
        : p
    );
    setProducts(nextProducts);
    try {
      localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(nextProducts));
      syncAdminProductsToMerchant(nextProducts);
    } catch {}
    triggerToast(`Rejected ${productIds.length} product submission(s).`);

    Promise.all(
      targetProducts.map((p) => rejectProductInDatabase(p.id, reason))
    ).finally(() => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
        );
      }
    });
  };
  const [products, setProducts] = useState<WarehouseProductItem[]>(INITIAL_PRODUCTS);
  const [bins, setBins] = useState<WarehouseBin[]>(INITIAL_BINS);
  const [stockReplenishments, setStockReplenishments] = useState<InboundStockReplenishment[]>(
    INITIAL_STOCK_REPLENISHMENTS
  );
  const [stockWithdrawals, setStockWithdrawals] = useState<StockWithdrawalRequest[]>(
    INITIAL_STOCK_WITHDRAWALS
  );
  const [stockMovements, setStockMovements] = useState<StockMovementRecord[]>(
    INITIAL_STOCK_MOVEMENTS
  );
  const [hydrated, setHydrated] = useState(false);

  // Toast Banner
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const triggerToast = (msg: string) => {
    setBannerMessage(msg);
    setTimeout(() => {
      setBannerMessage((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  // Modals
  const [stockAdjustProduct, setStockAdjustProduct] = useState<WarehouseProductItem | null>(null);
  const [acceptStockProduct, setAcceptStockProduct] = useState<WarehouseProductItem | null>(null);
  const [approvalModalData, setApprovalModalData] = useState<{
    mode: 'APPROVE' | 'REJECT';
    product: WarehouseProductItem;
    selectedBin: string;
  } | null>(null);
  const [restockModalData, setRestockModalData] = useState<InboundStockReplenishment | null>(null);
  const [addProductModalOpen, setAddProductModalOpen] = useState(false);
  const [newBinModalOpen, setNewBinModalOpen] = useState(false);
  const [revisionReviewTarget, setRevisionReviewTarget] = useState<{
    product: WarehouseProductItem;
    rejectMode: boolean;
  } | null>(null);

  // Hydrate & sync with localStorage
  useEffect(() => {
    const loadFromStorage = () => {
      try {
        const savedProds = localStorage.getItem(STORAGE_KEY_PRODUCTS);
        let baseProds = INITIAL_PRODUCTS;
        if (savedProds) {
          const parsed = JSON.parse(savedProds);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const healed = parsed.map((p: any) => {
              const init = INITIAL_PRODUCTS.find((ip) => ip.id === p.id || ip.fullSku === p.fullSku);
              const isDraft = p.status === 'DRAFT' || Boolean(p.isDraft);
              const isPending = !isDraft && p.status === 'PENDING_APPROVAL';
              const isRejected = !isDraft && p.status === 'REJECTED';
              const cleanedBin = isPending
                ? p.binCode || 'Pending Approval'
                : cleanBinCode(p.binCode) || (init ? cleanBinCode(init.binCode) : 'A-01-02');
              const safeStock = typeof p.stock === 'number' && !isNaN(p.stock) ? p.stock : (init?.stock ?? 100);
              const safeStatus = isDraft
                ? ('DRAFT' as const)
                : isPending
                ? ('PENDING_APPROVAL' as const)
                : isRejected
                ? ('REJECTED' as const)
                : ('APPROVED' as const);
              return {
                ...p,
                binCode: cleanedBin,
                stock: safeStock,
                status: safeStatus,
                isDraft,
              };
            });
            baseProds = healed;
          }
        } else {
          localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(INITIAL_PRODUCTS));
        }
        const reconciled = reconcileAdminProductsWithMerchant(baseProds);
        setProducts(reconciled);

        // Fetch products directly from PostgreSQL backend to ensure all merchant uploads are present
        authorizedPortalFetch(`${API_BASE}/inventory/products`, { portal: 'admin' })
          .then((res) => (res.ok ? res.json() : null))
          .then((backendProds) => {
            if (backendProds && Array.isArray(backendProds) && backendProds.length > 0) {
              const mappedBackend: WarehouseProductItem[] = backendProds.map((p: any) => {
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
                const totalStock = variants.reduce((sum: number, v: any) => {
                  return sum + computeVariantStock(v);
                }, 0);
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
                const mName = p.merchant?.businessName || `Merchant (${mCode})`;
                const rawDbStatus = (p.status || '').trim().toUpperCase();
                const rawLifecycleStatus = (p.lifecycleStatus || '').trim().toUpperCase();
                const isDraft = rawDbStatus === 'DRAFT';
                const isRejected = !isDraft && (rawDbStatus === 'REJECTED' || rawLifecycleStatus === 'REJECTED');
                const isPending =
                  !isDraft &&
                  !isRejected &&
                  (rawDbStatus === 'PENDING_APPROVAL' ||
                    (!rawDbStatus && variants.some((v: any) => v.defaultBinCode === 'Pending Approval')));
                const isApproved =
                  !isDraft &&
                  !isRejected &&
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

                const computedStatus = isDraft
                  ? ('DRAFT' as const)
                  : isRejected
                    ? ('REJECTED' as const)
                    : isPending
                      ? ('PENDING_APPROVAL' as const)
                      : ('STOCK_STORED' as const);

                const hasValidAssignedBin =
                  Boolean(firstVariant?.defaultBinCode) &&
                  firstVariant.defaultBinCode !== 'Pending Approval' &&
                  firstVariant.defaultBinCode !== 'Assigned on intake';

                const assignedBin = hasValidAssignedBin && (isApproved || isDraft || totalStock > 0)
                  ? firstVariant.defaultBinCode
                  : isApproved
                    ? 'A-01-02'
                    : 'Pending Approval';

                const stockAccepted = isApproved;
                const stockStatus = isApproved
                  ? totalStock > 0
                    ? ('IN_STOCK' as const)
                    : ('OUT_OF_STOCK' as const)
                  : undefined;

                const variantParts = (firstVariant?.title || '').split(/[/•·|-]/).map((s: string) => s.trim());
                const color = firstVariant?.attributes?.color || variantParts[0] || 'Standard';
                const size = firstVariant?.attributes?.size || variantParts[1] || 'Standard';
                const revInfo = extractPendingEditFromApiProduct(p);
                const rawAllColors = (firstVariant?.attributes as any)?.allColors;
                const variantColorNames = Array.from(
                  new Set(
                    variants
                      .map((v: any) => v.attributes?.color || v.title?.split('/')[0]?.trim() || '')
                      .filter((c: string) => Boolean(c && c.trim()))
                  )
                ) as string[];
                const variantColorKeySet = new Set(
                  variantColorNames.map((c) => c.trim().toLowerCase())
                );
                const filteredStoredColors =
                  Array.isArray(rawAllColors) && rawAllColors.length > 0
                    ? rawAllColors.filter(
                        (sc: any) =>
                          sc?.name &&
                          (variantColorKeySet.size === 0 ||
                            variantColorKeySet.has(String(sc.name).trim().toLowerCase()))
                      )
                    : [];
                const storedColorKeys = new Set(
                  filteredStoredColors.map((sc: any) => String(sc.name).trim().toLowerCase())
                );
                const missingVariantColors = variantColorNames
                  .filter((cName) => !storedColorKeys.has(cName.trim().toLowerCase()))
                  .map((cName, idx) => ({
                    id: `c-${filteredStoredColors.length + idx}`,
                    name: cName,
                    hex: '#64748b',
                  }));
                const derivedColors = [...filteredStoredColors, ...missingVariantColors];

                return {
                  id: p.id,
                  title: p.title,
                  category: (firstVariant?.attributes as any)?.category || 'Fashion',
                  merchantCode: mCode,
                  merchantName: mName,
                  shortSku: p.baseSku,
                  fullSku: firstVariant?.sku || `${mCode}-${p.baseSku}-STD`,
                  color,
                  size,
                  binCode: assignedBin,
                  stock: totalStock,
                  stockAccepted,
                  stockStatus,
                  price: Number(firstVariant?.price) || 0,
                  status: computedStatus,
                  isDraft,
                  isSuspended: Boolean(p.isSuspended),
                  rejectionReason: p.rejectionReason || undefined,
                  editState: revInfo.editState,
                  pendingEdit: revInfo.pendingEdit,
                  lastEditRejectionReason: revInfo.lastEditRejectionReason,
                  submittedAt: new Date(p.createdAt || Date.now()).toLocaleDateString('en-GB', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  }),
                  imageUrl:
                    p.imageUrl ||
                    (Array.isArray(p.images) ? p.images.find(Boolean) : '') ||
                    variants.find((v: any) => v.imageUrl)?.imageUrl ||
                    '',
                  images: p.images || [],
                  barcode: firstVariant?.barcode || '',
                  description: p.description,
                  colors: derivedColors,
                  sizes: (firstVariant?.attributes as any)?.sizes || [],
                  variantsList: variants.map((v: any) => {
                    return {
                      id: v.id,
                      variantSku: v.sku,
                      color: v.attributes?.color || v.title?.split('/')[0]?.trim() || '',
                      size: v.attributes?.size || v.title?.split('/')[1]?.trim() || '',
                      stock: computeVariantStock(v),
                      imageUrl: v.imageUrl || p.imageUrl || '',
                    };
                  }),
                };
              });

              setProducts((prev) => {
                // Keep only built-in demo products from INITIAL_PRODUCTS that aren't already in DB;
                // all real DB products come strictly from PostgreSQL (mappedBackend) so deleted DB rows are purged.
                const initialIds = new Set(INITIAL_PRODUCTS.map((ip) => ip.id));
                const backendById = new Set(mappedBackend.map((bp) => bp.id));
                const backendBySku = new Set(mappedBackend.map((bp) => bp.fullSku));
                const retainedDemo = prev.filter(
                  (cp) => initialIds.has(cp.id) && !backendById.has(cp.id) && !backendBySku.has(cp.fullSku)
                );
                const prevById = new Map(prev.map((cp) => [cp.id, cp]));
                const mergedBackend = mappedBackend.map((bp) => {
                  const existing = prevById.get(bp.id);
                  return existing
                    ? {
                        ...existing,
                        ...bp,
                        status: bp.status,
                        isDraft: bp.isDraft,
                        editState: bp.editState ?? null,
                        pendingEdit: bp.pendingEdit ?? null,
                        lastEditRejectionReason: bp.lastEditRejectionReason,
                      }
                    : bp;
                });
                const next = [...mergedBackend, ...retainedDemo];
                try {
                  localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
                  syncAdminProductsToMerchant(next);
                } catch {}
                return next;
              });
            }
          })
          .catch(() => {});

        const savedBins = localStorage.getItem(STORAGE_KEY_BINS);
        if (savedBins) {
          const parsedBins = JSON.parse(savedBins);
          if (Array.isArray(parsedBins) && parsedBins.length > 0) {
            const healedBins = parsedBins.map((b: any) => ({
              ...b,
              code: cleanBinCode(b.code),
            }));
            setBins(healedBins);
            localStorage.setItem(STORAGE_KEY_BINS, JSON.stringify(healedBins));
          } else {
            setBins(INITIAL_BINS);
            localStorage.setItem(STORAGE_KEY_BINS, JSON.stringify(INITIAL_BINS));
          }
        } else {
          localStorage.setItem(STORAGE_KEY_BINS, JSON.stringify(INITIAL_BINS));
        }

        const savedReqs = localStorage.getItem(STORAGE_KEY_STOCK_REQUESTS);
        if (savedReqs) {
          const parsedReqs = JSON.parse(savedReqs);
          if (Array.isArray(parsedReqs) && parsedReqs.length > 0) {
            setStockReplenishments(parsedReqs);
          }
        } else {
          localStorage.setItem(
            STORAGE_KEY_STOCK_REQUESTS,
            JSON.stringify(INITIAL_STOCK_REPLENISHMENTS)
          );
        }

        const savedWths = localStorage.getItem(STORAGE_KEY_STOCK_WITHDRAWALS);
        if (savedWths) {
          const parsedWths = JSON.parse(savedWths);
          if (Array.isArray(parsedWths) && parsedWths.length > 0) {
            setStockWithdrawals(parsedWths);
          }
        } else {
          localStorage.setItem(
            STORAGE_KEY_STOCK_WITHDRAWALS,
            JSON.stringify(INITIAL_STOCK_WITHDRAWALS)
          );
        }

        const savedLedger = localStorage.getItem(STORAGE_KEY_STOCK_LEDGER);
        if (savedLedger) {
          const parsedLedger = JSON.parse(savedLedger);
          if (Array.isArray(parsedLedger) && parsedLedger.length > 0) {
            setStockMovements(parsedLedger);
          } else {
            setStockMovements(INITIAL_STOCK_MOVEMENTS);
            localStorage.setItem(STORAGE_KEY_STOCK_LEDGER, JSON.stringify(INITIAL_STOCK_MOVEMENTS));
          }
        } else {
          localStorage.setItem(
            STORAGE_KEY_STOCK_LEDGER,
            JSON.stringify(INITIAL_STOCK_MOVEMENTS)
          );
        }
      } catch {
        // ignore storage errors
      }
      setHydrated(true);
    };

    loadFromStorage();

    const handleWarehouseSync = (e: Event) => {
      const ce = e as CustomEvent;
      // Do not sync if this event was dispatched by this component itself
      if (ce.detail?.source === 'ProductsManager') return;
      loadFromStorage();
    };

    window.addEventListener('fulfillio-warehouse-sync', handleWarehouseSync);
    window.addEventListener('storage', handleWarehouseSync);
    return () => {
      window.removeEventListener('fulfillio-warehouse-sync', handleWarehouseSync);
      window.removeEventListener('storage', handleWarehouseSync);
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(products));
      syncAdminProductsToMerchant(products);
    } catch {
      // ignore
    }
  }, [products, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY_BINS, JSON.stringify(bins));
    } catch {
      // ignore
    }
  }, [bins, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY_STOCK_REQUESTS, JSON.stringify(stockReplenishments));
    } catch {
      // ignore
    }
  }, [stockReplenishments, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY_STOCK_WITHDRAWALS, JSON.stringify(stockWithdrawals));
    } catch {
      // ignore
    }
  }, [stockWithdrawals, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY_STOCK_LEDGER, JSON.stringify(stockMovements));
    } catch {
      // ignore
    }
  }, [stockMovements, hydrated]);

  const appendStockMovement = (
    movement: Omit<StockMovementRecord, 'id' | 'timestamp' | 'digitalProofHash' | 'verifiedAt'>
  ) => {
    const now = new Date();
    const timeStr = `${now.toLocaleDateString('en-CA')} ${now.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    const id = `PRF-${now.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const hash = generateDigitalProofHash(`${id}-${movement.sku}-${movement.deltaQty}-${timeStr}`);
    const newRecord: StockMovementRecord = {
      ...movement,
      id,
      timestamp: timeStr,
      digitalProofHash: hash,
      verifiedAt: timeStr,
    };
    setStockMovements((prev) => [newRecord, ...prev]);
  };

  useEffect(() => {
    setSubTab(activeTab);
  }, [activeTab]);

  const handleSelectTab = (tab: WarehouseProductSubTab) => {
    setSubTab(tab);
    onTabChange?.(tab);
  };

  const handleAdjustStock = (productId: string, delta: number) => {
    const prod = products.find((p) => p.id === productId);
    if (prod && delta !== 0) {
      const prev = prod.stock;
      const nextSt = Math.max(0, prod.stock + delta);
      appendStockMovement({
        type: 'AUDIT_ADJUSTMENT',
        merchantCode: prod.merchantCode,
        merchantName: prod.merchantName,
        productId: prod.id,
        productTitle: prod.title,
        sku: prod.fullSku,
        deltaQty: nextSt - prev,
        previousStock: prev,
        newStock: nextSt,
        binCode: prod.binCode,
        referenceDocType: 'INTERNAL_AUDIT',
        referenceNumber: `AUD-${Date.now().toString().slice(-6)}`,
        operator: 'Warehouse Inventory Controller',
        carrierOrCourier: 'Internal Shelf Cycle Count',
        notes: `Manual stock adjustment of ${delta > 0 ? `+${delta}` : delta} pcs.`,
      });
    }

    setProducts((prev) => {
      const next = prev.map((p) =>
        p.id === productId ? { ...p, stock: Math.max(0, p.stock + delta) } : p
      );
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleSaveVariantStocks = (
    productId: string,
    updatedVariants: {
      id: string;
      variantSku: string;
      color?: string;
      size?: string;
      attributeName?: string;
      attributeValue?: string;
      stock: number;
    }[],
    totalStock: number,
    reason?: string
  ) => {
    setProducts((prev) => {
      const next = prev.map((p) =>
        p.id === productId
          ? {
              ...p,
              stock: totalStock,
              variantsList: updatedVariants,
            }
          : p
      );
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        localStorage.setItem(
          `fulfillio_variants_${productId}`,
          JSON.stringify(
            updatedVariants.map((v) => ({
              id: v.id,
              sku: v.variantSku,
              colorName: v.color || 'Standard',
              colorHex: '#ea580c',
              size: v.size || v.attributeValue || 'Standard',
              binCode: 'A-01-01',
              stock: v.stock,
              reserved: 0,
              available: v.stock,
            }))
          )
        );
        syncAdminProductsToMerchant(next);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
          );
        }
      } catch {
        // ignore
      }
      return next;
    });

    const target = products.find((p) => p.id === productId);
    triggerToast(
      `Stock updated for "${target?.title || productId}" to ${totalStock} pcs across ${updatedVariants.length} variants.`
    );
    setStockAdjustProduct(null);
  };

  const handleChangeProductBin = async (productId: string, nextBinCode: string) => {
    const prod = products.find((p) => p.id === productId);
    const previousBin = prod?.binCode || 'A-01-02';
    const normalizedBin = nextBinCode.trim().toUpperCase();
    if (!normalizedBin || normalizedBin === previousBin) return;

    setProducts((prev) => {
      const next = prev.map((p) => (p.id === productId ? { ...p, binCode: normalizedBin } : p));
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {
        // ignore
      }
      return next;
    });

    const result = await shiftProductBinInDatabase(productId, normalizedBin);
    if (!result.ok) {
      // Revert optimistic UI update if backend persistence failed
      setProducts((prev) => {
        const reverted = prev.map((p) => (p.id === productId ? { ...p, binCode: previousBin } : p));
        try {
          localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(reverted));
          syncAdminProductsToMerchant(reverted);
        } catch {
          // ignore
        }
        return reverted;
      });
      triggerToast(result.error || `Failed to shift bin for ${prod?.fullSku || productId} to ${normalizedBin}.`);
      return;
    }

    if (prod) {
      syncProductBinToCachedOrders(prod, normalizedBin);
      triggerToast(`Shifted bin location for ${prod.fullSku} from ${previousBin} to ${normalizedBin}`);
    }
  };

  // Direct One-Click Approval for a Pending Product -> Moves status directly to "Published"
  const handleApproveToAwaitingStock = (productId: string, binCode?: string) => {
    const target = products.find((p) => p.id === productId);
    if (!target) return;
    const assignedBin =
      binCode ||
      (target.binCode && target.binCode !== 'Pending Approval' && target.binCode !== 'Assigned on intake'
        ? target.binCode
        : bins[0]?.code || 'A-01-02');
    const approvedQty = target.stock || 0;

    setProducts((prev) => {
      const next = prev.map((p) =>
        p.id === productId
          ? {
              ...p,
              status: 'STOCK_STORED' as const,
              isDraft: false,
              binCode: assignedBin,
              stock: approvedQty,
              stockAccepted: true,
              stockStatus: approvedQty > 0 ? ('IN_STOCK' as const) : ('OUT_OF_STOCK' as const),
              submittedAt: 'Approved just now',
            }
          : p
      );
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {}
      return next;
    });

    approveProductInDatabase(productId, assignedBin, approvedQty, true);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }

    triggerToast(`Product "${target.title}" approved & published!`);
  };

  // Confirm Approval for a New Catalog Product or Draft-to-Publish Request
  const handleConfirmApproval = (
    mode: 'APPROVE' | 'REJECT',
    product: WarehouseProductItem,
    finalQty: number,
    finalBin: string,
    acceptStockNow?: boolean,
    rejectionReason?: string,
    variantStocks?: Record<string, number>,
    qcNotes?: string,
    declaredQty?: number
  ) => {
    setApprovalModalData(null);
    if (mode === 'APPROVE') {
      const isStockAccepted = acceptStockNow !== false;
      const actualStock = isStockAccepted ? finalQty : 0;
      const cleanQcNotes = qcNotes?.trim() || undefined;
      const resolvedDeclared =
        typeof declaredQty === 'number' ? declaredQty : product.stock;
      const approvedAtIso = new Date().toISOString();

      setProducts((prev) => {
        const next = prev.map((p) => {
          if (p.id === product.id) {
            const updatedVariants = (p.variantsList || []).map((v) => {
              const vKey = v.id || v.variantSku;
              const newVStock =
                variantStocks && variantStocks[vKey] !== undefined
                  ? variantStocks[vKey]
                  : variantStocks && variantStocks[v.variantSku] !== undefined
                  ? variantStocks[v.variantSku]
                  : v.stock;
              return {
                ...v,
                stock: isStockAccepted ? newVStock : 0,
              };
            });

            return {
              ...p,
              status: 'STOCK_STORED' as const,
              isDraft: false,
              binCode: finalBin,
              stock: actualStock,
              stockAccepted: true,
              stockStatus: actualStock > 0 ? ('IN_STOCK' as const) : ('OUT_OF_STOCK' as const),
              variantsList: updatedVariants.length > 0 ? updatedVariants : p.variantsList,
              qcInspectionNotes: cleanQcNotes ?? p.qcInspectionNotes,
              declaredStock: resolvedDeclared,
              acceptedStock: actualStock,
              approvedAt: approvedAtIso,
              submittedAt: 'Approved just now',
            };
          }
          return p;
        });
        try {
          localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
          syncAdminProductsToMerchant(next);
        } catch {
          // ignore
        }
        return next;
      });

      // Persist directly to PostgreSQL database
      approveProductInDatabase(
        product.id,
        finalBin,
        actualStock,
        isStockAccepted,
        variantStocks,
        cleanQcNotes,
        resolvedDeclared
      );

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
        );
      }

      triggerToast(
        `Product "${product.title}" approved! Stored ${actualStock} units in Bin ${finalBin}.`
      );
    } else {
      const reason = rejectionReason?.trim() || 'Rejected by admin';
      const nextProducts = products.map((p) =>
        p.id === product.id
          ? { ...p, status: 'REJECTED' as const, isDraft: false, rejectionReason: reason }
          : p
      );
      setProducts(nextProducts);
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(nextProducts));
        syncAdminProductsToMerchant(nextProducts);
      } catch {
        // ignore
      }
      triggerToast(`Rejected product submission "${product.title}" (${product.fullSku}).`);
      rejectProductInDatabase(product.id, reason).finally(() => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
          );
        }
      });
    }
  };

  // Dedicated Stock Inbound Acceptance ("Accept Stock / Store Stock")
  const handleAcceptStock = (
    productId: string,
    quantity: number,
    binCode: string,
    challanOrTracking?: string,
    note?: string
  ) => {
    setAcceptStockProduct(null);
    let targetProduct: WarehouseProductItem | undefined;
    let newStockTotal = 0;

    setProducts((prev) => {
      const next = prev.map((p) => {
        if (p.id === productId) {
          targetProduct = p;
          newStockTotal = (p.stock || 0) + quantity;
          return {
            ...p,
            stock: newStockTotal,
            binCode: binCode || p.binCode,
            status: 'STOCK_STORED' as const,
            stockAccepted: true,
            stockStatus: 'IN_STOCK' as const,
          };
        }
        return p;
      });
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {}
      return next;
    });

    // Persist stock intake directly to PostgreSQL database
    acceptStockInDatabase(productId, quantity, binCode, challanOrTracking, note);

    if (targetProduct) {
      appendStockMovement({
        type: 'INITIAL_INTAKE',
        merchantCode: targetProduct.merchantCode,
        merchantName: targetProduct.merchantName,
        productId: targetProduct.id,
        productTitle: targetProduct.title,
        sku: targetProduct.fullSku,
        deltaQty: quantity,
        previousStock: targetProduct.stock || 0,
        newStock: newStockTotal,
        binCode: binCode || targetProduct.binCode,
        referenceDocType: 'INWARD_CHALLAN',
        referenceNumber: challanOrTracking || `INW-${Date.now().toString().slice(-6)}`,
        operator: 'Warehouse Inbound Officer',
        carrierOrCourier: 'Direct Merchant Inbound Consignment',
        notes: note || `Stock accepted and stored into Bin ${binCode}. Ready for merchant orders.`,
      });

      triggerToast(
        `Stock received (+${quantity} pcs) for "${targetProduct.title}" into Bin ${binCode}. Product is now Active and Published!`
      );
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }

    setApprovalModalData(null);
  };

  // Inbound Stock Restock Handlers
  const handleApproveReplenishment = (
    replenishment: InboundStockReplenishment,
    finalQty: number,
    targetBin: string
  ) => {
    let updatedStock = 0;
    setProducts((prev) => {
      const next = prev.map((p) => {
        if (p.id === replenishment.productId || p.fullSku === replenishment.productSku) {
          updatedStock = p.stock + finalQty;
          return {
            ...p,
            stock: updatedStock,
            binCode: targetBin || p.binCode,
          };
        }
        return p;
      });
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
syncAdminProductsToMerchant(next);
      } catch {
        // ignore
      }
      return next;
    });

    setStockReplenishments((prev) => {
      const next = prev.map((r) =>
        r.id === replenishment.id
          ? {
              ...r,
              status: 'APPROVED' as const,
              requestedQty: finalQty,
              binCode: targetBin,
            }
          : r
      );
      try {
        localStorage.setItem(STORAGE_KEY_STOCK_REQUESTS, JSON.stringify(next));
      } catch {}
      return next;
    });

    appendStockMovement({
      type: 'RESTOCK',
      merchantCode: replenishment.merchantCode,
      merchantName: replenishment.merchantName,
      productId: replenishment.productId,
      productTitle: replenishment.productTitle,
      sku: replenishment.productSku,
      deltaQty: finalQty,
      previousStock: replenishment.currentStock,
      newStock: replenishment.currentStock + finalQty,
      binCode: targetBin || replenishment.binCode,
      referenceDocType: 'INWARD_CHALLAN',
      referenceNumber: replenishment.trackingRef || `CHL-${Date.now().toString().slice(-6)}`,
      operator: 'Inbound Receiving Officer',
      carrierOrCourier: replenishment.trackingRef ? `Tracking: ${replenishment.trackingRef}` : 'Steadfast Courier',
      notes: replenishment.note || `Approved inbound stock replenishment of +${finalQty} units.`,
    });

    triggerToast(
      `Approved & added +${finalQty} units to "${replenishment.productTitle}" in Bin ${targetBin}. New stock: ${updatedStock} units.`
    );

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleRejectReplenishment = (
    replenishment: InboundStockReplenishment,
    reason?: string
  ) => {
    setStockReplenishments((prev) => {
      const next = prev.map((r) =>
        r.id === replenishment.id ? { ...r, status: 'REJECTED' as const } : r
      );
      try {
        localStorage.setItem(STORAGE_KEY_STOCK_REQUESTS, JSON.stringify(next));
      } catch {}
      return next;
    });

    triggerToast(`Declined restock request for "${replenishment.productTitle}".`);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  // Stock Withdrawal Handlers
  const handleApproveWithdrawal = (
    withdrawal: StockWithdrawalRequest,
    verifiedQty: number,
    dispatchNote?: string
  ) => {
    let remainingStock = 0;
    setProducts((prev) => {
      const next = prev.map((p) => {
        if (p.id === withdrawal.productId || p.fullSku === withdrawal.productSku) {
          remainingStock = Math.max(0, p.stock - verifiedQty);
          return {
            ...p,
            stock: remainingStock,
          };
        }
        return p;
      });
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
      } catch {}
      return next;
    });

    setStockWithdrawals((prev) => {
      const next = prev.map((w) =>
        w.id === withdrawal.id
          ? {
              ...w,
              status: 'APPROVED' as const,
              withdrawQty: verifiedQty,
            }
          : w
      );
      try {
        localStorage.setItem(STORAGE_KEY_STOCK_WITHDRAWALS, JSON.stringify(next));
      } catch {}
      return next;
    });

    appendStockMovement({
      type: 'WITHDRAWAL',
      merchantCode: withdrawal.merchantCode,
      merchantName: withdrawal.merchantName,
      productId: withdrawal.productId,
      productTitle: withdrawal.productTitle,
      sku: withdrawal.productSku,
      deltaQty: -verifiedQty,
      previousStock: withdrawal.currentStock,
      newStock: Math.max(0, withdrawal.currentStock - verifiedQty),
      binCode: withdrawal.binCode,
      referenceDocType: 'GATE_PASS',
      referenceNumber: withdrawal.trackingRef || `GP-OUT-${Date.now().toString().slice(-6)}`,
      operator: 'Fulfillment Supervisor',
      carrierOrCourier: 'Merchant Authorized Transport',
      notes: dispatchNote || withdrawal.reason || `Stock withdrawal / recall of ${verifiedQty} pcs authorized.`,
    });

    triggerToast(
      `Approved & released -${verifiedQty} units of "${withdrawal.productTitle}". Remaining warehouse stock: ${remainingStock} units.`
    );

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleRejectWithdrawal = (
    withdrawal: StockWithdrawalRequest,
    reason?: string
  ) => {
    setStockWithdrawals((prev) => {
      const next = prev.map((w) =>
        w.id === withdrawal.id ? { ...w, status: 'REJECTED' as const } : w
      );
      try {
        localStorage.setItem(STORAGE_KEY_STOCK_WITHDRAWALS, JSON.stringify(next));
      } catch {}
      return next;
    });

    triggerToast(`Declined stock withdrawal for "${withdrawal.productTitle}".`);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  // Unified Bulk Handlers
  const handleBulkApproveUnified = (items: UnifiedApprovalItem[]) => {
    const approvedProductIds = new Set<string>();
    const restockQtyMap = new Map<string, number>();
    const withdrawalQtyMap = new Map<string, number>();

    items.forEach((item) => {
      if (item.approvalType === 'NEW_PRODUCT') {
        approvedProductIds.add(item.id);
      } else if (item.approvalType === 'RESTOCK' && item.productId) {
        restockQtyMap.set(
          item.productId,
          (restockQtyMap.get(item.productId) || 0) + item.inboundQty
        );
      } else if (item.approvalType === 'WITHDRAWAL' && item.productId) {
        withdrawalQtyMap.set(
          item.productId,
          (withdrawalQtyMap.get(item.productId) || 0) + item.inboundQty
        );
      }
    });

    setProducts((prev) => {
      const next = prev.map((p) => {
        const updated = { ...p };
        if (approvedProductIds.has(p.id)) {
          updated.status = 'APPROVED';
          updated.binCode = p.binCode && p.binCode !== 'Pending Approval' ? p.binCode : bins[0]?.code || 'A-01-02';
        }
        if (restockQtyMap.has(p.id)) {
          updated.stock += restockQtyMap.get(p.id)!;
        }
        if (withdrawalQtyMap.has(p.id)) {
          updated.stock = Math.max(0, updated.stock - withdrawalQtyMap.get(p.id)!);
        }
        return updated;
      });
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {}
      return next;
    });

    const itemIds = new Set(items.map((i) => i.id));
    setStockReplenishments((prev) => {
      const next = prev.map((r) =>
        itemIds.has(r.id) ? { ...r, status: 'APPROVED' as const } : r
      );
      try {
        localStorage.setItem(STORAGE_KEY_STOCK_REQUESTS, JSON.stringify(next));
      } catch {}
      return next;
    });

    setStockWithdrawals((prev) => {
      const next = prev.map((w) =>
        itemIds.has(w.id) ? { ...w, status: 'APPROVED' as const } : w
      );
      try {
        localStorage.setItem(STORAGE_KEY_STOCK_WITHDRAWALS, JSON.stringify(next));
      } catch {}
      return next;
    });

    triggerToast(`Successfully processed and approved ${items.length} requests.`);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleBulkRejectUnified = (items: UnifiedApprovalItem[]) => {
    const productIdsToReject = new Set(
      items.filter((i) => i.approvalType === 'NEW_PRODUCT').map((i) => i.id)
    );
    const restockIdsToReject = new Set(
      items.filter((i) => i.approvalType === 'RESTOCK').map((i) => i.id)
    );
    const withdrawalIdsToReject = new Set(
      items.filter((i) => i.approvalType === 'WITHDRAWAL').map((i) => i.id)
    );

    const reason = 'Bulk rejected by admin';
    const rejectedProducts = products.filter((p) => productIdsToReject.has(p.id));

    const nextProducts = products.map((p) =>
      productIdsToReject.has(p.id)
        ? { ...p, status: 'REJECTED' as const, isDraft: false, rejectionReason: reason }
        : p
    );
    setProducts(nextProducts);
    try {
      localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(nextProducts));
      syncAdminProductsToMerchant(nextProducts);
    } catch {}

    setStockReplenishments((prev) => {
      const next = prev.map((r) =>
        restockIdsToReject.has(r.id) ? { ...r, status: 'REJECTED' as const } : r
      );
      try {
        localStorage.setItem(STORAGE_KEY_STOCK_REQUESTS, JSON.stringify(next));
      } catch {}
      return next;
    });

    setStockWithdrawals((prev) => {
      const next = prev.map((w) =>
        withdrawalIdsToReject.has(w.id) ? { ...w, status: 'REJECTED' as const } : w
      );
      try {
        localStorage.setItem(STORAGE_KEY_STOCK_WITHDRAWALS, JSON.stringify(next));
      } catch {}
      return next;
    });

    triggerToast(`Declined ${items.length} requests.`);

    Promise.all(
      rejectedProducts.map((p) => rejectProductInDatabase(p.id, reason))
    ).finally(() => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
        );
      }
    });
  };

  const handleSendRestockNotice = (productId: string, suggestedQty: number, note?: string) => {
    const prod = products.find((p) => p.id === productId);
    if (prod) {
      triggerToast(
        `Restock notice sent to ${prod.merchantName} for "${prod.title}" (${suggestedQty} units requested).`
      );
    }
  };

  const handleRecordManualRestock = (
    productId: string,
    quantity: number,
    binCode: string,
    note?: string
  ) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;

    const updatedStock = prod.stock + quantity;

    setProducts((prev) => {
      const next = prev.map((p) =>
        p.id === productId ? { ...p, stock: updatedStock, binCode: binCode || p.binCode } : p
      );
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
      } catch {}
      return next;
    });

    const newRecord: InboundStockReplenishment = {
      id: `SR-${Date.now()}`,
      productId: prod.id,
      productTitle: prod.title,
      productSku: prod.fullSku,
      merchantCode: prod.merchantCode,
      merchantName: prod.merchantName,
      category: prod.category,
      currentStock: prod.stock,
      requestedQty: quantity,
      binCode: binCode || prod.binCode,
      status: 'APPROVED',
      note: note || 'Walk-in / direct courier dock delivery',
      submittedAt: 'Just now',
      imageUrl: prod.imageUrl,
    };

    setStockReplenishments((prev) => {
      const next = [newRecord, ...prev];
      try {
        localStorage.setItem(STORAGE_KEY_STOCK_REQUESTS, JSON.stringify(next));
      } catch {}
      return next;
    });

    appendStockMovement({
      type: 'RESTOCK',
      merchantCode: prod.merchantCode,
      merchantName: prod.merchantName,
      productId: prod.id,
      productTitle: prod.title,
      sku: prod.fullSku,
      deltaQty: quantity,
      previousStock: prod.stock,
      newStock: updatedStock,
      binCode: binCode || prod.binCode,
      referenceDocType: 'INWARD_CHALLAN',
      referenceNumber: `CHL-MAN-${Date.now().toString().slice(-6)}`,
      operator: 'Receiving Dock Operator',
      carrierOrCourier: 'Direct Dock Drop-off / Walk-in Restock',
      notes: note || 'Walk-in / direct courier dock delivery',
    });

    triggerToast(
      `Received & added +${quantity} units to "${prod.title}" in Bin ${binCode}. New stock: ${updatedStock} units.`
    );

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleRecordManualWithdrawal = (
    productId: string,
    quantity: number,
    reason?: string
  ) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;

    const remaining = Math.max(0, prod.stock - quantity);

    setProducts((prev) => {
      const next = prev.map((p) =>
        p.id === productId ? { ...p, stock: remaining } : p
      );
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
      } catch {}
      return next;
    });

    const newWithdrawal: StockWithdrawalRequest = {
      id: `SW-${Date.now()}`,
      productId: prod.id,
      productTitle: prod.title,
      productSku: prod.fullSku,
      merchantCode: prod.merchantCode,
      merchantName: prod.merchantName,
      category: prod.category,
      currentStock: prod.stock,
      withdrawQty: quantity,
      binCode: prod.binCode,
      status: 'APPROVED',
      reason: reason || 'Direct merchant pickup / offline stock recall',
      submittedAt: 'Just now',
      imageUrl: prod.imageUrl,
    };

    setStockWithdrawals((prev) => {
      const next = [newWithdrawal, ...prev];
      try {
        localStorage.setItem(STORAGE_KEY_STOCK_WITHDRAWALS, JSON.stringify(next));
      } catch {}
      return next;
    });

    appendStockMovement({
      type: 'WITHDRAWAL',
      merchantCode: prod.merchantCode,
      merchantName: prod.merchantName,
      productId: prod.id,
      productTitle: prod.title,
      sku: prod.fullSku,
      deltaQty: -quantity,
      previousStock: prod.stock,
      newStock: remaining,
      binCode: prod.binCode,
      referenceDocType: 'GATE_PASS',
      referenceNumber: `GP-MAN-${Date.now().toString().slice(-6)}`,
      operator: 'Fulfillment Supervisor',
      carrierOrCourier: 'Merchant Authorized Direct Pickup',
      notes: reason || 'Direct merchant pickup / offline stock recall',
    });

    triggerToast(
      `Deducted & released -${quantity} units of "${prod.title}" from Bin ${prod.binCode}. Remaining stock: ${remaining} units.`
    );

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleAddProduct = (newProduct: WarehouseProductItem) => {
    setProducts((prev) => {
      const next = [newProduct, ...prev];
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {
        // ignore
      }
      return next;
    });
    triggerToast(
      `Added ${newProduct.fullSku} under ${newProduct.merchantCode} in Bin ${newProduct.binCode}.`
    );
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleMoveToDraft = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    setProducts((prev) => {
      const next = prev.map((p) =>
        p.id === productId ? { ...p, status: 'DRAFT' as const, isDraft: true } : p
      );
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {
        // ignore
      }
      return next;
    });

    // Sync to PostgreSQL (pgAdmin) database
    authorizedPortalFetch(`${API_BASE}/inventory/products/${encodeURIComponent(productId)}/status`, {
      portal: 'admin',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'DRAFT' }),
    }).catch(() => {});

    if (prod) {
      triggerToast(`Product "${prod.title}" moved to Draft. You can restore it anytime.`);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleRestoreProduct = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    setProducts((prev) => {
      const next = prev.map((p) =>
        p.id === productId ? { ...p, status: 'PENDING_APPROVAL' as const, isDraft: false } : p
      );
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {
        // ignore
      }
      return next;
    });

    // Sync to PostgreSQL (pgAdmin) database — requires Admin Approval again
    authorizedPortalFetch(`${API_BASE}/inventory/products/${encodeURIComponent(productId)}/status`, {
      portal: 'admin',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'PENDING_APPROVAL' }),
    }).catch(() => {});

    if (prod) {
      triggerToast(`Product "${prod.title}" moved to Product Approval queue for review.`);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleBulkMoveToDraft = (productIds: string[]) => {
    const idSet = new Set(productIds);
    setProducts((prev) => {
      const next = prev.map((p) =>
        idSet.has(p.id) ? { ...p, status: 'DRAFT' as const, isDraft: true } : p
      );
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {
        // ignore
      }
      return next;
    });

    // Sync each to PostgreSQL (pgAdmin) database
    productIds.forEach((id) => {
      authorizedPortalFetch(`${API_BASE}/inventory/products/${encodeURIComponent(id)}/status`, {
        portal: 'admin',
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'DRAFT' }),
      }).catch(() => {});
    });

    triggerToast(`Moved ${productIds.length} products to Draft.`);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleBulkRestore = (productIds: string[]) => {
    const idSet = new Set(productIds);
    setProducts((prev) => {
      const next = prev.map((p) =>
        idSet.has(p.id) ? { ...p, status: 'PENDING_APPROVAL' as const, isDraft: false } : p
      );
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {
        // ignore
      }
      return next;
    });

    // Sync each to PostgreSQL (pgAdmin) database — requires Admin Approval again
    productIds.forEach((id) => {
      authorizedPortalFetch(`${API_BASE}/inventory/products/${encodeURIComponent(id)}/status`, {
        portal: 'admin',
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'PENDING_APPROVAL' }),
      }).catch(() => {});
    });

    triggerToast(`Moved ${productIds.length} products to Product Approval queue.`);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleDeleteProduct = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (prod && (prod.stock || 0) >= 1) {
      triggerToast(
        `Cannot delete "${prod.title}": Warehouse currently holds ${prod.stock} pcs in stock. Product stock must be 0 before deleting.`
      );
      return;
    }

    setProducts((prev) => {
      const removed = prev.filter((p) => p.id === productId);
      const next = prev.filter((p) => p.id !== productId);
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next, removed);
      } catch {
        // ignore
      }
      return next;
    });
    deleteProductFromDatabase(productId, prod?.merchantCode);
    if (prod) {
      triggerToast(`Product "${prod.title}" (${prod.fullSku}) deleted from database.`);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleDeleteProducts = (productIds: string[]) => {
    const idSet = new Set(productIds);
    const selected = products.filter((p) => idSet.has(p.id));
    const withStock = selected.filter((p) => (p.stock || 0) >= 1);
    const deletable = selected.filter((p) => (p.stock || 0) === 0);

    if (withStock.length > 0 && deletable.length === 0) {
      triggerToast(
        `Cannot delete: ${withStock.length} selected product(s) have stock in the warehouse (> 0 pcs). Stock must be 0 to delete.`
      );
      return;
    }

    const deletableIds = new Set(deletable.map((p) => p.id));
    setProducts((prev) => {
      const removed = prev.filter((p) => deletableIds.has(p.id));
      const next = prev.filter((p) => !deletableIds.has(p.id));
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next, removed);
      } catch {
        // ignore
      }
      return next;
    });
    deletable.forEach((p) => {
      deleteProductFromDatabase(p.id, p.merchantCode);
    });
    if (withStock.length > 0) {
      triggerToast(
        `Deleted ${deletable.length} product(s) with 0 stock. Skipped ${withStock.length} product(s) that have warehouse stock.`
      );
    } else {
      triggerToast(`Successfully deleted ${deletable.length} product(s) from database.`);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleAllowEdit = (productId: string) => {
    setProducts((prev) => {
      const next = prev.map((p) =>
        p.id === productId ? { ...p, editState: 'EDIT_ALLOWED' as const } : p
      );
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {
        // ignore
      }
      return next;
    });
    triggerToast('Edit access granted to merchant.');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleApproveRevision = async (productId: string) => {
    const isDemo = INITIAL_PRODUCTS.some((ip) => ip.id === productId);
    const res = await reviewProductRevisionInDatabase(productId, 'APPROVE');
    if (!res.ok && !isDemo) {
      triggerToast(res.error || 'Failed to approve product edit.');
      return;
    }

    try {
      localStorage.removeItem(`fulfillio_variants_${productId}`);
    } catch {
      // ignore
    }

    setProducts((prev) => {
      const next = prev.map((p) => {
        if (p.id !== productId) return p;
        const proposed = p.pendingEdit?.proposedSnapshot;
        const updated = proposed
          ? applyRevisionSnapshotToWarehouseProduct(p, proposed)
          : { ...p };
        return {
          ...updated,
          editState: null,
          pendingEdit: null,
          lastEditRejectionReason: undefined,
        };
      });
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {
        // ignore
      }
      return next;
    });

    setRevisionReviewTarget(null);
    triggerToast('Product edit approved and applied to live product.');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleRejectRevision = async (productId: string, reason?: string) => {
    const isDemo = INITIAL_PRODUCTS.some((ip) => ip.id === productId);
    const rejectionReason = reason?.trim() || 'Changes rejected by admin';
    const res = await reviewProductRevisionInDatabase(productId, 'REJECT', rejectionReason);
    if (!res.ok && !isDemo) {
      triggerToast(res.error || 'Failed to reject product edit.');
      return;
    }

    setProducts((prev) => {
      const next = prev.map((p) =>
        p.id === productId
          ? {
              ...p,
              editState: null,
              pendingEdit: null,
              lastEditRejectionReason: rejectionReason,
            }
          : p
      );
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {
        // ignore
      }
      return next;
    });

    setRevisionReviewTarget(null);
    triggerToast('Product edit rejected. Live product remains unchanged.');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleToggleSuspend = (productId: string) => {
    const target = products.find((p) => p.id === productId);
    const willSuspend = target ? !target.isSuspended : true;
    const nextStatusText = willSuspend ? 'suspended' : 'reactivated';

    setProducts((prev) => {
      const next = prev.map((p) =>
        p.id === productId ? { ...p, isSuspended: willSuspend } : p
      );
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {
        // ignore
      }
      return next;
    });

    const endpoint = willSuspend
      ? `${API_BASE}/inventory/products/${encodeURIComponent(productId)}/suspend`
      : `${API_BASE}/inventory/products/${encodeURIComponent(productId)}/reactivate`;
    authorizedPortalFetch(endpoint, {
      portal: 'admin',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: willSuspend ? JSON.stringify({ reason: 'Suspended by warehouse admin' }) : undefined,
    }).catch(() => {});

    triggerToast(`Product has been ${nextStatusText}.`);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'ProductsManager' } })
      );
    }
  };

  const handleCreateBin = (newBin: WarehouseBin) => {
    setBins((prev) => {
      const next = [newBin, ...prev];
      try {
        localStorage.setItem(STORAGE_KEY_BINS, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    triggerToast(`Warehouse Bin ${newBin.code} created successfully.`);
  };

  const totalPendingQueue =
    products.filter((p) => p.status === 'PENDING_APPROVAL').length +
    stockReplenishments.filter((r) => r.status === 'PENDING_APPROVAL').length +
    stockWithdrawals.filter((w) => w.status === 'PENDING_APPROVAL').length;

  return (
    <div className="space-y-6 text-navy-800 dark:text-navy-800 dark:text-white">
      {/* Top Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white/90 dark:bg-navy-900/90 border border-slate-200 dark:border-white/10 rounded-2xl p-5 shadow-xl">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-navy-900 dark:text-white tracking-tight">
              Warehouse Master Products Catalog
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Multi-merchant catalog, physical stock levels, and product approval workflow
            </p>
          </div>
        </div>

        {/* Action Button */}
        <div className="flex items-center gap-2">
          <Link
            href="/admin/products/new"
            className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-lg shadow-orange-500/25 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Product (Under Merchant)</span>
          </Link>
        </div>
      </div>

      {/* Feedback Toast Banner */}
      {bannerMessage && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/90 border border-emerald-300 dark:border-emerald-500/40 text-emerald-950 dark:text-emerald-100 text-xs sm:text-sm font-semibold shadow-md shadow-emerald-950/5">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{bannerMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:text-emerald-950 dark:hover:text-white px-2.5 py-1 rounded-lg bg-emerald-100/80 dark:bg-emerald-900/50 hover:bg-emerald-200 dark:hover:bg-emerald-800 transition-colors cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4 Summary Stats Cards */}
      <ProductsStatsOverview
        products={products}
        bins={bins}
        pendingRestockCount={
          stockReplenishments.filter((r) => r.status === 'PENDING_APPROVAL').length +
          stockWithdrawals.filter((w) => w.status === 'PENDING_APPROVAL').length
        }
      />

      {/* Quick Link to Dedicated Stock & Variant Approval Page */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-slate-100/80 dark:bg-navy-900/70 border border-slate-200 dark:border-white/10">
        <div className="text-xs text-slate-600 dark:text-slate-300">
          <strong className="text-navy-900 dark:text-white">Stock &amp; Variant Approvals:</strong>{' '}
          Review merchant stock quantity changes and new color/size variants in the dedicated approval queue.
        </div>
        <Link
          href="/admin/stock-requests"
          className="px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold shrink-0 text-center transition-colors"
        >
          Open Stock Requests Page
        </Link>
      </div>

      {/* The Single Master Table with All Products & Approvals */}
      <ProductsCatalogTab
        products={products}
        bins={bins}
        initialFilterTab={catalogTab}
        onFilterTabChange={handleCatalogTabChange}
        onAdjustStock={handleAdjustStock}
        onOpenStockAdjustModal={(prod) => setStockAdjustProduct(prod)}
        onChangeProductBin={handleChangeProductBin}
        onOpenAddProduct={() => setAddProductModalOpen(true)}
        onApproveProduct={handleApproveToAwaitingStock}
        onOpenAcceptStockModal={(prod) => setAcceptStockProduct(prod)}
        onOpenApprovalModal={(mode, product, selectedBin) =>
          setApprovalModalData({ mode, product, selectedBin })
        }
        onBulkApproveProductsWithSlots={handleBulkApproveWithSlots}
        onBulkApproveProducts={handleBulkApproveProducts}
        onBulkRejectProducts={handleBulkRejectProducts}
        onMoveToDraft={handleMoveToDraft}
        onRestoreProduct={handleRestoreProduct}
        onPermanentDelete={handleDeleteProduct}
        onBulkMoveToDraft={handleBulkMoveToDraft}
        onBulkRestore={handleBulkRestore}
        onBulkPermanentDelete={handleDeleteProducts}
        onDeleteProduct={handleDeleteProduct}
        onDeleteProducts={handleDeleteProducts}
        onAllowEdit={handleAllowEdit}
        onReviewRevision={(product, rejectMode = false) =>
          setRevisionReviewTarget({ product, rejectMode })
        }
        onApproveRevision={handleApproveRevision}
        onRejectRevision={handleRejectRevision}
        onToggleSuspend={handleToggleSuspend}
      />

      {/* Modals */}
      <StockAdjustModal
        isOpen={Boolean(stockAdjustProduct)}
        onClose={() => setStockAdjustProduct(null)}
        product={stockAdjustProduct}
        onAdjustStock={(id, delta) => handleAdjustStock(id, delta)}
        onSaveVariantStocks={handleSaveVariantStocks}
      />

      <ApprovalActionModal
        isOpen={Boolean(approvalModalData)}
        onClose={() => setApprovalModalData(null)}
        approvalData={approvalModalData}
        bins={bins}
        onConfirm={handleConfirmApproval}
      />

      <AcceptStockModal
        isOpen={Boolean(acceptStockProduct)}
        onClose={() => setAcceptStockProduct(null)}
        product={acceptStockProduct}
        bins={bins}
        onConfirm={handleAcceptStock}
      />

      <RestockIntakeModal
        isOpen={Boolean(restockModalData)}
        onClose={() => setRestockModalData(null)}
        replenishment={restockModalData}
        bins={bins}
        onConfirm={handleApproveReplenishment}
      />

      <AddProductModal
        isOpen={addProductModalOpen}
        onClose={() => setAddProductModalOpen(false)}
        bins={bins}
        onAddProduct={handleAddProduct}
      />

      <CreateBinModal
        isOpen={newBinModalOpen}
        onClose={() => setNewBinModalOpen(false)}
        bins={bins}
        onCreateBin={handleCreateBin}
      />

      <ProductRevisionReviewModal
        isOpen={Boolean(revisionReviewTarget && revisionReviewTarget.product.pendingEdit)}
        onClose={() => setRevisionReviewTarget(null)}
        mode="ADMIN"
        initialRejectMode={Boolean(revisionReviewTarget?.rejectMode)}
        product={
          revisionReviewTarget
            ? {
                id: revisionReviewTarget.product.id,
                title: revisionReviewTarget.product.title,
                sku: revisionReviewTarget.product.fullSku,
                imageUrl: revisionReviewTarget.product.imageUrl,
                merchantName: revisionReviewTarget.product.merchantName,
                merchantCode: revisionReviewTarget.product.merchantCode,
                stock: revisionReviewTarget.product.stock,
                bin: revisionReviewTarget.product.binCode,
              }
            : null
        }
        pendingEdit={revisionReviewTarget?.product.pendingEdit ?? null}
        onApprove={handleApproveRevision}
        onReject={handleRejectRevision}
      />
    </div>
  );
}

export default ProductsManager;
