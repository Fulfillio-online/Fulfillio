'use client';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Package,
  TrendingUp,
  ShoppingCart,
  Truck,
  CheckCircle2,
  XCircle,
  Clock,
  Boxes,
  Store,
  MapPin,
  Barcode,
  SlidersHorizontal,
  Layers,
  Phone,
  User,
  ExternalLink,
  Calendar,
  AlertTriangle,
  RotateCcw,
  Palette,
  Maximize2,
  Filter,
  PackageCheck,
  Eye,
} from 'lucide-react';
import { StatusBadge } from '@/components/ui';
import { authorizedPortalFetch } from '@/lib/warehouseSync';
import { Modal } from '@/components/admin/AdminModal';
import { AcceptStockModal } from './modals/AcceptStockModal';
import { ApprovalActionModal } from './modals/ApprovalActionModal';
import { WarehouseProductItem, WarehouseBin } from '../types';
import {
  INITIAL_PRODUCTS,
  INITIAL_BINS,
  STORAGE_KEY_PRODUCTS,
  STORAGE_KEY_BINS,
} from '../mockData';
import {
  findMatchingMerchantProductForAdmin,
  getRealOrdersForAdminProduct,
  reconcileAdminProductsWithMerchant,
  syncAdminProductsToMerchant,
  acceptStockInDatabase,
  approveProductInDatabase,
  deleteProductFromDatabase,
  rejectProductInDatabase,
  reviewProductRevisionInDatabase,
} from '@/lib/warehouseSync';
import {
  extractPendingEditFromApiProduct,
  applyRevisionSnapshotToWarehouseProduct,
} from '@/lib/productRevision';
import { ProductRevisionReviewModal } from '@/features/shared';
import { WarehousePipelineOrder } from '@/features/admin/orders/types';

interface AdminProductDetailsViewProps {
  productId: string;
}

export interface ProductVariantStockItem {
  id: string;
  sku: string;
  colorName: string;
  colorHex: string;
  size: string;
  binCode: string;
  stock: number;
  reserved: number;
  available: number;
}

interface ProductOrderRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  city: string;
  variant: string;
  qty: number;
  codAmount: number;
  courier: string;
  stage: 'DELIVERED' | 'SHIPPED' | 'DISPATCH' | 'PACK' | 'PICK' | 'RETURNED' | 'CANCELLED';
  createdAt: string;
}

function resolveColorHex(
  colorName: string,
  colors?: { name: string; hex: string }[]
): string {
  const clean = (colorName || '').trim().toLowerCase();
  const matched = colors?.find((c) => c.name.trim().toLowerCase() === clean);
  if (matched?.hex) return matched.hex;

  if (clean.includes('black') || clean.includes('obsidian')) return '#0f172a';
  if (clean.includes('white') || clean.includes('ivory') || clean.includes('cream')) return '#f8fafc';
  if (clean.includes('navy') || clean.includes('blue') || clean.includes('cobalt')) return '#1e3a8a';
  if (clean.includes('red') || clean.includes('crimson') || clean.includes('maroon')) return '#dc2626';
  if (clean.includes('green') || clean.includes('olive') || clean.includes('emerald')) return '#15803d';
  if (clean.includes('brown') || clean.includes('tan') || clean.includes('coffee')) return '#92400e';
  if (clean.includes('gold') || clean.includes('yellow') || clean.includes('amber')) return '#d97706';
  if (clean.includes('grey') || clean.includes('gray') || clean.includes('silver')) return '#64748b';
  if (clean.includes('pink') || clean.includes('rose')) return '#e11d48';
  if (clean.includes('purple') || clean.includes('violet')) return '#7c3aed';
  return '#ea580c';
}

export function AdminProductDetailsView({ productId }: AdminProductDetailsViewProps) {
  const router = useRouter();
  const [product, setProduct] = useState<WarehouseProductItem | null>(null);
  const [productOrders, setProductOrders] = useState<WarehousePipelineOrder[]>([]);
  const [bins, setBins] = useState<WarehouseBin[]>(INITIAL_BINS);
  const [isLoading, setIsLoading] = useState(true);

  // Variant Stocks State
  const [variants, setVariants] = useState<ProductVariantStockItem[]>([]);

  // Variant Stock Adjust Modal & Draft State
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [draftVariantStocks, setDraftVariantStocks] = useState<Record<string, number>>({});
  const [adjustReason, setAdjustReason] = useState('Stock audit cycle recount');
  const [isAcceptStockOpen, setIsAcceptStockOpen] = useState(false);
  const [approvalModalData, setApprovalModalData] = useState<{
    mode: 'APPROVE' | 'REJECT';
    product: WarehouseProductItem;
    selectedBin: string;
  } | null>(null);
  const [revisionModalState, setRevisionModalState] = useState<{
    open: boolean;
    rejectMode: boolean;
  }>({ open: false, rejectMode: false });
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleApprovePendingEdit = async (targetProductId?: string) => {
    const id = targetProductId || product?.id;
    if (!id) return;
    const isDemo = INITIAL_PRODUCTS.some((ip) => ip.id === id);
    const res = await reviewProductRevisionInDatabase(id, 'APPROVE');
    if (!res.ok && !isDemo) {
      showToast(res.error || 'Failed to approve product edit.');
      return;
    }

    try {
      localStorage.removeItem(`fulfillio_variants_${id}`);
    } catch {
      // ignore
    }

    setProduct((prev) => {
      if (!prev || prev.id !== id) return prev;
      const proposed = prev.pendingEdit?.proposedSnapshot;
      const applied = proposed
        ? applyRevisionSnapshotToWarehouseProduct(prev, proposed)
        : { ...prev };
      const updated: WarehouseProductItem = {
        ...applied,
        editState: null,
        pendingEdit: null,
        lastEditRejectionReason: undefined,
      };
      try {
        const stored = localStorage.getItem(STORAGE_KEY_PRODUCTS);
        const raw: WarehouseProductItem[] = stored ? JSON.parse(stored) : [];
        const nextList = raw.map((rp) => (rp.id === id ? updated : rp));
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(nextList));
        syncAdminProductsToMerchant(nextList);
      } catch {
        // ignore
      }
      return updated;
    });

    setRevisionModalState({ open: false, rejectMode: false });
    showToast('Product edit approved and applied to live product.');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'AdminProductDetailsView' } })
      );
    }
  };

  const handleRejectPendingEdit = async (targetProductId: string, reason?: string) => {
    const id = targetProductId || product?.id;
    if (!id) return;
    const isDemo = INITIAL_PRODUCTS.some((ip) => ip.id === id);
    const rejectionReason = reason?.trim() || 'Changes rejected by admin';
    const res = await reviewProductRevisionInDatabase(id, 'REJECT', rejectionReason);
    if (!res.ok && !isDemo) {
      showToast(res.error || 'Failed to reject product edit.');
      return;
    }

    setProduct((prev) => {
      if (!prev || prev.id !== id) return prev;
      const updated: WarehouseProductItem = {
        ...prev,
        editState: null,
        pendingEdit: null,
        lastEditRejectionReason: rejectionReason,
      };
      try {
        const stored = localStorage.getItem(STORAGE_KEY_PRODUCTS);
        const raw: WarehouseProductItem[] = stored ? JSON.parse(stored) : [];
        const nextList = raw.map((rp) => (rp.id === id ? updated : rp));
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(nextList));
        syncAdminProductsToMerchant(nextList);
      } catch {
        // ignore
      }
      return updated;
    });

    setRevisionModalState({ open: false, rejectMode: false });
    showToast('Product edit rejected. Live product remains unchanged.');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'AdminProductDetailsView' } })
      );
    }
  };

  // Load product, orders & bins from localStorage and keep in sync with PostgreSQL
  useEffect(() => {
    let cancelled = false;
    const loadProductAndOrders = () => {
      try {
        const storedProducts = localStorage.getItem(STORAGE_KEY_PRODUCTS);
        const rawProducts: WarehouseProductItem[] = storedProducts
          ? JSON.parse(storedProducts)
          : INITIAL_PRODUCTS;
        const allProducts = reconcileAdminProductsWithMerchant(rawProducts);

        const found = allProducts.find(
          (p) => p.id.toLowerCase() === productId.toLowerCase()
        );
        setProduct(found || null);

        if (found) {
          setProductOrders(getRealOrdersForAdminProduct(found));
        } else {
          setProductOrders([]);
        }

        const storedBins = localStorage.getItem(STORAGE_KEY_BINS);
        if (storedBins) {
          setBins(JSON.parse(storedBins));
        }
      } catch (err) {
        console.warn('Error loading product details from localStorage', err);
        const found = INITIAL_PRODUCTS.find(
          (p) => p.id.toLowerCase() === productId.toLowerCase()
        );
        setProduct(found || null);
      } finally {
        setIsLoading(false);
      }
    };

    const fetchFreshProduct = async () => {
      try {
        const res = await authorizedPortalFetch(
          `${API_BASE}/inventory/products/${encodeURIComponent(productId)}`,
          { portal: 'admin' }
        );
        if (!res.ok) return;
        const p = await res.json();
        if (!p || cancelled) return;

        const variantsList = Array.isArray(p.variants) ? p.variants : [];
        const firstVariant = variantsList[0];
        const revInfo = extractPendingEditFromApiProduct(p);
        const rawAllColors = (firstVariant?.attributes as any)?.allColors;
        const derivedColors =
          Array.isArray(rawAllColors) && rawAllColors.length > 0
            ? rawAllColors
            : Array.from(
                new Set(
                  variantsList
                    .map((v: any) => v.attributes?.color || v.title?.split('/')[0]?.trim() || '')
                    .filter((c: string) => Boolean(c && c.trim()))
                )
              ).map((cName: any, idx: number) => ({
                id: `c-${idx}`,
                name: String(cName),
                hex: '#64748b',
              }));

        const mappedVariants = variantsList.map((v: any) => {
          const phys = v.inventoryItems?.[0]?.quantityAvailable ?? 0;
          const decl = Number(v.attributes?.declaredStock ?? v.attributes?.stock ?? 0);
          return {
            id: v.id,
            variantSku: v.sku,
            color: v.attributes?.color || v.title?.split('/')[0]?.trim() || '',
            size: v.attributes?.size || v.title?.split('/')[1]?.trim() || '',
            stock: phys > 0 ? phys : decl,
            imageUrl: v.imageUrl || p.imageUrl || '',
          };
        });
        const totalStock = mappedVariants.reduce((sum: number, v: any) => sum + (v.stock || 0), 0);
        const rawDbStatus = (p.status || '').trim().toUpperCase();
        const isDraft = rawDbStatus === 'DRAFT';
        const isRejected = rawDbStatus === 'REJECTED';
        const isPending = !isDraft && !isRejected && rawDbStatus === 'PENDING_APPROVAL';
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
        const hasValidAssignedBin =
          Boolean(firstVariant?.defaultBinCode) &&
          firstVariant.defaultBinCode !== 'Pending Approval' &&
          firstVariant.defaultBinCode !== 'Assigned on intake';
        const assignedBin = hasValidAssignedBin
          ? firstVariant.defaultBinCode
          : !isPending && !isRejected && !isDraft
            ? 'A-01-02'
            : 'Pending Approval';

        setProduct((prev) => {
          const fresh: WarehouseProductItem = {
            ...(prev || {}),
            id: p.id,
            title: p.title,
            category: (firstVariant?.attributes as any)?.category || prev?.category || 'Fashion',
            merchantCode: mCode,
            merchantName: mName,
            shortSku: p.baseSku || prev?.shortSku || '',
            fullSku: firstVariant?.sku || prev?.fullSku || `${mCode}-${p.baseSku}-STD`,
            color: firstVariant?.attributes?.color || prev?.color || 'Standard',
            size: firstVariant?.attributes?.size || prev?.size || 'Standard',
            binCode:
              prev?.binCode && prev.binCode !== 'Pending Approval' ? prev.binCode : assignedBin,
            stock: totalStock || prev?.stock || 0,
            price: Number(firstVariant?.price) || prev?.price || 0,
            status: isDraft
              ? ('DRAFT' as const)
              : isRejected
                ? ('REJECTED' as const)
                : isPending
                  ? ('PENDING_APPROVAL' as const)
                  : ('STOCK_STORED' as const),
            isDraft,
            isSuspended: Boolean(p.isSuspended),
            rejectionReason: p.rejectionReason || undefined,
            submittedAt:
              prev?.submittedAt ||
              new Date(p.createdAt || Date.now()).toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              }),
            imageUrl:
              p.imageUrl ||
              (Array.isArray(p.images) ? p.images.find(Boolean) : '') ||
              variantsList.find((v: any) => v.imageUrl)?.imageUrl ||
              prev?.imageUrl ||
              '',
            images: p.images || prev?.images || [],
            barcode: firstVariant?.barcode || prev?.barcode || '',
            description: p.description ?? prev?.description,
            colors: derivedColors.length > 0 ? derivedColors : prev?.colors || [],
            sizes: (firstVariant?.attributes as any)?.sizes || prev?.sizes || [],
            variantsList: mappedVariants.length > 0 ? mappedVariants : prev?.variantsList,
            editState: revInfo.editState,
            pendingEdit: revInfo.pendingEdit,
            lastEditRejectionReason: revInfo.lastEditRejectionReason,
          };
          try {
            const stored = localStorage.getItem(STORAGE_KEY_PRODUCTS);
            const raw: WarehouseProductItem[] = stored ? JSON.parse(stored) : [];
            const exists = raw.some((rp) => rp.id === fresh.id);
            const updatedList = exists
              ? raw.map((rp) => (rp.id === fresh.id ? { ...rp, ...fresh } : rp))
              : [fresh, ...raw];
            localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(updatedList));
            syncAdminProductsToMerchant(updatedList);
          } catch {
            // ignore
          }
          return fresh;
        });
      } catch {
        // ignore network failures on fallback view
      }
    };

    loadProductAndOrders();
    fetchFreshProduct();

    const handleSync = () => loadProductAndOrders();
    window.addEventListener('fulfillio-warehouse-sync', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      cancelled = true;
      window.removeEventListener('fulfillio-warehouse-sync', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [productId]);

  // Build real variants breakdown for this product (from merchant's uploaded variantsList/colors/sizes or saved overrides)
  useEffect(() => {
    if (!product) return;

    const matchedMerchantProd = findMatchingMerchantProductForAdmin(product);
    const sourceVariantsList =
      product.variantsList && product.variantsList.length > 0
        ? product.variantsList
        : matchedMerchantProd?.variantsList && matchedMerchantProd.variantsList.length > 0
        ? matchedMerchantProd.variantsList
        : undefined;
    const sourceColors =
      product.colors && product.colors.length > 0
        ? product.colors
        : matchedMerchantProd?.colors;
    const sourceSizes =
      product.sizes && product.sizes.length > 0
        ? product.sizes
        : matchedMerchantProd?.sizes;

    // Calculate real reserved count per variant from active (PICK / WAITING / PACK) orders
    const activeOrders = productOrders.filter(
      (o) => o.stage === 'PICK' || o.stage === 'WAITING' || o.stage === 'PACK'
    );
    const getReservedForVariant = (colorName: string, sizeName: string, isOnlyVariant: boolean) => {
      if (activeOrders.length === 0) return 0;
      if (isOnlyVariant) {
        return activeOrders.reduce((sum, o) => sum + (o.qty || 1), 0);
      }
      return activeOrders
        .filter(
          (o) =>
            (o.color || '').trim().toLowerCase() === colorName.trim().toLowerCase() &&
            (o.size || '').trim().toLowerCase() === sizeName.trim().toLowerCase()
        )
        .reduce((sum, o) => sum + (o.qty || 1), 0);
    };

    // 1. Check if Admin explicitly saved custom variant stock adjustments for this product
    const storageKey = `fulfillio_variants_${product.id}`;
    const savedVariants = localStorage.getItem(storageKey);
    if (savedVariants) {
      try {
        const parsed: ProductVariantStockItem[] = JSON.parse(savedVariants);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setVariants(
            parsed.map((v) => {
              const reserved = Math.min(
                v.stock,
                getReservedForVariant(v.colorName, v.size, parsed.length === 1)
              );
              return {
                ...v,
                binCode: product.binCode,
                reserved,
                available: Math.max(0, v.stock - reserved),
              };
            })
          );
          return;
        }
      } catch {
        // fallback to real product variants
      }
    }

    // 2. Build from real variantsList uploaded by Merchant
    if (sourceVariantsList && sourceVariantsList.length > 0) {
      const mapped: ProductVariantStockItem[] = sourceVariantsList.map((v, idx) => {
        const colorName = v.color || product.color || 'Standard';
        const sizeLabel =
          v.size ||
          (v.attributeName && v.attributeValue
            ? `${v.attributeName}: ${v.attributeValue}`
            : product.size || 'Standard');
        const rawSku = v.variantSku || `${product.fullSku}-${idx + 1}`;
        const fullVariantSku = rawSku.toUpperCase().startsWith(`${product.merchantCode.toUpperCase()}-`)
          ? rawSku.toUpperCase()
          : `${product.merchantCode.toUpperCase()}-${rawSku.toUpperCase()}`;
        const stockUnits = Math.max(0, Number(v.stock) || 0);
        const reserved = Math.min(
          stockUnits,
          getReservedForVariant(colorName, sizeLabel, sourceVariantsList.length === 1)
        );

        return {
          id: v.id || `${product.id}-VAR-${idx + 1}`,
          sku: fullVariantSku,
          colorName,
          colorHex: resolveColorHex(colorName, sourceColors),
          size: sizeLabel,
          binCode: product.binCode,
          stock: stockUnits,
          reserved,
          available: Math.max(0, stockUnits - reserved),
        };
      });
      setVariants(mapped);
      return;
    }

    // 3. If colors & sizes arrays exist without explicit variantsList, build exact matrix from colors x sizes
    if (
      (sourceColors && sourceColors.length > 0) ||
      (sourceSizes && sourceSizes.length > 0)
    ) {
      const colorsList =
        sourceColors && sourceColors.length > 0
          ? sourceColors
          : [{ id: 'c-1', name: product.color || 'Standard', hex: resolveColorHex(product.color) }];
      const defaultSizes =
        sourceSizes && sourceSizes.length > 0 ? sourceSizes : [product.size || 'Standard'];

      const combos: { colorName: string; colorHex: string; size: string }[] = [];
      colorsList.forEach((c) => {
        const activeSizes =
          'sizes' in c && Array.isArray(c.sizes) && c.sizes.length > 0
            ? c.sizes
            : defaultSizes;
        activeSizes.forEach((sz) => {
          combos.push({
            colorName: c.name || product.color || 'Standard',
            colorHex: c.hex || resolveColorHex(c.name),
            size: sz || product.size || 'Standard',
          });
        });
      });

      if (combos.length > 0) {
        const baseShare = Math.floor(product.stock / combos.length);
        const remainder = product.stock % combos.length;
        const mapped: ProductVariantStockItem[] = combos.map((combo, idx) => {
          const stockUnits = baseShare + (idx < remainder ? 1 : 0);
          const reserved = Math.min(
            stockUnits,
            getReservedForVariant(combo.colorName, combo.size, combos.length === 1)
          );
          const colorTag = combo.colorName.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 3) || 'STD';
          const sizeTag = combo.size.replace(/\s+/g, '').toUpperCase();
          return {
            id: `${product.id}-VAR-${idx + 1}`,
            sku:
              combos.length === 1
                ? product.fullSku
                : `${product.fullSku}-${colorTag}-${sizeTag}`,
            colorName: combo.colorName,
            colorHex: combo.colorHex,
            size: combo.size,
            binCode: product.binCode,
            stock: stockUnits,
            reserved,
            available: Math.max(0, stockUnits - reserved),
          };
        });
        setVariants(mapped);
        return;
      }
    }

    // 4. Default: Exact single variant from the product itself (no fake extra colors/sizes)
    const singleReserved = Math.min(
      product.stock,
      getReservedForVariant(product.color || 'Standard', product.size || 'Standard', true)
    );
    setVariants([
      {
        id: `${product.id}-VAR-1`,
        sku: product.fullSku,
        colorName: product.color || 'Standard',
        colorHex: resolveColorHex(product.color),
        size: product.size || 'Standard',
        binCode: product.binCode,
        stock: product.stock,
        reserved: singleReserved,
        available: Math.max(0, product.stock - singleReserved),
      },
    ]);
  }, [product, productOrders]);

  // Open Variant Stock Adjust Modal and populate drafts
  const handleOpenAdjustModal = () => {
    const draft: Record<string, number> = {};
    variants.forEach((v) => {
      draft[v.id] = v.stock;
    });
    setDraftVariantStocks(draft);
    setIsAdjustModalOpen(true);
  };

  const handleUpdateDraftStock = (variantId: string, value: number) => {
    setDraftVariantStocks((prev) => ({
      ...prev,
      [variantId]: Math.max(0, value),
    }));
  };

  const handleDeltaDraftStock = (variantId: string, delta: number) => {
    setDraftVariantStocks((prev) => {
      const current = prev[variantId] ?? 0;
      return {
        ...prev,
        [variantId]: Math.max(0, current + delta),
      };
    });
  };

  // Save all modified variant stocks and sync back to Admin & Merchant products
  const handleSaveVariantStockAdjustments = () => {
    if (!product) return;

    const updated = variants.map((v) => {
      const newStock = Math.max(0, draftVariantStocks[v.id] ?? v.stock);
      const reserved = Math.min(newStock, v.reserved);
      return {
        ...v,
        stock: newStock,
        reserved,
        available: Math.max(0, newStock - reserved),
      };
    });

    setVariants(updated);

    try {
      localStorage.setItem(`fulfillio_variants_${product.id}`, JSON.stringify(updated));
    } catch (err) {
      console.warn('Could not save variants to localStorage', err);
    }

    const totalUnits = updated.reduce((acc, curr) => acc + curr.stock, 0);
    const updatedVariantsList = updated.map((v) => ({
      id: v.id,
      variantSku: v.sku,
      color: v.colorName,
      size: v.size,
      stock: v.stock,
    }));

    setProduct((prod) =>
      prod ? { ...prod, stock: totalUnits, variantsList: updatedVariantsList } : null
    );

    try {
      const storedProducts = localStorage.getItem(STORAGE_KEY_PRODUCTS);
      const all: WarehouseProductItem[] = storedProducts
        ? JSON.parse(storedProducts)
        : INITIAL_PRODUCTS;
      const next = all.map((p) =>
        p.id === product.id
          ? { ...p, stock: totalUnits, variantsList: updatedVariantsList }
          : p
      );
      localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
      syncAdminProductsToMerchant(next);
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'AdminProductDetails' } })
      );
    } catch (e) {
      console.warn('Could not update master product stock', e);
    }

    showToast(`Stock updated for ${updated.length} variants! Total stock: ${totalUnits} pcs.`);
    setIsAdjustModalOpen(false);
  };

  const handleConfirmApprovalInDetails = (
    mode: 'APPROVE' | 'REJECT',
    targetProduct: WarehouseProductItem,
    finalQty: number,
    finalBin: string,
    acceptStockNow?: boolean,
    rejectionReason?: string,
    variantStocks?: Record<string, number>
  ) => {
    setApprovalModalData(null);
    if (mode === 'APPROVE') {
      const isStockAccepted = acceptStockNow !== false;
      const actualStock = isStockAccepted ? finalQty : 0;

      const updatedVariantsList = (targetProduct.variantsList || []).map((v) => {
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

      const updatedProd: WarehouseProductItem = {
        ...targetProduct,
        status: 'STOCK_STORED',
        isDraft: false,
        binCode: finalBin,
        stock: actualStock,
        stockAccepted: true,
        stockStatus: actualStock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
        variantsList: updatedVariantsList.length > 0 ? updatedVariantsList : targetProduct.variantsList,
        submittedAt: 'Approved just now',
      };
      setProduct(updatedProd);

      if (variants.length > 0) {
        const updatedVars = variants.map((v) => {
          const newVStock =
            variantStocks && variantStocks[v.id] !== undefined
              ? variantStocks[v.id]
              : variantStocks && variantStocks[v.sku] !== undefined
              ? variantStocks[v.sku]
              : v.stock;
          const finalVStock = isStockAccepted ? newVStock : 0;
          return {
            ...v,
            binCode: finalBin,
            stock: finalVStock,
            available: Math.max(0, finalVStock - v.reserved),
          };
        });
        setVariants(updatedVars);
        try {
          localStorage.setItem(`fulfillio_variants_${targetProduct.id}`, JSON.stringify(updatedVars));
        } catch {}
      }

      try {
        const stored = localStorage.getItem(STORAGE_KEY_PRODUCTS);
        const all: WarehouseProductItem[] = stored ? JSON.parse(stored) : INITIAL_PRODUCTS;
        const next = all.map((p) => (p.id === targetProduct.id ? updatedProd : p));
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
        window.dispatchEvent(
          new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'AdminProductDetails' } })
        );
      } catch {}

      approveProductInDatabase(targetProduct.id, finalBin, actualStock, isStockAccepted, variantStocks);
      showToast(`Product "${targetProduct.title}" approved & published! Stored ${actualStock} units in Bin ${finalBin}.`);
    } else {
      const reason = rejectionReason?.trim() || 'Rejected by admin';
      const updatedProd: WarehouseProductItem = {
        ...targetProduct,
        status: 'REJECTED',
        isDraft: false,
        rejectionReason: reason,
      };
      setProduct(updatedProd);
      try {
        const stored = localStorage.getItem(STORAGE_KEY_PRODUCTS);
        const all: WarehouseProductItem[] = stored ? JSON.parse(stored) : INITIAL_PRODUCTS;
        const next = all.map((p) => (p.id === targetProduct.id ? updatedProd : p));
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
        syncAdminProductsToMerchant(next);
      } catch {}
      rejectProductInDatabase(targetProduct.id, reason).finally(() => {
        try {
          window.dispatchEvent(
            new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'AdminProductDetails' } })
          );
        } catch {}
      });
      showToast(`Rejected product submission "${targetProduct.title}".`);
    }
  };

  const handleAcceptStockInDetails = (
    _pid: string,
    quantity: number,
    binCode: string,
    _challan?: string,
    _note?: string
  ) => {
    if (!product) return;
    const newTotal = (product.stock || 0) + quantity;
    const updatedProd: WarehouseProductItem = {
      ...product,
      stock: newTotal,
      binCode: binCode || product.binCode,
      status: 'STOCK_STORED',
      stockAccepted: true,
      stockStatus: 'IN_STOCK',
    };
    setProduct(updatedProd);

    // Also update variant stock proportionally or on first variant
    if (variants.length > 0) {
      const perVariant = Math.floor(quantity / variants.length);
      const remainder = quantity % variants.length;
      const updatedVars = variants.map((v, i) => ({
        ...v,
        stock: v.stock + perVariant + (i === 0 ? remainder : 0),
        available: v.available + perVariant + (i === 0 ? remainder : 0),
      }));
      setVariants(updatedVars);
      try {
        localStorage.setItem(`fulfillio_variants_${product.id}`, JSON.stringify(updatedVars));
      } catch {}
    }

    try {
      const stored = localStorage.getItem(STORAGE_KEY_PRODUCTS);
      const all: WarehouseProductItem[] = stored ? JSON.parse(stored) : INITIAL_PRODUCTS;
      const next = all.map((p) => (p.id === product.id ? updatedProd : p));
      localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
      syncAdminProductsToMerchant(next);
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'AdminProductDetails' } })
      );
    } catch {}

    acceptStockInDatabase(product.id, quantity, binCode, _challan, _note);
    showToast(`Accepted and stored +${quantity} units into Bin ${binCode}. Status changed to Stock Stored.`);
    setIsAcceptStockOpen(false);
  };

  // Find assigned bin info
  const assignedBin = useMemo(() => {
    if (!product) return null;
    return bins.find((b) => b.code === product.binCode) || {
      code: product.binCode,
      zone: 'Zone A',
      description: 'Standard Fast-Moving Bay',
      capacityUnits: 250,
      createdAt: '2026-10-01',
    };
  }, [product, bins]);

  // Real Performance & Order Stats computed from actual orders for this product
  const stats = useMemo(() => {
    const validOrders = productOrders.filter((o) => {
      const dbUpper = (o.dbStatus || '').toUpperCase();
      return o.stage !== 'CANCELLED' && dbUpper !== 'RETURNED';
    });
    const totalOrders = validOrders.length;
    const totalSold = validOrders.reduce((sum, o) => sum + (o.qty || 1), 0);
    const totalRevenue = validOrders.reduce(
      (sum, o) => sum + (o.codAmount ?? (o.qty || 1) * (product?.price || 0)),
      0
    );
    const delivered = validOrders.filter((o) => {
      const dbUpper = (o.dbStatus || '').toUpperCase();
      return dbUpper === 'DELIVERED' || dbUpper === 'PARTIAL_DELIVERED';
    }).length;
    const pendingDelivery = validOrders.filter((o) => {
      const dbUpper = (o.dbStatus || '').toUpperCase();
      return dbUpper !== 'DELIVERED' && dbUpper !== 'PARTIAL_DELIVERED';
    }).length;

    return {
      totalSold,
      totalRevenue,
      totalOrders,
      delivered,
      pendingDelivery,
    };
  }, [productOrders, product]);

  const galleryImages = useMemo(() => {
    if (!product) return [] as string[];
    const candidates = [
      product.imageUrl,
      ...(Array.isArray(product.images) ? product.images : []),
      ...(Array.isArray(product.colors) ? product.colors.map((c: any) => c?.imageUrl) : []),
      ...(Array.isArray(product.variantsList) ? product.variantsList.map((v: any) => v?.imageUrl) : []),
    ];
    return Array.from(
      new Set(
        candidates
          .map((u) => (typeof u === 'string' ? u.trim() : ''))
          .filter(Boolean),
      ),
    );
  }, [product]);

  useEffect(() => {
    setActiveImageIndex(0);
  }, [product?.id]);

  const activeImage = galleryImages[activeImageIndex] || galleryImages[0] || '';

  // Real Customer Orders for this specific product
  const recentOrders = useMemo<ProductOrderRecord[]>(() => {
    if (!product || productOrders.length === 0) return [];

    return productOrders.slice(0, 10).map((o) => {
      const dbUpper = (o.dbStatus || '').toUpperCase();
      const mappedStage: ProductOrderRecord['stage'] =
        dbUpper === 'RETURNED'
          ? 'RETURNED'
          : dbUpper === 'DELIVERED' || dbUpper === 'PARTIAL_DELIVERED'
          ? 'DELIVERED'
          : dbUpper === 'DISPATCHED' || o.stage === 'HANDED_OVER'
          ? 'SHIPPED'
          : o.stage === 'DISPATCH'
          ? 'DISPATCH'
          : o.stage === 'PACK'
          ? 'PACK'
          : o.stage === 'CANCELLED' || dbUpper === 'CANCELLED'
          ? 'CANCELLED'
          : 'PICK';

      return {
        id: o.id,
        orderNumber: o.id,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        customerAddress: o.customerAddress,
        city: o.city || 'Dhaka',
        variant: `${o.color || product.color || 'Standard'} / ${o.size || product.size || 'Standard'}`,
        qty: o.qty || 1,
        codAmount: o.codAmount ?? (o.qty || 1) * product.price,
        courier: o.courier || 'Steadfast',
        stage: mappedStage,
        createdAt: o.createdAt || 'Recent',
      };
    });
  }, [product, productOrders]);

  // Total stock calculated from variants
  const totalVariantStock = useMemo(() => {
    if (variants.length === 0 && product) return product.stock;
    return variants.reduce((acc, v) => acc + v.stock, 0);
  }, [variants, product]);

  const totalVariantReserved = useMemo(() => {
    return variants.reduce((acc, v) => acc + v.reserved, 0);
  }, [variants]);


  if (isLoading) {
    return (
      <div className="p-12 text-center text-slate-500 dark:text-slate-400 text-sm animate-pulse">
        Loading product details and variant inventory...
      </div>
    );
  }

  if (!product) {
    return (
      <div className="rounded-3xl border border-dashed border-slate-300 dark:border-white/10 p-12 text-center max-w-lg mx-auto my-12 bg-white dark:bg-navy-900 shadow-xl">
        <Package className="h-12 w-12 text-slate-400 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-navy-900 dark:text-white">Product Not Found</h2>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
          No warehouse SKU matches the identifier &quot;{productId}&quot;.
        </p>
        <Link
          href="/admin/products"
          className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-xs font-bold text-white transition-all shadow-md shadow-orange-500/20"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Warehouse Products</span>
        </Link>
      </div>
    );
  }

  const isLowStock = product.stock < 30;

  // Search filter query parameter for Orders page
  const orderSearchQuery = product.fullSku.split('-').slice(0, 3).join('-') || product.fullSku;

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-6 right-6 z-50 bg-orange-600 text-white px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2 text-xs font-bold animate-in fade-in slide-in-from-top-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Breadcrumb & Page Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/products"
            className="p-2.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:text-orange-600 dark:hover:text-orange-400 hover:border-orange-500/30 transition-colors shadow-2xs"
            title="Return to Products Catalog"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs uppercase font-bold text-orange-600 dark:text-orange-400 tracking-wider">
                Product Specification &amp; Variant Inventory
              </span>
              <span className="text-slate-400 dark:text-slate-600">·</span>
              <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400 font-mono">
                {product.id}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900 dark:text-white leading-tight">
              {product.title}
            </h1>
          </div>
        </div>

        {product.status === 'DRAFT' || Boolean(product.isDraft) ? (
          <div className="flex items-center gap-2.5">
            <span className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300 text-xs font-bold border border-slate-200 dark:border-white/10 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-slate-400" />
              <span>Draft Product (View Only)</span>
            </span>
          </div>
        ) : product.status === 'PENDING_APPROVAL' ? (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                setApprovalModalData({
                  mode: 'APPROVE',
                  product,
                  selectedBin:
                    product.binCode &&
                    product.binCode !== 'Pending Approval' &&
                    product.binCode !== 'Assigned on intake'
                      ? product.binCode
                      : bins[0]?.code || 'A-01-02',
                })
              }
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 shadow-md shadow-emerald-500/25 transition-all cursor-pointer active:scale-95"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Approved</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setApprovalModalData({
                  mode: 'REJECT',
                  product,
                  selectedBin:
                    product.binCode && product.binCode !== 'Pending Approval'
                      ? product.binCode
                      : bins[0]?.code || 'A-01-02',
                })
              }
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-2 shadow-md shadow-rose-500/25 transition-all cursor-pointer active:scale-95"
            >
              <XCircle className="w-4 h-4" />
              <span>Reject</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleOpenAdjustModal}
              className="px-4 py-2.5 rounded-xl bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/10 text-xs font-bold text-navy-800 dark:text-slate-100 flex items-center gap-2 shadow-2xs transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 text-orange-600 dark:text-orange-400" />
              <span>Master Stock Adjust</span>
            </button>
          </div>
        )}
      </div>

      {/* Pending Edit Approval Banner */}
      {product.editState === 'EDIT_APPROVAL_PENDING' && product.pendingEdit && (
        <div className="p-4 sm:p-5 rounded-2xl border border-amber-300 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-950/25 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-extrabold text-navy-900 dark:text-white">
                  Pending Product Edit Requires Admin Approval
                </h3>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                  Live Version Active
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                The merchant submitted changes to this published product. The live catalog continues serving the approved version until you approve or reject this revision.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setRevisionModalState({ open: true, rejectMode: false })}
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-navy-800 text-xs font-bold text-navy-900 dark:text-white flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Eye className="w-4 h-4 text-amber-500" />
              <span>Review Changes</span>
            </button>
            <button
              type="button"
              onClick={() => handleApprovePendingEdit(product.id)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-emerald-500/20 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Approve Edit</span>
            </button>
            <button
              type="button"
              onClick={() => setRevisionModalState({ open: true, rejectMode: true })}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-rose-500/20 cursor-pointer transition-colors"
            >
              <XCircle className="w-4 h-4" />
              <span>Reject Edit</span>
            </button>
          </div>
        </div>
      )}

      {/* TOP KPI CARDS: Total Sold, Orders, Delivered, Pending, Stock */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* 1. Total Units Sold */}
        <div className="p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-lg">
          <div className="flex justify-between items-start">
            <span className="text-xs uppercase font-bold text-slate-500 dark:text-slate-400">Total Units Sold</span>
            <div className="p-2 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold mt-2 tabular-nums text-navy-900 dark:text-white">
            {stats.totalSold.toLocaleString()} <span className="text-xs font-semibold text-slate-500">pcs</span>
          </div>
          <span className="text-xs text-orange-600 dark:text-orange-400 mt-1 inline-block font-semibold">
            ৳{stats.totalRevenue.toLocaleString()} volume
          </span>
        </div>

        {/* 2. Total Orders Placed */}
        <div className="p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-lg">
          <div className="flex justify-between items-start">
            <span className="text-xs uppercase font-bold text-slate-500 dark:text-slate-400">Total Orders</span>
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
              <ShoppingCart className="h-4 w-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold mt-2 tabular-nums text-navy-900 dark:text-white">
            {stats.totalOrders}
          </div>
          <span className="text-xs text-slate-600 dark:text-slate-300 mt-1 inline-block">
            Across online merchant channels
          </span>
        </div>

        {/* 3. Delivered Successfully */}
        <div className="p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-lg">
          <div className="flex justify-between items-start">
            <span className="text-xs uppercase font-bold text-slate-500 dark:text-slate-400">Delivered</span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold mt-2 tabular-nums text-emerald-600 dark:text-emerald-400">
            {stats.delivered}
          </div>
          <span className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 inline-block font-semibold">
            {stats.totalOrders > 0
              ? `${Math.round((stats.delivered / stats.totalOrders) * 100)}% delivery success`
              : 'No orders delivered yet'}
          </span>
        </div>

        {/* 4. Pending Delivery / In Fulfillment */}
        <div className="p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-lg">
          <div className="flex justify-between items-start">
            <span className="text-xs uppercase font-bold text-slate-500 dark:text-slate-400">Pending Delivery</span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold mt-2 tabular-nums text-amber-600 dark:text-amber-400">
            {stats.pendingDelivery}
          </div>
          <span className="text-xs text-amber-600 dark:text-amber-400 mt-1 inline-block font-medium">
            In Pick, Pack &amp; Transit
          </span>
        </div>

        {/* 5. Physical Warehouse Stock */}
        <div className="p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-lg">
          <div className="flex justify-between items-start">
            <span className="text-xs uppercase font-bold text-slate-500 dark:text-slate-400">Physical Stock</span>
            <div
              className={`p-2 rounded-xl border ${
                isLowStock
                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
              }`}
            >
              <Boxes className="h-4 w-4" />
            </div>
          </div>
          <div
            className={`text-2xl sm:text-3xl font-extrabold mt-2 tabular-nums ${
              isLowStock ? 'text-rose-600 dark:text-rose-400' : 'text-navy-900 dark:text-white'
            }`}
          >
            {totalVariantStock} <span className="text-xs font-semibold text-slate-500">pcs</span>
          </div>
          <span className="text-xs text-slate-600 dark:text-slate-300 mt-1 inline-block">
            {variants.length} active variant{variants.length === 1 ? '' : 's'} in Bin <strong className="text-orange-600 dark:text-orange-400 tabular-nums">{product.binCode}</strong>
          </span>
        </div>
      </div>

      {/* SECTION 1: Product Identity Card (Left) & Color & Size Variant Matrix Table (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column (4 Cols): Product Identity & Physical Storage Card */}
        <div className="lg:col-span-4 space-y-6">
          <div className="rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 p-5 shadow-lg space-y-5">
            {/* Image Preview & SKU Badges */}
            <div className="space-y-3">
              <div className="flex items-start gap-4">
                {activeImage ? (
                  <img
                    src={activeImage}
                    alt={product.title}
                    className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border border-slate-200 dark:border-white/10 shrink-0 shadow-sm"
                  />
                ) : (
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-slate-100 dark:bg-navy-950 border border-slate-200 dark:border-white/10 shrink-0 flex items-center justify-center">
                    <Package className="w-7 h-7 text-slate-400 dark:text-slate-600" />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <h3 className="font-extrabold text-base text-navy-900 dark:text-white leading-snug line-clamp-2">
                    {product.title}
                  </h3>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-bold text-orange-600 dark:text-orange-400">
                      {product.fullSku}
                    </span>
                    <StatusBadge
                      status={
                        product.status === 'PENDING_APPROVAL'
                          ? 'Pending Product'
                          : product.status === 'APPROVED' || product.status === 'STOCK_STORED'
                          ? (product.stock || 0) === 0
                            ? 'Out of Stock'
                            : 'Published'
                          : product.status === 'REJECTED'
                          ? 'Rejected'
                          : 'Draft'
                      }
                    />
                  </div>
                </div>
              </div>
              {galleryImages.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {galleryImages.map((imgSrc, idx) => (
                    <button
                      key={`${imgSrc.slice(0, 32)}-${idx}`}
                      type="button"
                      onClick={() => setActiveImageIndex(idx)}
                      className={`w-11 h-11 rounded-lg overflow-hidden border shrink-0 transition-all cursor-pointer ${
                        idx === activeImageIndex
                          ? 'border-orange-500 ring-2 ring-orange-500/30'
                          : 'border-slate-200 dark:border-white/10 opacity-75 hover:opacity-100'
                      }`}
                      title={`View image ${idx + 1}`}
                    >
                      <img
                        src={imgSrc}
                        alt={`${product.title} ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Specifications Grid */}
            <div className="border-t border-slate-200 dark:border-white/10 pt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/80 dark:border-white/10">
                <span className="text-slate-500 dark:text-slate-400 block font-medium">Declare Price</span>
                <span className="text-sm font-extrabold text-navy-900 dark:text-white tabular-nums block mt-0.5">
                  ৳{product.price.toLocaleString()}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/80 dark:border-white/10">
                <span className="text-slate-500 dark:text-slate-400 block font-medium">Primary Variant</span>
                <span className="text-sm font-bold text-navy-900 dark:text-white block mt-0.5">
                  {product.color} / {product.size}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/80 dark:border-white/10">
                <span className="text-slate-500 dark:text-slate-400 block font-medium">Merchant Store</span>
                <span className="text-xs font-bold text-navy-900 dark:text-white block mt-0.5 truncate">
                  {product.merchantName}
                </span>
                <span className="text-[10px] text-slate-500 font-mono">({product.merchantCode})</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/80 dark:border-white/10">
                <span className="text-slate-500 dark:text-slate-400 block font-medium">Total Physical Units</span>
                <span
                  className={`text-sm font-extrabold tabular-nums block mt-0.5 ${
                    isLowStock ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {totalVariantStock} units
                </span>
                <span className="text-[10px] text-slate-500">
                  Across {variants.length} variant{variants.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            {/* Warehouse Bin Slotting Info */}
            <div className="p-3.5 rounded-xl bg-orange-500/5 dark:bg-orange-500/10 border border-orange-500/20 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                  <span className="text-xs font-bold text-navy-900 dark:text-white">
                    Master Bin Slot
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-orange-500 text-white">
                  {product.status === 'PENDING_APPROVAL' ? 'Pending Approval' : product.binCode}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {product.status === 'PENDING_APPROVAL'
                  ? 'Awaiting warehouse intake approval and bin assignment.'
                  : assignedBin?.description || 'Fast moving fulfillment slot in Warehouse Zone A.'}
              </p>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-orange-500/20">
                <span>Capacity: <strong>{assignedBin?.capacityUnits || 250} units</strong></span>
                <span>Zone: <strong>{assignedBin?.zone || 'Zone A'}</strong></span>
              </div>
            </div>

            {/* Barcode & Inbound Info */}
            <div className="border-t border-slate-200 dark:border-white/10 pt-4 flex items-center justify-between gap-4 text-xs">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block font-medium">Inbound Timestamp</span>
                <span className="font-semibold text-navy-900 dark:text-white block mt-0.5">
                  {product.submittedAt}
                </span>
              </div>
              <div className="text-right">
                <span className="text-slate-500 dark:text-slate-400 block font-medium">Barcode / EAN-13</span>
                <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-navy-900 dark:text-slate-100 justify-end mt-0.5">
                  <Barcode className="w-4 h-4 text-slate-500" />
                  <span>
                    {product.barcode ||
                      `880${product.fullSku.replace(/[^0-9]/g, '').slice(0, 7) || '912048'}`}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column (8 Cols): COLOR & SIZE VARIANT STOCK MATRIX TABLE */}
        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-lg overflow-hidden">
            {/* Matrix Header */}
            <div className="p-5 border-b border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-extrabold text-base sm:text-lg text-navy-900 dark:text-white tracking-tight flex items-center gap-2">
                    <Palette className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                    <span>Color &amp; Size Variant Inventory Matrix</span>
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20">
                    {variants.length} Variant{variants.length === 1 ? '' : 's'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Physical warehouse stock breakdown for each specific color and size SKU configured for this product.
                </p>
              </div>

              <div className="text-right shrink-0">
                <span className="text-xs text-slate-500 dark:text-slate-400">Total Available: </span>
                <strong className="text-sm font-extrabold text-orange-600 dark:text-orange-400 tabular-nums">
                  {totalVariantStock - totalVariantReserved} pcs
                </strong>
              </div>
            </div>

            {/* Matrix Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50/80 dark:bg-navy-950/80 text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-white/10">
                  <tr>
                    <th className="py-3 px-4">Color</th>
                    <th className="py-3 px-3">Size</th>
                    <th className="py-3 px-3">Variant SKU</th>
                    <th className="py-3 px-3">Bin</th>
                    <th className="py-3 px-4 text-center">Available Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-white/10 font-medium">
                  {variants.map((v) => {
                    return (
                      <tr
                        key={v.id}
                        className="hover:bg-slate-50 dark:hover:bg-navy-800/40 transition-colors"
                      >
                        {/* Color */}
                        <td className="py-3 px-4 align-middle">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3.5 h-3.5 rounded-full inline-block border border-slate-300 dark:border-white/20 shadow-2xs shrink-0"
                              style={{ backgroundColor: v.colorHex }}
                            />
                            <span className="font-bold text-navy-900 dark:text-white whitespace-nowrap">
                              {v.colorName}
                            </span>
                          </div>
                        </td>

                        {/* Size */}
                        <td className="py-3 px-3 align-middle">
                          <span className="px-2.5 py-1 rounded-md text-xs font-extrabold bg-slate-100 dark:bg-navy-800 text-navy-900 dark:text-slate-100 border border-slate-200 dark:border-white/10 inline-block">
                            {v.size}
                          </span>
                        </td>

                        {/* Variant SKU */}
                        <td className="py-3 px-3 align-middle">
                          <span className="font-mono font-bold text-orange-600 dark:text-orange-400 whitespace-nowrap">
                            {v.sku}
                          </span>
                        </td>

                        {/* Bin */}
                        <td className="py-3 px-3 align-middle">
                          <span className="font-mono text-slate-600 dark:text-slate-300 font-semibold">
                            {product.status === 'PENDING_APPROVAL' ? 'Pending' : v.binCode}
                          </span>
                        </td>

                        {/* Available Stock */}
                        <td className="py-3 px-4 text-center align-middle">
                          <span
                            className={`tabular-nums font-bold ${
                              v.available > 20
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : v.available < 10
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {v.available} <span className="text-[11px] font-normal text-slate-500">pcs</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {/* Table Summary Footer */}
                <tfoot className="bg-slate-50 dark:bg-navy-950 font-bold text-xs text-navy-900 dark:text-white border-t border-slate-200 dark:border-white/10">
                  <tr>
                    <td colSpan={4} className="py-3 px-4">
                      Total Available Stock:
                    </td>
                    <td className="py-3 px-4 text-center tabular-nums text-emerald-600 dark:text-emerald-400 font-extrabold text-sm">
                      {totalVariantStock - totalVariantReserved} pcs
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2: RECENT CUSTOMER ORDERS + VIEW ALL IN PIPELINE ACTION */}
      <div className="space-y-4">
        <div className="rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-lg overflow-hidden">
          {/* Section Header */}
          <div className="p-5 border-b border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-base sm:text-lg text-navy-900 dark:text-white tracking-tight flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                  <span>Recent Customer Orders for this Product</span>
                </h3>
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20">
                  {recentOrders.length} {recentOrders.length === 1 ? 'Order' : 'Orders'}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Live customer orders placed for this SKU with customer name, contact phone, and delivery destination.
              </p>
            </div>

            <Link
              href={`/admin/orders/all?search=${encodeURIComponent(orderSearchQuery)}`}
              className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-xs font-bold text-white flex items-center gap-2 shadow-md shadow-orange-500/25 transition-all cursor-pointer shrink-0"
              title="View all historical orders for this product"
            >
              <Layers className="w-4 h-4" />
              <span>View All Orders for this SKU</span>
              <ExternalLink className="w-3.5 h-3.5 ml-0.5" />
            </Link>
          </div>

          {/* Real Orders List or Empty State */}
          {recentOrders.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <ShoppingCart className="w-9 h-9 text-slate-400 dark:text-slate-600 mx-auto" />
              <h4 className="text-sm font-bold text-navy-900 dark:text-white">
                No Customer Orders Placed Yet
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                When a customer or merchant places an order for <span className="font-mono font-semibold text-orange-600 dark:text-orange-400">{product.fullSku}</span>, it will appear here in real time.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-white/10 overflow-x-auto">
              {recentOrders.map((order) => {
                const isDelivered = order.stage === 'DELIVERED';
                const isShipped = order.stage === 'SHIPPED';
                const isDispatched = order.stage === 'DISPATCH';
                const isPacked = order.stage === 'PACK';
                const isReturned = order.stage === 'RETURNED';
                const isCancelled = order.stage === 'CANCELLED';

                const stageBadge = isDelivered ? (
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                    Delivered
                  </span>
                ) : isShipped ? (
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30">
                    Shipped
                  </span>
                ) : isDispatched ? (
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">
                    Ready Dispatch
                  </span>
                ) : isPacked ? (
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    Packed
                  </span>
                ) : isReturned ? (
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    Returned
                  </span>
                ) : isCancelled ? (
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30">
                    Cancelled
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">
                    Ready to Pick
                  </span>
                );

                return (
                  <div
                    key={order.id}
                    className="p-4 sm:p-5 hover:bg-slate-50 dark:hover:bg-navy-800/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                  >
                    {/* Customer, Phone & Delivery Address */}
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-orange-600 dark:text-orange-400 tabular-nums">
                          {order.orderNumber}
                        </span>
                        <span className="text-slate-400">·</span>
                        <div className="flex items-center gap-1 font-bold text-navy-900 dark:text-white">
                          <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{order.customerName}</span>
                        </div>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 dark:text-slate-400 font-mono">
                          {order.customerPhone}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-navy-800 text-[10px] font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10">
                          {order.variant}
                        </span>
                      </div>

                      {/* Address & City */}
                      <div className="flex items-start gap-1.5 text-slate-600 dark:text-slate-300">
                        <MapPin className="w-3.5 h-3.5 text-orange-500 shrink-0 mt-0.5" />
                        <span className="line-clamp-1">{order.customerAddress} ({order.city})</span>
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                        <span>Ordered: <strong>{order.createdAt}</strong></span>
                        <span>·</span>
                        <span>Courier: <strong>{order.courier}</strong></span>
                      </div>
                    </div>

                    {/* Price & Stage Status */}
                    <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-1.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200/60 dark:border-white/10">
                      <div>{stageBadge}</div>
                      <div className="text-right">
                        <span className="font-extrabold text-sm text-navy-900 dark:text-white tabular-nums block">
                          ৳{order.codAmount.toLocaleString()}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                          {order.qty} unit{order.qty > 1 ? 's' : ''} (COD)
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Variant Stock Adjust Modal */}
      <Modal
        isOpen={isAdjustModalOpen}
        onClose={() => setIsAdjustModalOpen(false)}
        title="Adjust Variant Physical Inventory (Color & Size)"
        size="lg"
      >
        <div className="space-y-4">
          {/* Product Summary Header */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {activeImage ? (
                <img
                  src={activeImage}
                  alt={product.title}
                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-white/10 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-white/10 shrink-0 flex items-center justify-center">
                  <Package className="w-5 h-5 text-slate-400 dark:text-slate-600" />
                </div>
              )}
              <div className="text-xs space-y-0.5 min-w-0">
                <div className="font-bold text-navy-900 dark:text-white truncate">{product.title}</div>
                <div className="tabular-nums font-mono font-bold text-orange-600 dark:text-orange-400">
                  {product.fullSku}
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  Bin: <strong className="text-orange-600 dark:text-orange-400 font-mono">{product.binCode}</strong>
                </div>
              </div>
            </div>

            <div className="text-right shrink-0 bg-white dark:bg-navy-900 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">Total After Adjust</span>
              <span className="text-base font-extrabold text-orange-600 dark:text-orange-400 tabular-nums">
                {variants.reduce((sum, v) => sum + (draftVariantStocks[v.id] ?? v.stock), 0)} pcs
              </span>
            </div>
          </div>

          {/* Variants Adjustment Table */}
          <div className="border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden">
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100/90 dark:bg-navy-950/90 sticky top-0 z-10 text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-white/10">
                  <tr>
                    <th className="py-2.5 px-3">Variant (Color / Size)</th>
                    <th className="py-2.5 px-2">SKU &amp; Bin</th>
                    <th className="py-2.5 px-2 text-center">Current</th>
                    <th className="py-2.5 px-3 text-center">Adjusted Physical Units</th>
                    <th className="py-2.5 px-3 text-right">Balance Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-white/10 font-medium">
                  {variants.map((v) => {
                    const currentDraft = draftVariantStocks[v.id] ?? v.stock;
                    const diff = currentDraft - v.stock;

                    return (
                      <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-navy-800/40">
                        {/* Variant Color & Size */}
                        <td className="py-2.5 px-3 align-middle">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3.5 h-3.5 rounded-full inline-block border border-slate-300 dark:border-white/20 shrink-0"
                              style={{ backgroundColor: v.colorHex }}
                            />
                            <div>
                              <span className="font-bold text-navy-900 dark:text-white block">
                                {v.colorName}
                              </span>
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-slate-100 dark:bg-navy-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10 inline-block mt-0.5">
                                Size {v.size}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* SKU & Bin */}
                        <td className="py-2.5 px-2 align-middle">
                          <div className="font-mono text-[11px] font-bold text-orange-600 dark:text-orange-400">
                            {v.sku}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            Bin: {v.binCode}
                          </div>
                        </td>

                        {/* Current */}
                        <td className="py-2.5 px-2 text-center align-middle font-bold tabular-nums text-slate-600 dark:text-slate-300">
                          {v.stock} pcs
                        </td>

                        {/* Adjusted Physical Units (+ / - and direct input) */}
                        <td className="py-2.5 px-3 text-center align-middle">
                          <div className="inline-flex items-center rounded-lg p-0.5 border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-950 shadow-2xs">
                            <button
                              type="button"
                              onClick={() => handleDeltaDraftStock(v.id, -1)}
                              disabled={currentDraft <= 0}
                              className="w-6 h-6 rounded flex items-center justify-center font-bold text-slate-700 dark:text-slate-200 hover:text-white hover:bg-orange-600 disabled:opacity-30 transition-colors cursor-pointer"
                              title="Decrease by 1"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={0}
                              value={currentDraft}
                              onChange={(e) =>
                                handleUpdateDraftStock(v.id, parseInt(e.target.value) || 0)
                              }
                              className="w-12 text-center text-xs font-extrabold tabular-nums bg-transparent text-navy-900 dark:text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleDeltaDraftStock(v.id, 1)}
                              className="w-6 h-6 rounded flex items-center justify-center font-bold text-slate-700 dark:text-slate-200 hover:text-white hover:bg-orange-600 transition-colors cursor-pointer"
                              title="Increase by 1"
                            >
                              +
                            </button>
                          </div>
                        </td>

                        {/* Balance Change */}
                        <td className="py-2.5 px-3 text-right align-middle tabular-nums font-bold">
                          {diff > 0 ? (
                            <span className="text-emerald-600 dark:text-emerald-400">+{diff} pcs</span>
                          ) : diff < 0 ? (
                            <span className="text-rose-600 dark:text-rose-400">{diff} pcs</span>
                          ) : (
                            <span className="text-slate-400 font-normal">No change</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Adjustment Reason */}
          <div>
            <label className="block text-xs font-bold text-navy-900 dark:text-slate-200 mb-1.5">
              Adjustment Reason &amp; Audit Reference
            </label>
            <select
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-white/15 text-navy-900 dark:text-slate-100 focus:outline-none focus:border-orange-500 font-medium"
            >
              <option value="Stock audit cycle recount">Stock audit cycle recount</option>
              <option value="New inbound shipment verified">New inbound shipment verified</option>
              <option value="Damaged item write-off">Damaged item write-off</option>
              <option value="Manual discrepancy correction">Manual discrepancy correction</option>
            </select>
          </div>

          {/* Modal Actions */}
          <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                const resetDraft: Record<string, number> = {};
                variants.forEach((v) => {
                  resetDraft[v.id] = v.stock;
                });
                setDraftVariantStocks(resetDraft);
              }}
              className="text-xs font-bold text-slate-500 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
            >
              Reset to Current
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsAdjustModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveVariantStockAdjustments}
                className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold cursor-pointer transition-colors shadow-md shadow-orange-500/20"
              >
                Save Variant Adjustments
              </button>
            </div>
          </div>
        </div>
      </Modal>

      <AcceptStockModal
        isOpen={isAcceptStockOpen}
        onClose={() => setIsAcceptStockOpen(false)}
        product={product}
        bins={bins}
        onConfirm={handleAcceptStockInDetails}
      />

      <ApprovalActionModal
        isOpen={Boolean(approvalModalData)}
        onClose={() => setApprovalModalData(null)}
        approvalData={approvalModalData}
        bins={bins}
        onConfirm={handleConfirmApprovalInDetails}
      />

      <ProductRevisionReviewModal
        isOpen={revisionModalState.open && Boolean(product.pendingEdit)}
        onClose={() => setRevisionModalState({ open: false, rejectMode: false })}
        mode="ADMIN"
        initialRejectMode={revisionModalState.rejectMode}
        product={{
          id: product.id,
          title: product.title,
          sku: product.fullSku,
          imageUrl: product.imageUrl,
          merchantName: product.merchantName,
          merchantCode: product.merchantCode,
          stock: product.stock,
          bin: product.binCode,
        }}
        pendingEdit={product.pendingEdit ?? null}
        onApprove={handleApprovePendingEdit}
        onReject={handleRejectPendingEdit}
      />
    </div>
  );
}
