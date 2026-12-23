'use client';

import React, { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  MemoPrintFormat,
  getSavedMemoPrintFormat,
  runIsolatedInvoicePrint,
  saveMemoPrintFormat,
} from '@/lib/printUtils';
import {
  ArrowLeft,
  Printer,
  Feather,
  Truck,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  User,
  Package,
  PackageCheck,
  Loader2,
  Layers,
  Banknote,
  FileText,
  AlertTriangle,
  RotateCcw,
  Boxes,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  PhoneCall,
  CreditCard,
  AlertCircle,
  MoreVertical,
  CheckCheck,
  RefreshCw,
  UserCheck,
  UserCog,
  Activity,
  XCircle,
  ExternalLink,
  Link2,
} from 'lucide-react';
import { shippingApi } from '@/lib/api/shippingApi';
import { staffApi, getCachedStaffDirectory } from '@/lib/api/staffApi';
import { buildCourierTrackingLink, type StaffProfileDto } from '@fulfillio/contracts';
import {
  CourierPartner,
  OrderStaffActivityEntry,
  PendingConfirmationAction,
  WarehousePipelineOrder,
  OrderItem,
  getOrderHistoryStatus,
  getOrderPickProgress,
} from '../types';
import { INITIAL_PIPELINE_ORDERS, STORAGE_KEY_ORDERS } from '../mockData';
import { ActionConfirmModal } from './modals/ActionConfirmModal';
import type { IsolatedPrintMode } from './print/IsolatedPrintPortal';
import type { CustomerNotePrintOptions } from '@/features/shared/thermal-print/CustomerNoteCard';

const MemoPreviewModal = dynamic(
  () => import('./modals/MemoPreviewModal').then((m) => m.MemoPreviewModal),
  { ssr: false },
);

const CustomerNotePrintModal = dynamic(
  () => import('./modals/CustomerNotePrintModal').then((m) => m.CustomerNotePrintModal),
  { ssr: false },
);

const IsolatedPrintPortal = dynamic(
  () => import('./print/IsolatedPrintPortal').then((m) => m.IsolatedPrintPortal),
  { ssr: false },
);
import { FraudRatioBadge } from '@/components/ui/FraudRatioBadge';
import {
  getStoredMerchantOrdersForCode,
  convertMerchantOrderToWarehouse,
  getStoredMerchantProductsForCode,
  getStoredMerchantMemosForCode,
  getStoredMerchantProfileForCode,
  getStoredMerchantDirectory,
  getStoredAdminProducts,
  fetchOrderByIdFromDatabase,
  pickOrderItemInDatabase,
  updateOrderStatusInDatabase,
  updateOrderNotesInDatabase,
  cancelOrderInDatabase,
  syncAdminOrdersToMerchant,
  getActiveWorkerSession,
} from '@/lib/warehouseSync';

interface OrderDetailsViewProps {
  orderId: string;
  portalMode?: 'admin' | 'worker';
}

export function OrderDetailsView({ orderId, portalMode = 'admin' }: OrderDetailsViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromAllOrders = searchParams.get('from') === 'all';
  const backHref =
    portalMode === 'worker'
      ? '/wms/pick'
      : fromAllOrders
      ? '/admin/orders/all'
      : '/admin/orders';
  const backLabel =
    portalMode === 'worker'
      ? 'Pick Queue'
      : fromAllOrders
      ? 'All Orders'
      : 'Order Pipeline';
  const [order, setOrder] = useState<WarehousePipelineOrder | null>(null);
  const [staffList, setStaffList] = useState<StaffProfileDto[]>(() => getCachedStaffDirectory());
  const [isLoaded, setIsLoaded] = useState(false);
  const [previewMemo, setPreviewMemo] = useState<WarehousePipelineOrder | null>(null);
  const [previewNote, setPreviewNote] = useState<WarehousePipelineOrder | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingConfirmationAction | null>(null);
  const [activePrintMode, setActivePrintMode] = useState<IsolatedPrintMode>(null);
  const [memoPrintFormat, setMemoPrintFormat] = useState<MemoPrintFormat>(() =>
    getSavedMemoPrintFormat()
  );
  const [customerNoteOptions, setCustomerNoteOptions] =
    useState<CustomerNotePrintOptions | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedTracking, setCopiedTracking] = useState(false);
  const [copiedTrackingLink, setCopiedTrackingLink] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isTimelineMobileExpanded, setIsTimelineMobileExpanded] = useState(false);
  const [isSyncingCourier, setIsSyncingCourier] = useState(false);
  const [liveCourierStatus, setLiveCourierStatus] = useState<string | null>(null);
  const [pickingItemKey, setPickingItemKey] = useState<string | null>(null);

  useEffect(() => {
    staffApi
      .listStaff()
      .then((list) => {
        if (Array.isArray(list)) setStaffList(list);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;

    const enrichItemBinsFromCatalog = (
      target: WarehousePipelineOrder,
      preferLiveCatalog = false,
    ): WarehousePipelineOrder => {
      const adminProds = getStoredAdminProducts();
      const mProds = target.merchantCode ? getStoredMerchantProductsForCode(target.merchantCode) : [];
      const resolveBin = (sku?: string, title?: string, currentBin?: string) => {
        const cleanSku = String(sku || '').trim().toUpperCase();
        const cleanTitle = String(title || '')
          .replace(/\s*\(\+\d+\s*more\)/gi, '')
          .replace(/\s*\+\s*\d+\s*more/gi, '')
          .trim()
          .toLowerCase();
        const adminMatch = adminProds.find(
          (ap) =>
            (cleanSku &&
              (String(ap.fullSku || '').trim().toUpperCase() === cleanSku ||
                String(ap.shortSku || '').trim().toUpperCase() === cleanSku ||
                (ap.variantsList || []).some(
                  (v) => String(v.variantSku || '').trim().toUpperCase() === cleanSku,
                ))) ||
            (cleanTitle && String(ap.title || '').trim().toLowerCase() === cleanTitle),
        );
        if (
          adminMatch?.binCode &&
          adminMatch.binCode !== 'Pending Approval' &&
          adminMatch.binCode !== 'Assigned on intake'
        ) {
          return adminMatch.binCode;
        }
        const merchMatch = mProds.find(
          (mp) =>
            (cleanSku && String(mp.sku || '').trim().toUpperCase() === cleanSku) ||
            (cleanTitle && String(mp.title || '').trim().toLowerCase() === cleanTitle),
        );
        if (
          merchMatch?.bin &&
          merchMatch.bin !== 'Pending Approval' &&
          merchMatch.bin !== 'Assigned on intake'
        ) {
          return merchMatch.bin;
        }
        return currentBin && currentBin !== 'Unassigned' ? currentBin : 'Unassigned';
      };

      const enrichedItems = target.items?.map((it) => ({
        ...it,
        bin:
          !preferLiveCatalog && it.bin && it.bin !== 'Unassigned'
            ? it.bin
            : resolveBin(it.sku, it.title, it.bin),
      }));

      return {
        ...target,
        bin:
          enrichedItems?.[0]?.bin ||
          (!preferLiveCatalog && target.bin && target.bin !== 'Unassigned'
            ? target.bin
            : resolveBin(target.sku, target.productTitle, target.bin)),
        items: enrichedItems,
      };
    };

    const loadOrder = async () => {
      try {
        const decodedId = decodeURIComponent(orderId).trim();
        const cleanId = decodedId.replace(/^#/, '').toLowerCase();

        // 1. Try PostgreSQL backend first for exact product & bin data
        const dbOrder = await fetchOrderByIdFromDatabase(decodedId);
        if (!cancelled && dbOrder) {
          setOrder(enrichItemBinsFromCatalog(dbOrder));
          setIsLoaded(true);
          return;
        }

        // 2. Fallback to Admin LocalStorage
        const stored = localStorage.getItem(STORAGE_KEY_ORDERS);
        let list = INITIAL_PIPELINE_ORDERS;
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            list = parsed;
          }
        }

        let found = list.find(
          (o) =>
            o.id.toLowerCase() === cleanId ||
            o.id.replace(/^#/, '').toLowerCase() === cleanId ||
            o.id === decodedId,
        );

        // 3. Cross-reference Merchant Orders to ensure multi-item/multi-variant & bin integrity
        const merchantCodes = getStoredMerchantDirectory()
          .map((m) => m.merchantCode)
          .filter(Boolean);
        for (const code of merchantCodes) {
          const merchantOrders = getStoredMerchantOrdersForCode(code);
          const matchedMerchantOrder = merchantOrders.find(
            (mo) =>
              mo.id.toLowerCase() === cleanId ||
              (mo.orderNumber && mo.orderNumber.replace(/^#/, '').toLowerCase() === cleanId),
          );

          if (matchedMerchantOrder) {
            const mProds = getStoredMerchantProductsForCode(code);
            const mProf = getStoredMerchantProfileForCode(code);
            const mMemos = getStoredMerchantMemosForCode(code, mProf);
            const converted = convertMerchantOrderToWarehouse(
              matchedMerchantOrder,
              mProds,
              mMemos,
              mProf,
            );

            if (found) {
              found = {
                ...found,
                productTitle: converted.productTitle,
                items:
                  converted.items && converted.items.length > 0
                    ? converted.items.map((ci, ciIdx) => {
                        const prevMatch =
                          found?.items?.find((fi) => (ci.id && fi.id === ci.id) || fi.sku === ci.sku) ||
                          found?.items?.[ciIdx];
                        if (!prevMatch) return ci;
                        return {
                          ...ci,
                          id: ci.id ?? prevMatch.id,
                          isPicked: prevMatch.isPicked,
                          pickedAt: prevMatch.pickedAt,
                          pickedByStaffId: prevMatch.pickedByStaffId,
                          pickedByStaffName: prevMatch.pickedByStaffName,
                        };
                      })
                    : found.items,
                subtotal: matchedMerchantOrder.subtotal ?? converted.subtotal ?? found.subtotal,
                deliveryFee:
                  matchedMerchantOrder.deliveryFee ?? converted.deliveryFee ?? found.deliveryFee,
                discount: matchedMerchantOrder.discount ?? converted.discount ?? found.discount,
                advancePayment:
                  matchedMerchantOrder.advancePayment ??
                  converted.advancePayment ??
                  found.advancePayment,
                paymentStatus:
                  matchedMerchantOrder.paymentStatus ??
                  converted.paymentStatus ??
                  found.paymentStatus,
                notes: matchedMerchantOrder.notes ?? converted.notes ?? found.notes,
                personalNote:
                  matchedMerchantOrder.personalNote ?? converted.personalNote ?? found.personalNote,
                courierNote:
                  matchedMerchantOrder.courierNote ?? converted.courierNote ?? found.courierNote,
              };
            } else {
              found = converted;
            }
            break;
          }
        }

        if (!cancelled) {
          const resolved = found || list[0] || null;
          setOrder(resolved ? enrichItemBinsFromCatalog(resolved, true) : null);
        }
      } catch (e) {
        console.error('Failed to load order details:', e);
        if (!cancelled) {
          setOrder(null);
        }
      } finally {
        if (!cancelled) {
          setIsLoaded(true);
        }
      }
    };

    loadOrder();

    return () => {
      cancelled = true;
    };
  }, [orderId]);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ message: msg, type });
    setTimeout(
      () => setToast((prev) => (prev?.message === msg ? null : prev)),
      type === 'error' ? 5000 : 3200
    );
  };

  const handleCopyId = () => {
    if (!order || typeof navigator === 'undefined') return;
    navigator.clipboard.writeText(order.id);
    setCopiedId(true);
    showToast(`Order ID ${order.id} copied to clipboard!`);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleCopyTracking = (code: string) => {
    if (typeof navigator === 'undefined') return;
    navigator.clipboard.writeText(code);
    setCopiedTracking(true);
    showToast(`Tracking Code ${code} copied!`);
    setTimeout(() => setCopiedTracking(false), 2000);
  };

  const handleCopyTrackingLink = (link: string) => {
    if (typeof navigator === 'undefined') return;
    navigator.clipboard.writeText(link);
    setCopiedTrackingLink(true);
    showToast('Courier tracking link copied!');
    setTimeout(() => setCopiedTrackingLink(false), 2000);
  };

  const handleSyncCourierStatus = async () => {
    if (!order || isSyncingCourier) return;
    setIsSyncingCourier(true);
    try {
      const res = await shippingApi.syncOrderStatus(order.id);
      setLiveCourierStatus(res.rawStatus);
      showToast(
        `${res.provider} status synced: ${res.rawStatus}${res.orderStatusUpdated && res.mappedOrderStatus ? ` (Order → ${res.mappedOrderStatus})` : ''}`,
      );
    } catch (err: any) {
      showToast(`Status sync failed: ${err?.message || 'Unable to reach courier API'}`);
    } finally {
      setIsSyncingCourier(false);
    }
  };

  const persistUpdatedOrder = (updated: WarehousePipelineOrder) => {
    setOrder(updated);
    try {
      const stored = localStorage.getItem(STORAGE_KEY_ORDERS);
      if (stored) {
        const list: WarehousePipelineOrder[] = JSON.parse(stored);
        const next = list.map((o) =>
          o.id === updated.id || (Boolean(updated.dbId) && o.dbId === updated.dbId) ? updated : o
        );
        localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(next));
        syncAdminOrdersToMerchant(next);
      }
      window.dispatchEvent(
        new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'AdminOrderStage' } })
      );
    } catch {}
  };

  const handleToggleItemPicked = async (item: OrderItem, idx: number) => {
    if (!order || order.stage !== 'PICK') return;
    const itemKey = item.id || `${item.sku}-${idx}`;
    if (pickingItemKey) return;

    const nextIsPicked = !Boolean(item.isPicked);
    const activeWorker = portalMode === 'worker' ? getActiveWorkerSession() : null;
    const actorName =
      activeWorker?.name || (portalMode === 'worker' ? 'Warehouse Staff' : 'Super Admin');
    const actorId = activeWorker?.id || null;
    const nowIso = new Date().toISOString();

    const previousOrder = order;
    const baseItems: OrderItem[] =
      order.items && order.items.length > 0
        ? order.items
        : [
            {
              sku: order.sku,
              title: order.productTitle,
              image: order.productImage,
              color: order.color || 'Standard',
              size: order.size || 'L',
              qty: order.qty || 1,
              unitPrice: Math.round(order.codAmount / (order.qty || 1)),
              bin: order.bin || 'A-01-02',
            },
          ];

    const updatedItems: OrderItem[] = baseItems.map((it, i) => {
      const matches = item.id ? it.id === item.id : i === idx;
      if (!matches) return it;
      return {
        ...it,
        isPicked: nextIsPicked,
        pickedAt: nextIsPicked ? nowIso : null,
        pickedByStaffId: nextIsPicked ? actorId : null,
        pickedByStaffName: nextIsPicked ? actorName : null,
      };
    });

    const optimisticOrder: WarehousePipelineOrder = {
      ...order,
      items: updatedItems,
      ...buildActorStamp(
        order,
        nextIsPicked ? 'ITEM_PICKED' : 'ITEM_UNPICKED',
        order.stage,
        `${nextIsPicked ? 'Picked' : 'Unpicked'} ${item.sku} (${item.title})`
      ),
    };

    const newPickedCount = updatedItems.filter((it) => Boolean(it.isPicked)).length;
    const totalCount = updatedItems.length;

    setPickingItemKey(itemKey);
    persistUpdatedOrder(optimisticOrder);

    try {
      if (item.id) {
        const res = await pickOrderItemInDatabase(
          order.dbId || order.id,
          item.id,
          nextIsPicked
        );
        if (!res.ok) {
          persistUpdatedOrder(previousOrder);
          showToast(res.error || 'Failed to update item pick status', 'error');
          return;
        }
        if (res.order && Array.isArray(res.order.items)) {
          const serverItemsById = new Map<string, any>(
            res.order.items.map((si: any) => [si.id, si])
          );
          const reconciledItems = updatedItems.map((it) => {
            if (!it.id) return it;
            const si = serverItemsById.get(it.id);
            if (!si) return it;
            return {
              ...it,
              isPicked: Boolean(si.isPicked),
              pickedAt: si.pickedAt ?? null,
              pickedByStaffId: si.pickedByStaffId ?? null,
              pickedByStaffName: si.pickedByStaffName ?? null,
            };
          });
          persistUpdatedOrder({
            ...optimisticOrder,
            items: reconciledItems,
          });
        }
      }

      showToast(
        nextIsPicked
          ? `Marked ${item.sku} as picked (${newPickedCount}/${totalCount})`
          : `Unmarked ${item.sku} (${newPickedCount}/${totalCount} picked)`
      );
    } catch {
      if (item.id) {
        persistUpdatedOrder(previousOrder);
        showToast('Failed to update item pick status. Please retry.', 'error');
      }
    } finally {
      setPickingItemKey(null);
    }
  };

  const buildActorStamp = (
    target: WarehousePipelineOrder,
    action: string,
    toStage: string,
    notes?: string
  ): Partial<WarehousePipelineOrder> => {
    const activeWorker = portalMode === 'worker' ? getActiveWorkerSession() : null;
    const actorName = activeWorker?.name || (portalMode === 'worker' ? 'Warehouse Staff' : 'Super Admin');
    const actorId = activeWorker?.id || null;
    const actorCode = activeWorker?.staffCode || null;
    const nowIso = new Date().toISOString();

    const activityEntry: OrderStaffActivityEntry = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orderId: target.id,
      staffId: actorId,
      staffCode: actorCode,
      staffName: actorName,
      action,
      fromStage: target.stage,
      toStage,
      notes: notes || null,
      createdAt: nowIso,
    };

    const stageActorPatch: Partial<WarehousePipelineOrder> = {};
    if (action === 'PICKED') {
      stageActorPatch.pickedByStaffId = actorId;
      stageActorPatch.pickedByStaffName = actorName;
      stageActorPatch.pickedAt = nowIso;
    } else if (action === 'PACKED_AND_PRINTED') {
      stageActorPatch.packedByStaffId = actorId;
      stageActorPatch.packedByStaffName = actorName;
      stageActorPatch.packedAt = nowIso;
    } else if (action === 'COURIER_BOOKED' || action === 'HANDED_OVER') {
      stageActorPatch.dispatchedByStaffId = actorId;
      stageActorPatch.dispatchedByStaffName = actorName;
      stageActorPatch.dispatchedAt = nowIso;
    }

    return {
      ...stageActorPatch,
      lastHandledByStaffId: actorId,
      lastHandledByStaffCode: actorCode,
      lastHandledByStaffName: actorName,
      lastHandledAt: nowIso,
      staffActivities: [activityEntry, ...(target.staffActivities || [])].slice(0, 25),
    };
  };

  const handleConfirmAction = async (
    action: PendingConfirmationAction,
    reasonInput?: string,
    courierOverride?: 'KEEP_ORDER_COURIER' | CourierPartner,
    _selectedStaffId?: string | null,
    memoFormat?: MemoPrintFormat
  ) => {
    if (!order) return;

    switch (action.type) {
      case 'MARK_PICKED': {
        const progress = getOrderPickProgress(order);
        if (!progress.canMoveToPack) {
          showToast(
            `Pick all items first before moving to Pack (${progress.pickedItems}/${progress.totalItems} picked, ${progress.remainingItems} left).`,
            'error'
          );
          return;
        }
        const previousOrder = order;
        const activeWorker = portalMode === 'worker' ? getActiveWorkerSession() : null;
        const actorName =
          activeWorker?.name || (portalMode === 'worker' ? 'Warehouse Staff' : 'Super Admin');
        const actorId = activeWorker?.id || null;
        const nowIso = new Date().toISOString();
        const pickedItemsList: OrderItem[] | undefined =
          order.items && order.items.length > 0
            ? order.items.map((it) => ({
                ...it,
                isPicked: true,
                pickedAt: it.pickedAt || nowIso,
                pickedByStaffId: it.pickedByStaffId || actorId,
                pickedByStaffName: it.pickedByStaffName || actorName,
              }))
            : order.items;
        const updated: WarehousePipelineOrder = {
          ...order,
          items: pickedItemsList,
          stage: 'PACK',
          dbStatus: 'PACKED',
          isMemoPrinted: false,
          holdReason: undefined,
          ...buildActorStamp(order, 'PICKED', 'PACK', 'Items verified & picked from bin'),
        };
        persistUpdatedOrder(updated);
        const ok = await updateOrderStatusInDatabase(order.dbId || order.id, 'PACKED', {
          isMemoPrinted: false,
        }).catch(() => false);
        if (!ok) {
          persistUpdatedOrder(previousOrder);
          showToast(
            'Could not move order to Pack on server. Ensure all items are picked and retry.',
            'error'
          );
        } else {
          showToast(`Order ${order.id} verified from Bin & moved to Pack!`);
        }
        break;
      }

      case 'MARK_WAITING': {
        const reason = reasonInput?.trim() || 'Awaiting merchant stock delivery';
        const updated: WarehousePipelineOrder = {
          ...order,
          stage: 'WAITING',
          dbStatus: 'ON_HOLD_STOCK',
          holdReason: reason,
          ...buildActorStamp(order, 'PUT_ON_HOLD', 'WAITING', reason),
        };
        persistUpdatedOrder(updated);
        await updateOrderStatusInDatabase(order.dbId || order.id, 'ON_HOLD_STOCK').catch(() => false);
        showToast(`Order ${order.id} moved to On Hold (${reason}).`);
        break;
      }

      case 'RESUME_PICK': {
        const updated: WarehousePipelineOrder = {
          ...order,
          stage: 'PICK',
          dbStatus: 'ALLOCATED',
          holdReason: undefined,
          ...buildActorStamp(order, 'RESUMED_PICK', 'PICK', 'Restored to Ready to Pick'),
        };
        persistUpdatedOrder(updated);
        await updateOrderStatusInDatabase(order.dbId || order.id, 'ALLOCATED').catch(() => false);
        showToast(`Order ${order.id} restored to Ready to Pick!`);
        break;
      }

      case 'PRINT_AND_PACK': {
        if (!order.isCourierBooked) {
          showToast('Please book courier first before printing memo.', 'error');
          return;
        }
        const ok = await updateOrderStatusInDatabase(order.dbId || order.id, 'PACKED', {
          isMemoPrinted: true,
        }).catch(() => false);
        if (!ok) {
          showToast('Failed to update order status to PACKED in database. Please retry.', 'error');
          return;
        }
        const effectiveFormat = memoFormat ?? memoPrintFormat;
        const formatLabel =
          effectiveFormat === 'POS_80MM' ? '80mm POS Receipt' : '4x6" Thermal Memo';
        const updated: WarehousePipelineOrder = {
          ...order,
          stage: 'DISPATCH',
          dbStatus: 'PACKED',
          isMemoPrinted: true,
          ...buildActorStamp(
            order,
            'PACKED_AND_PRINTED',
            'DISPATCH',
            `${formatLabel} printed & parcel sealed`
          ),
        };
        persistUpdatedOrder(updated);
        showToast(`Printed ${formatLabel} for ${order.id} & moved to 3. Courier Dispatch!`);
        handlePrint(effectiveFormat);
        break;
      }

      case 'BOOK_COURIER': {
        const finalCourier: CourierPartner =
          courierOverride && courierOverride !== 'KEEP_ORDER_COURIER'
            ? courierOverride
            : order.courier;
        if (!finalCourier) {
          showToast('Please select a Courier Partner before booking dispatch.', 'error');
          return;
        }
        const upper = String(finalCourier).toUpperCase();
        const providerCode: 'STEADFAST' | 'PATHAO' | 'REDX' = upper.includes('PATHAO')
          ? 'PATHAO'
          : upper.includes('REDX')
          ? 'REDX'
          : 'STEADFAST';
        try {
          const res = await shippingApi.bookConsignment({
            orderId: order.dbId || order.id,
            provider: providerCode,
          });
          const nextStage = order.isMemoPrinted ? 'DISPATCH' : order.stage;
          const updated: WarehousePipelineOrder = {
            ...order,
            courier: finalCourier,
            stage: nextStage,
            isCourierBooked: true,
            trackingCode: res.trackingCode,
            consignmentId: res.consignmentId,
            courierTrackingLink:
              res.trackingLink ||
              buildCourierTrackingLink(finalCourier, res.trackingCode) ||
              undefined,
            ...buildActorStamp(
              order,
              'COURIER_BOOKED',
              nextStage,
              `Booked with ${finalCourier} (Tracking: ${res.trackingCode})`
            ),
          };
          persistUpdatedOrder(updated);
          showToast(
            nextStage === 'PACK'
              ? `Booked ${order.id} via Courier API! Ready to print 4x6" Memo & Move to Dispatch.`
              : `Booked ${order.id} with ${finalCourier} (Tracking: ${res.trackingCode})!`
          );
        } catch (err: any) {
          showToast(`Courier booking failed: ${err?.message || 'Check courier settings.'}`, 'error');
        }
        break;
      }

      case 'CONFIRM_HANDOVER': {
        if (!order.isCourierBooked || !order.trackingCode) {
          showToast('Book courier first before handover (no Tracking ID yet).', 'error');
          return;
        }
        const ok = await updateOrderStatusInDatabase(order.dbId || order.id, 'DISPATCHED').catch(
          () => false
        );
        if (!ok) {
          showToast('Failed to update order to DISPATCHED in database. Please retry.', 'error');
        }
        const updated: WarehousePipelineOrder = {
          ...order,
          stage: 'HANDED_OVER',
          dbStatus: 'DISPATCHED',
          isCourierBooked: true,
          handedOverAt: 'Just now',
          ...buildActorStamp(
            order,
            'HANDED_OVER',
            'HANDED_OVER',
            `Handed over to ${order.courier || 'courier'} pickup rider`
          ),
        };
        persistUpdatedOrder(updated);
        showToast(`Order ${order.id} handed over to courier rider!`);
        break;
      }

      case 'CANCEL_ORDER': {
        const cancelReason = reasonInput?.trim() || 'Cancelled from Order Details';
        cancelOrderInDatabase(order.id, cancelReason).catch(() => {});
        const updated: WarehousePipelineOrder = {
          ...order,
          stage: 'CANCELLED',
          holdReason: cancelReason,
          ...buildActorStamp(order, 'CANCELLED', 'CANCELLED', cancelReason),
        };
        persistUpdatedOrder(updated);
        showToast(`Order ${order.id} cancelled and moved to Returns & Cancellations.`);
        break;
      }
    }
  };

  const cancelPrintRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cancelPrintRef.current?.();
    };
  }, []);

  const handlePrint = (format?: MemoPrintFormat) => {
    if (!order) return;
    cancelPrintRef.current?.();
    const effectiveFormat = format ?? memoPrintFormat;
    if (format) {
      setMemoPrintFormat(format);
      saveMemoPrintFormat(format);
    }
    setCustomerNoteOptions(null);
    setActivePrintMode('MEMOS');
    cancelPrintRef.current = runIsolatedInvoicePrint(
      () => {
        cancelPrintRef.current = null;
        setActivePrintMode(null);
      },
      { memoFormat: effectiveFormat }
    );
  };

  const handlePrintOrderSkuLabel = () => {
    if (!order) return;
    cancelPrintRef.current?.();
    setCustomerNoteOptions(null);
    setActivePrintMode('ORDER_SKU_LABEL');
    cancelPrintRef.current = runIsolatedInvoicePrint(() => {
      cancelPrintRef.current = null;
      setActivePrintMode(null);
    });
  };

  const handlePrintCustomerNote = (
    targetOrder: WarehousePipelineOrder,
    options: CustomerNotePrintOptions
  ) => {
    const trimmed = options.noteText.trim();
    if (!trimmed) return;
    if (order && trimmed !== (order.personalNote || '').trim()) {
      setOrder({ ...order, personalNote: trimmed });
      void updateOrderNotesInDatabase(targetOrder.dbId || targetOrder.id, {
        personalNote: trimmed,
      });
    }
    cancelPrintRef.current?.();
    setPreviewNote(null);
    setCustomerNoteOptions(options);
    setActivePrintMode('CUSTOMER_NOTE');
    cancelPrintRef.current = runIsolatedInvoicePrint(() => {
      cancelPrintRef.current = null;
      setActivePrintMode(null);
    });
  };

  if (!isLoaded) {
    return (
      <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-sm animate-pulse">
        Loading order details...
      </div>
    );
  }

  if (!order) {
    return (
      <div className="p-8 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-center space-y-4">
        <h2 className="text-lg font-bold text-navy-900 dark:text-white">Order Not Found</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          No order matching ID &ldquo;{orderId}&rdquo; was found in the warehouse system.
        </p>
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 text-white font-bold text-xs"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to {backLabel}</span>
        </Link>
      </div>
    );
  }

  // Multi-item / Multi-variant resolution:
  // Clean every variant's title - NEVER display "(+1 more)" or "+ 1 more"
  const rawLineItems: OrderItem[] =
    order.items && order.items.length > 0
      ? order.items
      : [
          {
            sku: order.sku,
            title: order.productTitle,
            image: order.productImage,
            color: order.color || 'Standard',
            size: order.size || 'L',
            qty: order.qty || 1,
            unitPrice: Math.round(order.codAmount / (order.qty || 1)),
            bin: order.bin || 'A-01-02',
          },
        ];

  const lineItems: OrderItem[] = rawLineItems.map((item) => ({
    ...item,
    title: (item.title || 'Warehouse Order Item')
      .replace(/\s*\(\+\d+\s*more\)/gi, '')
      .replace(/\s*\+\s*\d+\s*more/gi, '')
      .trim(),
  }));

  const totalItemCount = lineItems.reduce((acc, curr) => acc + curr.qty, 0);
  const pickProgress = getOrderPickProgress(order);

  // Financial calculations
  const subtotal =
    order.subtotal ?? lineItems.reduce((acc, it) => acc + it.unitPrice * it.qty, 0);
  const deliveryFee = order.deliveryFee ?? 80;
  const discount = order.discount ?? 0;
  const advancePayment = order.advancePayment ?? 0;
  const orderTotal =
    order.totalAmount ?? Math.max(0, subtotal + deliveryFee - discount);
  const codAmount =
    order.codAmount !== undefined && order.codAmount !== null
      ? order.codAmount
      : Math.max(0, orderTotal - advancePayment);

  // Customer initials
  const customerInitials =
    order.customerName
      ? order.customerName
          .split(' ')
          .map((n) => n[0])
          .slice(0, 2)
          .join('')
          .toUpperCase()
      : 'CU';

  // Tracking code & direct courier link
  const trackingCode = order.trackingCode?.trim() || '';
  const trackingLink =
    order.courierTrackingLink || buildCourierTrackingLink(order.courier, trackingCode);

  // Stage Badge style
  const getStageBadge = (targetOrder: WarehousePipelineOrder) => {
    const historyStatus = getOrderHistoryStatus(targetOrder);
    const dbUpper = String(targetOrder.dbStatus || '').toUpperCase();
    switch (historyStatus) {
      case 'DELIVERED':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {dbUpper === 'PARTIAL_DELIVERED' ? 'Partial Delivered' : 'Delivered'}
          </span>
        );
      case 'HANDED_OVER':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-pulse" />
            Shipped
          </span>
        );
      case 'COURIER_BOOKED':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Courier Booked
          </span>
        );
      case 'RETURNED':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            Returned
          </span>
        );
      case 'DISPATCH':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-pulse" />
            Dispatch Ready
          </span>
        );
      case 'PACK':
        return targetOrder.isCourierBooked ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Booked · Print Memo
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-pulse" />
            Packing · Book Courier
          </span>
        );
      case 'WAITING':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
            On Hold / Waiting
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
            Cancelled
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
            Picking Bay (WMS)
          </span>
        );
    }
  };

  // Payment Badge style
  const getPaymentBadge = () => {
    const status = order.paymentStatus || (advancePayment >= orderTotal ? 'Paid' : advancePayment > 0 ? 'Partial' : 'Unpaid');
    switch (status) {
      case 'Paid':
        return (
          <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Paid (100%)
          </span>
        );
      case 'Partial':
        return (
          <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/30 flex items-center gap-1">
            <AlertCircle className="h-3.5 w-3.5" />
            Partial (Adv: ৳{advancePayment.toLocaleString()})
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30 flex items-center gap-1">
            <AlertCircle className="h-3.5 w-3.5" />
            Unpaid (COD Due)
          </span>
        );
    }
  };

  const formatTimelineDate = (isoOrStr?: string | null, fallback = 'Pending') => {
    if (!isoOrStr) return fallback;
    const d = new Date(isoOrStr);
    if (Number.isNaN(d.getTime())) return isoOrStr;
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const findStaffActivity = (actions: string[]) =>
    (order.staffActivities || []).find((act) =>
      actions.includes(String(act.action || '').toUpperCase()),
    );

  const pickActivity = findStaffActivity(['PICKED', 'RESUMED_PICK']);
  const packActivity = findStaffActivity(['PACKED_AND_PRINTED', 'PACKED', 'BARCODE_VERIFIED']);
  const bookActivity = findStaffActivity(['COURIER_BOOKED']);
  const handoverActivity = findStaffActivity(['HANDED_OVER', 'DISPATCHED', 'DELIVERED']);

  const pickedActor = order.pickedByStaffName || pickActivity?.staffName || null;
  const pickedCode = pickActivity?.staffCode || null;
  const packedActor = order.packedByStaffName || packActivity?.staffName || null;
  const packedCode = packActivity?.staffCode || null;
  const bookedActor = bookActivity?.staffName || (order.trackingCode ? order.dispatchedByStaffName : null) || null;
  const bookedCode = bookActivity?.staffCode || null;
  const handoverActor = order.dispatchedByStaffName || handoverActivity?.staffName || null;
  const handoverCode = handoverActivity?.staffCode || null;

  const isPickedDone =
    Boolean(order.pickedAt || pickedActor) ||
    (order.stage !== 'PICK' && order.stage !== 'WAITING' && order.stage !== 'CANCELLED');
  const isPackedDone =
    Boolean(order.packedAt || packedActor || order.isMemoPrinted) ||
    order.stage === 'DISPATCH' ||
    order.stage === 'HANDED_OVER';
  const isCourierBookedDone =
    Boolean(order.trackingCode || bookActivity) || order.stage === 'HANDED_OVER';
  const isHandoverDone = order.stage === 'HANDED_OVER';
  const dbStatusUpper = String(order.dbStatus || '').toUpperCase();
  const isDeliveredDone =
    dbStatusUpper === 'DELIVERED' || dbStatusUpper === 'PARTIAL_DELIVERED';

  // Timeline events (real stage staff attribution + real timestamps)
  const timelineEvents: Array<{
    title: string;
    description: string;
    timestamp: string;
    isCompleted: boolean;
    staffName?: string | null;
    staffCode?: string | null;
    staffRoleLabel?: string;
    badgeTone?: 'amber' | 'indigo' | 'sky' | 'emerald' | 'slate';
  }> = [
    {
      title: 'Order Confirmed & Stock Reserved',
      description: `Stock reserved for ${order.merchantName}.`,
      timestamp: formatTimelineDate(order.createdAtIso || order.createdAt, order.createdAt),
      isCompleted: true,
      staffName: order.assignedStaffName ? `Assigned: ${order.assignedStaffName}` : null,
      staffCode: order.assignedStaffCode || null,
      badgeTone: 'slate',
    },
    {
      title: 'Picked from Warehouse Bin',
      description: `Bin locations: ${Array.from(new Set(lineItems.map((i) => i.bin))).join(', ')}.`,
      timestamp: isPickedDone
        ? formatTimelineDate(order.pickedAt || pickActivity?.createdAt, 'Completed')
        : 'Pending pick',
      isCompleted: isPickedDone,
      staffName: pickedActor,
      staffCode: pickedCode,
      staffRoleLabel: 'Picked by',
      badgeTone: 'amber',
    },
    {
      title: 'Courier Booked & Tracking Assigned',
      description:
        order.isCourierBooked && trackingCode
          ? `${order.courier || 'Courier'} consignment created with tracking ${trackingCode}.`
          : 'Awaiting courier booking & live tracking assignment.',
      timestamp: isCourierBookedDone
        ? formatTimelineDate(bookActivity?.createdAt || order.dispatchedAt, 'Booked')
        : 'Pending booking',
      isCompleted: isCourierBookedDone,
      staffName: bookedActor,
      staffCode: bookedCode,
      staffRoleLabel: 'Booked by',
      badgeTone: 'sky',
    },
    {
      title: 'Packed & 4x6" Memo Printed',
      description: 'Parcel sealed and 4x6" thermal shipping memo printed.',
      timestamp: isPackedDone
        ? formatTimelineDate(order.packedAt || packActivity?.createdAt, 'Completed')
        : 'Pending memo print',
      isCompleted: isPackedDone,
      staffName: packedActor,
      staffCode: packedCode,
      staffRoleLabel: 'Packed by',
      badgeTone: 'indigo',
    },
    {
      title: 'Courier Handover Completed',
      description: 'Parcel handed over to carrier dispatch rider for door delivery.',
      timestamp: isHandoverDone
        ? formatTimelineDate(order.handedOverAt || order.dispatchedAt || handoverActivity?.createdAt, 'Completed')
        : 'Pending handover',
      isCompleted: isHandoverDone,
      staffName: isHandoverDone ? handoverActor : null,
      staffCode: isHandoverDone ? handoverCode : null,
      staffRoleLabel: 'Handover by',
      badgeTone: 'emerald',
    },
    {
      title: 'Delivered to Customer',
      description:
        dbStatusUpper === 'PARTIAL_DELIVERED'
          ? 'Parcel partially delivered by courier.'
          : 'Parcel delivered to customer and confirmed by courier.',
      timestamp: isDeliveredDone
        ? formatTimelineDate(order.deliveredAt, 'Delivered')
        : 'Awaiting courier delivery',
      isCompleted: isDeliveredDone,
      badgeTone: 'emerald',
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {toast && (
        <div
          className={`fixed top-6 right-6 z-50 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 text-xs font-bold animate-in fade-in max-w-md ${
            toast.type === 'error' ? 'bg-rose-600 text-white' : 'bg-orange-600 text-white'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Top Breadcrumb Nav */}
      <nav className="flex items-center gap-2 text-xs text-slate-500">
        <Link
          href={portalMode === 'worker' ? '/wms' : '/admin'}
          className="hover:text-orange-600 transition-colors"
        >
          {portalMode === 'worker' ? 'Staff Home' : 'Overview'}
        </Link>
        <span>&gt;</span>
        <Link href={backHref} className="hover:text-orange-600 transition-colors">
          {backLabel}
        </Link>
        <span>&gt;</span>
        <span className="text-navy-900 dark:text-slate-200 font-mono font-bold">
          {order.id}
        </span>
      </nav>

      {/* Header Bar */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white dark:bg-navy-900/80 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-white/10 shadow-sm">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => router.push(backHref)}
              className="p-1.5 hover:bg-slate-100 dark:hover:bg-navy-800 rounded-lg text-slate-500 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white transition-colors cursor-pointer"
              title={`Back to ${backLabel}`}
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-navy-900 dark:text-white flex items-center gap-2.5">
              <span>Order</span>
              <span className="font-mono text-emerald-600 dark:text-emerald-400">{order.id}</span>
            </h1>
            {getStageBadge(order)}
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 text-xs text-slate-500 dark:text-slate-400 mt-2 pl-9 flex-wrap">
            <span>{order.createdAt}</span>
            <span>•</span>
            <button
              type="button"
              onClick={handleCopyId}
              className="inline-flex items-center gap-1 hover:text-orange-600 dark:hover:text-orange-400 transition-colors font-mono cursor-pointer"
            >
              {copiedId ? (
                <Check className="h-3 w-3 text-emerald-500" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              <span>{copiedId ? 'Copied' : 'Copy ID'}</span>
            </button>
            <span>•</span>
            <span className="font-semibold text-navy-900 dark:text-slate-200">
              Merchant: <strong className="text-orange-600 dark:text-orange-400">{order.merchantName}</strong> ({order.merchantCode})
            </span>
            {order.memoCode && (
              <>
                <span>•</span>
                <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 font-mono text-[11px] font-bold">
                  Memo: {order.memoCode}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2.5 w-full md:w-auto justify-end flex-wrap">
          {/* Stage Progression Action (All require confirmation popup) */}
          {order.stage === 'PICK' && (
            <button
              type="button"
              disabled={!pickProgress.canMoveToPack}
              onClick={() => {
                if (!pickProgress.canMoveToPack) return;
                setPendingAction({ type: 'MARK_PICKED', orders: [order] });
              }}
              title={
                pickProgress.canMoveToPack
                  ? 'Mark order picked and move to Pack'
                  : `All items must be picked before moving to Pack (${pickProgress.pickedItems}/${pickProgress.totalItems} picked)`
              }
              className={
                pickProgress.canMoveToPack
                  ? 'px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-indigo-500/20 transition-all cursor-pointer min-h-[38px]'
                  : 'px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-white/10 font-bold text-xs flex items-center gap-1.5 cursor-not-allowed min-h-[38px]'
              }
            >
              <Boxes className="w-4 h-4" />
              <span>
                {pickProgress.canMoveToPack
                  ? 'Mark Picked → Move to Pack'
                  : `Pick ${pickProgress.remainingItems} More to Pack`}
              </span>
            </button>
          )}

          {(order.stage === 'PICK' || order.stage === 'WAITING') && (
            <button
              type="button"
              onClick={handlePrintOrderSkuLabel}
              className="px-3.5 py-2 rounded-xl bg-orange-500/10 hover:bg-orange-500/15 border border-orange-500/30 text-xs font-bold text-orange-700 dark:text-orange-300 flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer min-h-[38px]"
            >
              <Printer className="w-4 h-4 text-orange-600 dark:text-orange-400" />
              <span>Print Order ID &amp; SKU</span>
            </button>
          )}

          {order.stage === 'WAITING' && (
            <button
              type="button"
              onClick={() => setPendingAction({ type: 'RESUME_PICK', orders: [order] })}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition-all cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Resume Pick</span>
            </button>
          )}

          {order.stage === 'PACK' && !order.isCourierBooked && (
            <button
              type="button"
              onClick={() => setPendingAction({ type: 'BOOK_COURIER', orders: [order] })}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition-all cursor-pointer"
            >
              <Truck className="w-4 h-4" />
              <span>Book Courier</span>
            </button>
          )}

          {order.stage === 'PACK' && order.isCourierBooked && (
            <button
              type="button"
              onClick={() => setPendingAction({ type: 'PRINT_AND_PACK', orders: [order] })}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-500/20 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print 4x6&quot; Memo &amp; Move to Dispatch</span>
            </button>
          )}

          {order.stage === 'DISPATCH' && !order.isCourierBooked && (
            <button
              type="button"
              onClick={() => setPendingAction({ type: 'BOOK_COURIER', orders: [order] })}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition-all cursor-pointer"
            >
              <Truck className="w-4 h-4" />
              <span>Book Courier</span>
            </button>
          )}

          {order.stage === 'DISPATCH' && order.isCourierBooked && (
            <button
              type="button"
              onClick={() => setPendingAction({ type: 'CONFIRM_HANDOVER', orders: [order] })}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-500/20 transition-all cursor-pointer"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Confirm Handover</span>
            </button>
          )}

          {order.personalNote && order.personalNote.trim() && (
            <button
              type="button"
              onClick={() => setPreviewNote(order)}
              className="px-3.5 py-2 rounded-xl bg-orange-500/10 hover:bg-orange-500/15 border border-orange-500/25 text-xs font-semibold text-orange-700 dark:text-orange-300 flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer min-h-[38px]"
            >
              <Feather className="w-4 h-4 text-orange-600 dark:text-orange-400" />
              <span>Print Personal Note</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setPreviewMemo(order)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-900 dark:text-slate-200 flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer min-h-[38px]"
          >
            <FileText className="w-4 h-4 text-indigo-500" />
            <span>Preview Slip</span>
          </button>

          <button
            type="button"
            onClick={() => handlePrint()}
            className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-orange-500/20 transition-all cursor-pointer active:scale-95 min-h-[38px]"
          >
            <Printer className="w-4 h-4" />
            <span>{memoPrintFormat === 'POS_80MM' ? 'Print 80mm Receipt' : 'Print 4x6" Memo'}</span>
          </button>

          {/* 3-dots dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsDropdownOpen(!isDropdownOpen)}
              className="p-2 rounded-xl border border-slate-200 dark:border-white/10 text-slate-500 hover:text-navy-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
              title="More actions"
            >
              <MoreVertical className="h-4 w-4" />
            </button>

            {isDropdownOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setIsDropdownOpen(false)} />
                <div className="absolute right-0 mt-2 w-56 rounded-xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 p-1.5 shadow-2xl z-30 text-xs space-y-1 animate-in fade-in zoom-in-95 duration-100">
                  <button
                    type="button"
                    onClick={() => {
                      setIsDropdownOpen(false);
                      handleCopyId();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800 rounded-lg transition-colors text-left cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5 text-slate-400" />
                    <span>Copy Order ID</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsDropdownOpen(false);
                      if (!trackingCode) {
                        showToast('No tracking code yet — book courier first.', 'error');
                        return;
                      }
                      handleCopyTracking(trackingCode);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800 rounded-lg transition-colors text-left cursor-pointer"
                  >
                    <Truck className="h-3.5 w-3.5 text-sky-500" />
                    <span>Copy Tracking Code</span>
                  </button>

                  {order.stage !== 'WAITING' &&
                    order.stage !== 'CANCELLED' &&
                    order.stage !== 'HANDED_OVER' && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsDropdownOpen(false);
                          setPendingAction({ type: 'MARK_WAITING', orders: [order] });
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30 rounded-lg transition-colors text-left cursor-pointer"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>Put On Hold / Waiting</span>
                      </button>
                    )}

                  {order.stage !== 'PICK' &&
                    order.stage !== 'CANCELLED' &&
                    order.stage !== 'HANDED_OVER' && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsDropdownOpen(false);
                          setPendingAction({ type: 'RESUME_PICK', orders: [order] });
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800 rounded-lg transition-colors text-left cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Re-route to Picking Bay</span>
                      </button>
                    )}

                  {order.stage !== 'CANCELLED' && order.stage !== 'HANDED_OVER' && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsDropdownOpen(false);
                        setPendingAction({ type: 'CANCEL_ORDER', orders: [order] });
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors text-left cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Cancel Order</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 4 Summary Scorecards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total COD Amount */}
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase tracking-wider">
            <span>COD Total Amount</span>
            <Banknote className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-navy-900 dark:text-white mt-2 tabular-nums">
            ৳ {codAmount.toLocaleString()}
          </div>
          <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-1 inline-block">
            Cash on Delivery Collection
          </span>
        </div>

        {/* Card 2: Items In Order */}
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase tracking-wider">
            <span>Items &amp; Variants</span>
            <Package className="w-4 h-4 text-orange-600 dark:text-orange-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-navy-900 dark:text-white mt-2 tabular-nums">
            {totalItemCount} Unit{totalItemCount > 1 ? 's' : ''}
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1 inline-block">
            {lineItems.length} Product Variant{lineItems.length > 1 ? 's' : ''} in package
          </span>
        </div>

        {/* Card 3: Assigned Courier */}
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase tracking-wider">
            <span>Courier Partner</span>
            <Truck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-navy-900 dark:text-white mt-2">
            {order.courier}
          </div>
          <span className="text-xs font-mono text-amber-600 dark:text-amber-400 font-bold mt-1 inline-block truncate max-w-full">
            {trackingCode || 'Pending booking'}
          </span>
        </div>

        {/* Card 4: Destination */}
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase tracking-wider">
            <span>Destination City</span>
            <MapPin className="w-4 h-4 text-purple-600 dark:text-purple-400" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-navy-900 dark:text-white mt-2 truncate">
            {order.city || 'Dhaka'}
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1 inline-block">
            Doorstep Courier Delivery
          </span>
        </div>
      </div>

      {/* Main Two-Column Layout (Merchant Order Details Style) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column (2 Cols on lg): Items Card + Payment Card + Timeline Card */}
        <div className="lg:col-span-2 space-y-6">
          {/* Card 1: Order Items & Variants (Merchant OrderItemsCard Style) */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 overflow-hidden shadow-sm">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-200/80 dark:border-white/10 flex flex-wrap justify-between items-center gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <Package className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-navy-900 dark:text-white">
                    Order Items &amp; Variants
                  </h3>
                  <p className="text-xs text-slate-400">
                    {lineItems.length} product variant{lineItems.length !== 1 ? 's' : ''} in this package
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {(order.stage === 'PICK' || order.stage === 'WAITING') &&
                  (pickProgress.remainingItems === 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-500/30">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>All {pickProgress.totalItems} Picked</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-orange-500/10 text-orange-700 dark:text-orange-300 font-bold border border-orange-500/30 tabular-nums">
                      <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
                      <span>
                        Picked {pickProgress.pickedItems}/{pickProgress.totalItems} · {pickProgress.remainingItems} Left
                      </span>
                    </span>
                  ))}

                <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 dark:bg-navy-800 text-slate-700 dark:text-slate-300 font-semibold border border-slate-200 dark:border-white/10">
                  {totalItemCount} item{totalItemCount !== 1 ? 's' : ''}
                </span>
              </div>
            </div>

            {order.stage === 'PICK' && !pickProgress.canMoveToPack && (
              <div className="px-4 sm:px-5 py-2.5 bg-amber-50/80 dark:bg-amber-950/25 border-b border-amber-200/80 dark:border-amber-500/20 flex items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
                <span className="font-semibold">
                  Pick all {pickProgress.totalItems} items below before moving this multi-item order to Pack.
                </span>
                <span className="font-mono font-bold shrink-0 tabular-nums">
                  {pickProgress.remainingItems} left
                </span>
              </div>
            )}

            {/* Items List */}
            <div className="p-4 sm:p-5 divide-y divide-slate-100 dark:divide-white/5">
              {lineItems.map((item, idx) => {
                const itemKey = item.id || `${item.sku}-${idx}`;
                const isItemPicked = Boolean(item.isPicked);
                const isSavingThisItem = pickingItemKey === itemKey;
                const pickedTooltip = isItemPicked
                  ? [
                      item.pickedByStaffName ? `Picked by ${item.pickedByStaffName}` : 'Picked',
                      item.pickedAt ? formatTimelineDate(item.pickedAt, '') : '',
                      order.stage === 'PICK' ? 'Click to unpick' : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : 'Click to mark item picked & done';

                return (
                  <div
                    key={itemKey}
                    className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      {/* Thumbnail */}
                      <img
                        src={
                          item.image ||
                          'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&w=150&q=80'
                        }
                        alt={item.title}
                        className="h-13 w-13 sm:h-16 sm:w-16 rounded-xl object-cover bg-slate-100 dark:bg-navy-800 border border-slate-200/80 dark:border-white/10 shrink-0"
                      />

                      <div className="min-w-0 space-y-1">
                        <h4 className="text-xs sm:text-sm font-bold text-navy-900 dark:text-white truncate">
                          {item.title}
                        </h4>

                        {/* Variant and Bin Pill */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-navy-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10">
                            <span className="h-2 w-2 rounded-full bg-orange-500 shrink-0" />
                            <span>
                              {item.color} · {item.size}
                            </span>
                          </span>

                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                            <MapPin className="h-3 w-3" />
                            <span>Bin: {item.bin || 'Unassigned'}</span>
                          </span>
                        </div>

                        <p className="text-[10px] sm:text-[11px] font-mono text-slate-400">
                          SKU: <span className="font-semibold text-slate-600 dark:text-slate-300">{item.sku}</span>
                        </p>

                        {isItemPicked && (item.pickedByStaffName || item.pickedAt) && (
                          <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                            {item.pickedByStaffName ? `Picked by ${item.pickedByStaffName}` : 'Picked'}
                            {item.pickedAt ? ` · ${formatTimelineDate(item.pickedAt, '')}` : ''}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Quantity, Price & Per-Item Pick Control */}
                    <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-4 shrink-0 pl-16 sm:pl-0">
                      <div className="text-left sm:text-right shrink-0">
                        <div className="text-xs sm:text-sm font-bold text-navy-900 dark:text-white tabular-nums">
                          ৳{(item.unitPrice * item.qty).toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
                          ৳{item.unitPrice.toLocaleString()} × {item.qty}
                        </div>
                      </div>

                      {order.stage === 'PICK' &&
                        (isItemPicked ? (
                          <button
                            type="button"
                            disabled={Boolean(pickingItemKey)}
                            onClick={() => handleToggleItemPicked(item, idx)}
                            title={pickedTooltip}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 font-bold text-xs transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait min-w-[104px]"
                          >
                            {isSavingThisItem ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            )}
                            <span>{isSavingThisItem ? 'Saving...' : 'Picked'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(pickingItemKey)}
                            onClick={() => handleToggleItemPicked(item, idx)}
                            title={pickedTooltip}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 active:scale-95 text-white font-bold text-xs shadow-sm shadow-orange-500/20 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait min-w-[104px]"
                          >
                            {isSavingThisItem ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                            ) : (
                              <PackageCheck className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>{isSavingThisItem ? 'Saving...' : 'Pick / Done'}</span>
                          </button>
                        ))}

                      {(order.stage === 'PACK' ||
                        order.stage === 'DISPATCH' ||
                        order.stage === 'HANDED_OVER') &&
                        isItemPicked && (
                          <span
                            title={pickedTooltip}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-[11px] font-bold"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>Picked</span>
                          </span>
                        )}

                      {order.stage === 'WAITING' &&
                        (isItemPicked ? (
                          <span
                            title={pickedTooltip}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-[11px] font-bold"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>Picked</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-navy-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-white/10 text-[11px] font-semibold">
                            <Clock className="h-3 w-3 shrink-0" />
                            <span>Unpicked</span>
                          </span>
                        ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Financial Breakdown Table (Exact Merchant OrderDetails style) */}
            <div className="p-4 sm:p-5 bg-slate-50 dark:bg-navy-950/70 border-t border-slate-200/80 dark:border-white/10 space-y-2.5 text-xs">
              <div className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>Subtotal</span>
                <span className="font-semibold text-navy-900 dark:text-slate-200">
                  ৳{subtotal.toLocaleString()}
                </span>
              </div>

              <div className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>Delivery Fee (Standard Courier)</span>
                <span className="font-semibold text-navy-900 dark:text-slate-200">
                  +৳{deliveryFee.toLocaleString()}
                </span>
              </div>

              {discount > 0 && (
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>Merchant Discount</span>
                  <span className="font-semibold">-৳{discount.toLocaleString()}</span>
                </div>
              )}

              {advancePayment > 0 && (
                <div className="flex justify-between text-sky-600 dark:text-sky-400">
                  <span>Advance Payment (Prepaid)</span>
                  <span className="font-semibold">-৳{advancePayment.toLocaleString()}</span>
                </div>
              )}

              <div className="pt-2.5 border-t border-slate-200 dark:border-white/10 flex justify-between items-center text-sm">
                <div>
                  <span className="font-bold text-navy-900 dark:text-white block">
                    Cash on Delivery (COD) Due
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Amount rider will collect upon delivery
                  </span>
                </div>
                <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                  ৳{codAmount.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Payment & Settlement Card (Exact Merchant OrderPaymentCard style) */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-200/80 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                  <CreditCard className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-navy-900 dark:text-white">
                    Payment &amp; Collection
                  </h3>
                  <p className="text-xs text-slate-400">Settlement terms and customer advance</p>
                </div>
              </div>

              {getPaymentBadge()}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950/70 border border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-navy-900 dark:text-slate-200 font-semibold">
                <Banknote className="h-4 w-4 text-emerald-500" />
                <span>Payment Method</span>
              </div>
              <span className="font-bold text-slate-700 dark:text-slate-300">
                Cash on Delivery (Courier COD)
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/80 dark:border-white/10 space-y-0.5">
                <span className="text-[11px] text-slate-400">Advance Collected</span>
                <div className="font-bold text-navy-900 dark:text-white">
                  ৳{advancePayment.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/80 dark:border-white/10 space-y-0.5">
                <span className="text-[11px] text-slate-400">Balance on Delivery</span>
                <div className="font-bold text-emerald-600 dark:text-emerald-400">
                  ৳{codAmount.toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          {/* Card 3: Fulfillment & Warehouse Timeline (Exact Merchant OrderTimelineCard style) */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-200/80 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <Clock className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-navy-900 dark:text-white">
                    Fulfillment Timeline
                  </h3>
                  <p className="text-xs text-slate-400">Warehouse intake and courier milestones</p>
                </div>
              </div>

              {/* Mobile toggle */}
              <button
                type="button"
                onClick={() => setIsTimelineMobileExpanded(!isTimelineMobileExpanded)}
                className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-navy-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
              >
                <span>{isTimelineMobileExpanded ? 'Collapse' : 'View Full History'}</span>
                {isTimelineMobileExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            <div
              className={`space-y-4 pt-2 ${
                isTimelineMobileExpanded ? 'block' : 'hidden lg:block'
              }`}
            >
              {timelineEvents.map((evt, idx) => (
                <div key={idx} className="flex items-start gap-3.5 relative">
                  {idx < timelineEvents.length - 1 && (
                    <div
                      className={`absolute left-3.5 top-7 bottom-0 w-0.5 -ml-px ${
                        evt.isCompleted
                          ? 'bg-emerald-500'
                          : 'bg-slate-200 dark:bg-white/10'
                      }`}
                    />
                  )}

                  <div
                    className={`h-7 w-7 rounded-full flex items-center justify-center shrink-0 z-10 ${
                      evt.isCompleted
                        ? 'bg-emerald-500 text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-navy-800 text-slate-400 border border-slate-200 dark:border-white/10'
                    }`}
                  >
                    {evt.isCompleted ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-slate-400" />
                    )}
                  </div>

                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h4 className="text-xs sm:text-sm font-bold text-navy-900 dark:text-white truncate">
                        {evt.title}
                      </h4>
                      <span className="text-[11px] text-slate-400 font-mono shrink-0">
                        {evt.timestamp}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {evt.description}
                    </p>
                    {evt.staffName && (
                      <div className="pt-0.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                            evt.badgeTone === 'amber'
                              ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
                              : evt.badgeTone === 'indigo'
                              ? 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25'
                              : evt.badgeTone === 'sky'
                              ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25'
                              : evt.badgeTone === 'emerald'
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                              : 'bg-slate-100 dark:bg-navy-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10'
                          }`}
                        >
                          <UserCheck className="w-3 h-3 shrink-0" />
                          <span>
                            {evt.staffRoleLabel ? `${evt.staffRoleLabel}: ` : ''}
                            {evt.staffName}
                            {evt.staffCode ? ` (${evt.staffCode})` : ''}
                          </span>
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column (1 Col on lg): Customer & Shipping + Merchant & Memo */}
        <div className="space-y-6">
          {/* Card 1: Customer & Shipping Details (Merchant OrderCustomerShippingCard style) */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 shadow-sm space-y-5">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-200/80 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-teal-500/10 border border-teal-500/20 flex items-center justify-center text-teal-600 dark:text-teal-400">
                  <User className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-navy-900 dark:text-white">
                    Customer &amp; Shipping
                  </h3>
                  <p className="text-xs text-slate-400">Recipient details &amp; carrier</p>
                </div>
              </div>

              <a
                href={`tel:${order.customerPhone}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-xs font-semibold transition-colors shrink-0 cursor-pointer"
              >
                <PhoneCall className="h-3.5 w-3.5" />
                <span>Call</span>
              </a>
            </div>

            {/* Recipient Profile */}
            <div className="flex items-start gap-3.5">
              <div className="h-11 w-11 rounded-full bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-sm shrink-0">
                {customerInitials}
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <h4 className="text-sm font-bold text-navy-900 dark:text-white truncate">
                  {order.customerName}
                </h4>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <a
                    href={`tel:${order.customerPhone}`}
                    className="font-mono text-slate-700 dark:text-slate-300 hover:text-orange-600 transition-colors"
                  >
                    {order.customerPhone}
                  </a>
                </div>

                <div className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 pt-1">
                  <MapPin className="h-3.5 w-3.5 text-indigo-500 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">
                    {order.customerAddress || `${order.city}, Bangladesh`}
                  </span>
                </div>
              </div>
            </div>

            {/* Optional Split Notes (ONLY shown when customer/merchant provided them) */}
            {(order.personalNote?.trim() || order.courierNote?.trim() || order.notes?.trim()) && (
              <div className="space-y-2.5">
                {order.personalNote?.trim() && (
                  <div className="rounded-xl bg-orange-50/80 dark:bg-orange-950/25 border border-orange-200/90 dark:border-orange-500/30 p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-orange-700 dark:text-orange-400">
                        <Feather className="h-3.5 w-3.5 shrink-0" />
                        <span>Personal Note (Put Inside Parcel)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewNote(order)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-500 text-[11px] font-bold text-white shadow-xs transition-colors cursor-pointer shrink-0"
                      >
                        <Feather className="h-3 w-3" />
                        <span>Print Personal Note</span>
                      </button>
                    </div>
                    <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                      {order.personalNote}
                    </p>
                  </div>
                )}

                {order.courierNote?.trim() && (
                  <div className="rounded-xl bg-sky-50/80 dark:bg-sky-950/25 border border-sky-200/90 dark:border-sky-500/30 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                        <Truck className="h-3.5 w-3.5 shrink-0" />
                        <span>Courier / Delivery Note</span>
                      </div>
                      <span className="text-[10px] font-semibold text-sky-600/80 dark:text-sky-300/80">
                        Invoice &amp; Courier Portal
                      </span>
                    </div>
                    <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                      {order.courierNote}
                    </p>
                  </div>
                )}

                {!order.personalNote?.trim() &&
                  !order.courierNote?.trim() &&
                  order.notes?.trim() && (
                    <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200/90 dark:border-amber-500/30 p-3.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        <span>Order Note (Legacy)</span>
                      </div>
                      <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                        {order.notes}
                      </p>
                    </div>
                  )}
              </div>
            )}

            {/* Fraud Ratio Badge */}
            <div className="pt-1">
              <FraudRatioBadge
                successRatio={order.customerPhone.endsWith('000') ? 42 : 95}
                compact={false}
              />
            </div>

            {/* Courier & Tracking Code Box */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950/80 border border-slate-200/80 dark:border-white/10 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Assigned Courier
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                  {order.courier}
                </span>
              </div>

              <div className="flex items-center justify-between pt-1">
                <div>
                  <span className="text-[10px] text-slate-400 block">Tracking ID</span>
                  <span className="font-mono font-bold text-navy-900 dark:text-slate-200">
                    {trackingCode || 'Pending booking'}
                  </span>
                </div>
                {trackingCode && (
                  <button
                    type="button"
                    onClick={() => handleCopyTracking(trackingCode)}
                    className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-navy-800 text-slate-500 hover:text-navy-900 dark:hover:text-white transition-colors cursor-pointer"
                    title="Copy Tracking ID"
                  >
                    {copiedTracking ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </div>

              {liveCourierStatus && (
                <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-white/10">
                  <span className="text-[10px] text-slate-400">Live Courier Status</span>
                  <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    {liveCourierStatus}
                  </span>
                </div>
              )}

              {trackingCode && (
                <div className="pt-2 border-t border-slate-200/70 dark:border-white/10 space-y-1.5">
                  {trackingLink && (
                    <div className="flex items-center gap-1.5">
                      <a
                        href={trackingLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 py-1.5 px-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                      >
                        <span>Track on {order.courier || 'Courier'}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopyTrackingLink(trackingLink)}
                        className="py-1.5 px-2.5 rounded-lg bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-navy-800 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
                        title="Copy Tracking Link"
                      >
                        {copiedTrackingLink ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-500" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Link2 className="h-3 w-3" />
                            <span>Copy Link</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  <Link
                    href={`/tracking?trackingCode=${encodeURIComponent(trackingCode)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-1.5 px-2.5 rounded-lg bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-[11px] font-semibold text-navy-800 dark:text-slate-200 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>Open Tracking Page</span>
                    <ExternalLink className="h-3 w-3 text-slate-500 dark:text-slate-400" />
                  </Link>
                </div>
              )}

              <button
                type="button"
                disabled={isSyncingCourier}
                onClick={handleSyncCourierStatus}
                className="w-full mt-1 py-1.5 px-2.5 rounded-lg bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-navy-800 dark:text-slate-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 text-orange-500 ${isSyncingCourier ? 'animate-spin' : ''}`} />
                <span>{isSyncingCourier ? 'Syncing with Courier...' : 'Sync Live Courier Status'}</span>
              </button>
            </div>
          </div>

          {/* Card 2: Store / Reseller Memo Attribution Card */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2 pb-3.5 border-b border-slate-200/80 dark:border-white/10">
              <div className="h-8 w-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                <Layers className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-navy-900 dark:text-white">
                  Store &amp; Memo Attribution
                </h3>
                <p className="text-xs text-slate-400">Merchant identity and packing slip</p>
              </div>
            </div>

            {/* Memo Code & Preview */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950/80 border border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-3">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                  Memo Code
                </span>
                <span className="font-mono font-black text-indigo-600 dark:text-indigo-400 text-sm">
                  {order.memoCode || 'MEMO-DEFAULT'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewMemo(order)}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-xs cursor-pointer"
              >
                View 4x6 Slip
              </button>
            </div>

            {/* Reseller Info */}
            <div className="space-y-2 text-xs">
              <div className="flex items-start gap-2">
                <span className="text-slate-400 w-24 shrink-0 font-medium">Store Name:</span>
                <span className="font-bold text-navy-900 dark:text-white">{order.merchantName}</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-slate-400 w-24 shrink-0 font-medium">Merchant ID:</span>
                <span className="font-mono font-bold text-orange-600 dark:text-orange-400">
                  {order.merchantCode}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-slate-400 w-24 shrink-0 font-medium">Reseller Hub:</span>
                <span className="text-slate-700 dark:text-slate-200 font-medium">
                  {order.resellerName}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-slate-400 w-24 shrink-0 font-medium">Phone:</span>
                <span className="font-mono text-slate-700 dark:text-slate-200">
                  {order.resellerPhone}
                </span>
              </div>
              {order.resellerEmail && (
                <div className="flex items-start gap-2">
                  <span className="text-slate-400 w-24 shrink-0 font-medium">Email:</span>
                  <span className="text-slate-700 dark:text-slate-200 break-all">
                    {order.resellerEmail}
                  </span>
                </div>
              )}
            </div>

            {/* WMS Guarantee */}
            <div className="pt-2 border-t border-slate-100 dark:border-white/10">
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Atomic FOR UPDATE WMS Stock Protected</span>
              </span>
            </div>
          </div>

          {/* Card 3: Staff Assignment & Handling Audit */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-navy-900 p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2 pb-3.5 border-b border-slate-200/80 dark:border-white/10">
              <div className="h-8 w-8 rounded-lg bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-600 dark:text-orange-400">
                <UserCog className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-navy-900 dark:text-white">
                  Staff Assignment &amp; Audit
                </h3>
                <p className="text-xs text-slate-400">Who manages &amp; handled this order</p>
              </div>
            </div>

            {/* Assigned Staff Control */}
            <div className="space-y-1.5 text-xs">
              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                Assigned Staff
              </span>
              {portalMode === 'admin' ? (
                <select
                  value={order.assignedStaffId || ''}
                  onChange={async (e) => {
                    const nextStaffId = e.target.value || null;
                    const target = nextStaffId
                      ? staffList.find((s) => s.id === nextStaffId)
                      : null;
                    const nowIso = new Date().toISOString();
                    setOrder((prev) =>
                      prev
                        ? {
                            ...prev,
                            assignedStaffId: target ? target.id : null,
                            assignedStaffCode: target ? target.staffCode : null,
                            assignedStaffName: target ? target.name : null,
                            assignedAt: target ? nowIso : null,
                          }
                        : prev
                    );
                    try {
                      await staffApi.assignOrderStaff(order.dbId || order.id, nextStaffId);
                    } catch {}
                    try {
                      const raw = localStorage.getItem(STORAGE_KEY_ORDERS);
                      if (raw) {
                        const list: WarehousePipelineOrder[] = JSON.parse(raw);
                        const nextList = list.map((o) =>
                          o.id === order.id
                            ? {
                                ...o,
                                assignedStaffId: target ? target.id : null,
                                assignedStaffCode: target ? target.staffCode : null,
                                assignedStaffName: target ? target.name : null,
                                assignedAt: target ? nowIso : null,
                              }
                            : o
                        );
                        localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(nextList));
                        window.dispatchEvent(new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'OrderDetailsView' } }));
                      }
                    } catch {}
                    showToast(
                      target
                        ? `Assigned ${order.id} to ${target.name} (${target.staffCode})`
                        : `Unassigned staff from ${order.id}`
                    );
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-bold text-navy-900 dark:text-white focus:outline-none focus:border-orange-500 cursor-pointer"
                >
                  <option value="">Unassigned</option>
                  {staffList
                    .filter((s) => s.isActive !== false)
                    .map((stf) => (
                      <option key={stf.id} value={stf.id}>
                        {stf.staffCode} — {stf.name} ({stf.designation || 'Operator'})
                      </option>
                    ))}
                </select>
              ) : (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-navy-950/80 border border-slate-200/80 dark:border-white/10">
                  <span className="font-bold text-navy-900 dark:text-white">
                    {order.assignedStaffName
                      ? `${order.assignedStaffName}${order.assignedStaffCode ? ` (${order.assignedStaffCode})` : ''}`
                      : 'Unassigned'}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const w = getActiveWorkerSession();
                      if (!w) return;
                      const nowIso = new Date().toISOString();
                      setOrder((prev) =>
                        prev
                          ? {
                              ...prev,
                              assignedStaffId: w.id,
                              assignedStaffCode: w.staffCode,
                              assignedStaffName: w.name,
                              assignedAt: nowIso,
                            }
                          : prev
                      );
                      try {
                        await staffApi.assignOrderStaff(order.dbId || order.id, w.id);
                      } catch {}
                      showToast(`Order ${order.id} claimed by ${w.name}`);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <UserCheck className="w-3 h-3" />
                    <span>Claim</span>
                  </button>
                </div>
              )}
            </div>

            {/* Stage Handlers Summary */}
            <div className="grid grid-cols-1 gap-2 text-[11px]">
              <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/60 dark:border-white/5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 font-semibold">1. Picked By</span>
                  <span className="font-bold text-amber-700 dark:text-amber-300">
                    {order.pickedByStaffName || '—'}
                  </span>
                </div>
                {order.pickedAt && (
                  <span className="text-[10px] text-slate-400 block text-right mt-0.5 tabular-nums">
                    {new Date(order.pickedAt).toLocaleString()}
                  </span>
                )}
              </div>
              <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/60 dark:border-white/5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 font-semibold">2. Packed By</span>
                  <span className="font-bold text-indigo-700 dark:text-indigo-300">
                    {order.packedByStaffName || '—'}
                  </span>
                </div>
                {order.packedAt && (
                  <span className="text-[10px] text-slate-400 block text-right mt-0.5 tabular-nums">
                    {new Date(order.packedAt).toLocaleString()}
                  </span>
                )}
              </div>
              <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200/60 dark:border-white/5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 font-semibold">3. Courier Handover By</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                    {order.dispatchedByStaffName || '—'}
                  </span>
                </div>
                {order.dispatchedAt && (
                  <span className="text-[10px] text-slate-400 block text-right mt-0.5 tabular-nums">
                    {new Date(order.dispatchedAt).toLocaleString()}
                  </span>
                )}
              </div>
            </div>

            {/* Staff Activity History */}
            {order.staffActivities && order.staffActivities.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-white/10 space-y-2">
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider flex items-center gap-1">
                  <Activity className="w-3 h-3 text-orange-500" />
                  <span>Staff Activity Log</span>
                </span>
                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                  {order.staffActivities.map((act) => (
                    <div
                      key={act.id}
                      className="p-2 rounded-lg bg-slate-50 dark:bg-navy-950/60 border border-slate-200/60 dark:border-white/5 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-navy-900 dark:text-white truncate">
                          {act.staffName}
                          {act.staffCode ? ` (${act.staffCode})` : ''}
                        </span>
                        <span className="text-[10px] font-mono text-orange-600 dark:text-orange-400 shrink-0">
                          {act.action}
                        </span>
                      </div>
                      {act.notes && (
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {act.notes}
                        </p>
                      )}
                      <span className="text-[9px] text-slate-400 block mt-0.5">
                        {new Date(act.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modals */}
      <ActionConfirmModal
        isOpen={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        pendingAction={pendingAction}
        staffOptions={staffList}
        onPreviewNote={(ord) => {
          setPendingAction(null);
          setPreviewNote(ord);
        }}
        onConfirm={handleConfirmAction}
      />

      {Boolean(previewMemo) && (
        <MemoPreviewModal
          isOpen={!!previewMemo}
          order={previewMemo}
          onClose={() => setPreviewMemo(null)}
          onCustomizeNoteDesign={(ord) => {
            setPreviewMemo(null);
            setPreviewNote(ord);
          }}
          onPrint={(format) => {
            const target = previewMemo;
            setMemoPrintFormat(format);
            saveMemoPrintFormat(format);
            setPreviewMemo(null);
            if (target?.stage === 'PACK') {
              if (!target.isCourierBooked) {
                showToast('Please book courier first before printing memo.', 'error');
                return;
              }
              setPendingAction({ type: 'PRINT_AND_PACK', orders: [target] });
              return;
            }
            handlePrint(format);
          }}
        />
      )}

      {Boolean(previewNote) && (
        <CustomerNotePrintModal
          isOpen={Boolean(previewNote)}
          order={previewNote}
          onClose={() => setPreviewNote(null)}
          onPrintNote={handlePrintCustomerNote}
        />
      )}

      {Boolean(activePrintMode) && (
        <IsolatedPrintPortal
          printMode={activePrintMode}
          orders={[order]}
          customerNoteOptions={customerNoteOptions}
          memoFormat={memoPrintFormat}
        />
      )}
    </div>
  );
}
