'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  MemoPrintFormat,
  getSavedMemoPrintFormat,
  runIsolatedInvoicePrint,
  saveMemoPrintFormat,
} from '@/lib/printUtils';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Layers,
  ListOrdered,
  MapPin,
  PackageCheck,
  Printer,
  Truck,
  UserCog,
} from 'lucide-react';
import { shippingApi } from '@/lib/api/shippingApi';
import { staffApi, getCachedStaffDirectory } from '@/lib/api/staffApi';
import type { StaffProfileDto } from '@fulfillio/contracts';
import {
  CourierPartner,
  OrderStaffActivityEntry,
  PendingConfirmationAction,
  PipelineMainTab,
  WarehousePipelineOrder,
  getOrderPickProgress,
} from './types';
import { INITIAL_PIPELINE_ORDERS, STORAGE_KEY_ORDERS } from './mockData';
import { STORAGE_KEY_BINS, cleanBinCode } from '@/features/admin/products/mockData';
import { PipelineStageCards } from './components/PipelineStageCards';
import { PipelineFiltersBar } from './components/PipelineFiltersBar';
import { OrdersPickTab } from './components/tabs/OrdersPickTab';
import { OrdersPackTab } from './components/tabs/OrdersPackTab';
import { OrdersDispatchTab } from './components/tabs/OrdersDispatchTab';
import { ActionConfirmModal } from './components/modals/ActionConfirmModal';
import type { IsolatedPrintMode } from './components/print/IsolatedPrintPortal';
import type { CustomerNotePrintOptions } from '@/features/shared/thermal-print/CustomerNoteCard';

const MemoPreviewModal = dynamic(
  () => import('./components/modals/MemoPreviewModal').then((m) => m.MemoPreviewModal),
  { ssr: false },
);

const CustomerNotePrintModal = dynamic(
  () =>
    import('./components/modals/CustomerNotePrintModal').then((m) => m.CustomerNotePrintModal),
  { ssr: false },
);

const IsolatedPrintPortal = dynamic(
  () =>
    import('./components/print/IsolatedPrintPortal').then((m) => m.IsolatedPrintPortal),
  { ssr: false },
);
import {
  reconcileAdminOrdersWithMerchant,
  syncAdminOrdersToMerchant,
  fetchOrdersFromDatabase,
  updateOrderStatusInDatabase,
  updateOrderNotesInDatabase,
  cancelOrderInDatabase,
  authorizedPortalFetch,
  getActiveWorkerSession,
  ActiveWorkerSession,
} from '@/lib/warehouseSync';

export type WorkerPipelineScope =
  | 'MY_BINS'
  | 'MY_ASSIGNED'
  | 'UNASSIGNED'
  | 'ALL_ACTIVE'
  | 'HANDLED_BY_ME';

export interface OrdersPipelineManagerProps {
  portalMode?: 'admin' | 'worker';
  initialTab?: PipelineMainTab;
  activeTab?: PipelineMainTab;
  lockedStage?: PipelineMainTab;
  initialSearch?: string;
  initialWorkerScope?: WorkerPipelineScope;
  currentWorker?: ActiveWorkerSession | null;
  onTabChange?: (tab: PipelineMainTab) => void;
  onOpenDeliveryTracker?: () => void;
}

export function OrdersPipelineManager({
  portalMode = 'admin',
  initialTab = 'pick',
  activeTab: controlledTab,
  lockedStage,
  initialSearch = '',
  initialWorkerScope = 'ALL_ACTIVE',
  currentWorker: propWorker = null,
  onTabChange,
}: OrdersPipelineManagerProps) {
  const [orders, setOrders] = useState<WarehousePipelineOrder[]>(INITIAL_PIPELINE_ORDERS);
  const [staffList, setStaffList] = useState<StaffProfileDto[]>(() => getCachedStaffDirectory());
  const [activeWorker, setActiveWorker] = useState<ActiveWorkerSession | null>(propWorker);
  const [workerScope, setWorkerScope] = useState<WorkerPipelineScope>(initialWorkerScope);

  const [internalTab, setInternalTab] = useState<PipelineMainTab>(
    lockedStage ?? controlledTab ?? initialTab
  );
  const activeTab = lockedStage ?? controlledTab ?? internalTab;

  const [pickSubFilter, setPickSubFilter] = useState<'READY' | 'WAITING'>('READY');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState(initialSearch);

  useEffect(() => {
    if (initialSearch !== undefined) {
      setSearchQuery(initialSearch);
    }
  }, [initialSearch]);

  useEffect(() => {
    if (propWorker) {
      setActiveWorker(propWorker);
    } else if (portalMode === 'worker') {
      setActiveWorker(getActiveWorkerSession());
    }
  }, [propWorker, portalMode]);

  const [merchantFilter, setMerchantFilter] = useState<string>('ALL');
  const [courierFilter, setCourierFilter] = useState<string>('ALL');
  const [binFilter, setBinFilter] = useState<string>('ALL');
  const [staffFilter, setStaffFilter] = useState<string>('ALL');
  const [warehouseBins, setWarehouseBins] = useState<string[] | null>(null);

  const loadWarehouseBins = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      const rawBins = localStorage.getItem(STORAGE_KEY_BINS);
      if (rawBins === null) {
        setWarehouseBins(null);
        return;
      }
      const parsed = JSON.parse(rawBins);
      if (Array.isArray(parsed)) {
        const codes = Array.from(
          new Set(
            parsed
              .map((b: any) => cleanBinCode(typeof b === 'string' ? b : b?.code))
              .filter(Boolean)
          )
        ).sort();
        setWarehouseBins(codes);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Pagination & Rows limit
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Modals & Printing State
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [previewMemoOrder, setPreviewMemoOrder] = useState<WarehousePipelineOrder | null>(null);
  const [previewNoteOrder, setPreviewNoteOrder] = useState<WarehousePipelineOrder | null>(null);
  const [isNoteDesignStudioOpen, setIsNoteDesignStudioOpen] = useState<boolean>(false);
  const [printMode, setPrintMode] = useState<IsolatedPrintMode>(null);
  const [printingOrders, setPrintingOrders] = useState<WarehousePipelineOrder[]>([]);
  const [memoPrintFormat, setMemoPrintFormat] = useState<MemoPrintFormat>(() =>
    getSavedMemoPrintFormat()
  );
  const [customerNotePrintOptions, setCustomerNotePrintOptions] =
    useState<CustomerNotePrintOptions | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingConfirmationAction | null>(null);

  // Resolve current actor for local optimistic activity stamps
  const getCurrentActor = useCallback(() => {
    if (portalMode === 'worker') {
      const w = activeWorker || getActiveWorkerSession();
      if (w) {
        return {
          id: w.id,
          code: w.staffCode,
          name: w.name,
          isStaff: true,
        };
      }
      return { id: null, code: null, name: 'Warehouse Staff', isStaff: true };
    }
    return { id: null, code: null, name: 'Super Admin', isStaff: false };
  }, [portalMode, activeWorker]);

  // Load Staff Directory
  useEffect(() => {
    let cancelled = false;
    staffApi
      .listStaff()
      .then((list) => {
        if (!cancelled && Array.isArray(list)) setStaffList(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Hydrate orders from localStorage on mount & keep synced with PostgreSQL DB
  useEffect(() => {
    let isCancelled = false;
    let isFetching = false;

    const loadOrders = async (isBackgroundRefresh = false) => {
      if (isFetching) return;
      isFetching = true;
      try {
        if (portalMode === 'worker') {
          try {
            const dbOrders = await fetchOrdersFromDatabase({ limit: 500, throwOnError: true });
            if (isCancelled) return;
            setOrders(dbOrders);
          } catch (dbErr: any) {
            console.warn('[OrdersPipelineManager] Worker DB fetch failed:', dbErr);
            if (!isCancelled && !isBackgroundRefresh) {
              setOrders([]);
              showToast(dbErr?.message || 'Unable to load warehouse orders from server.');
            }
          }
          return;
        }

        let baseOrders = INITIAL_PIPELINE_ORDERS;
        try {
          const stored = localStorage.getItem(STORAGE_KEY_ORDERS);
          if (stored) {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed) && parsed.length > 0) {
              baseOrders = parsed;
            }
          }
        } catch {
          // ignore localStorage read errors
        }
        let reconciled = reconcileAdminOrdersWithMerchant(baseOrders);

        // Fetch latest orders from PostgreSQL database (authoritative when request succeeds)
        try {
          const dbOrders = await fetchOrdersFromDatabase({ limit: 500, throwOnError: true });
          if (isCancelled) return;
          if (Array.isArray(dbOrders)) {
            reconciled = dbOrders;
            localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(reconciled));
          } else if (isBackgroundRefresh) {
            return;
          }
        } catch (dbErr) {
          console.warn('[OrdersPipelineManager] DB fetch fallback:', dbErr);
          if (isBackgroundRefresh) return;
        }

        if (!isCancelled) {
          setOrders(reconciled);
        }
      } catch (e) {
        console.error('Failed to load orders from localStorage:', e);
      } finally {
        isFetching = false;
      }
    };

    loadOrders(false);
    loadWarehouseBins();

    const handleSync = (e: Event) => {
      const customEvent = e as CustomEvent<{ source?: string }>;
      if (customEvent.detail?.source === 'OrdersPipelineManager') return;
      if (portalMode === 'worker') {
        setActiveWorker(getActiveWorkerSession());
      }
      void loadOrders(true);
      loadWarehouseBins();
    };

    const handleFocusOrVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void loadOrders(true);
    };

    const pollInterval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void loadOrders(true);
    }, 15_000);

    window.addEventListener('fulfillio-warehouse-sync', handleSync);
    window.addEventListener('storage', handleSync);
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);
    return () => {
      isCancelled = true;
      window.clearInterval(pollInterval);
      window.removeEventListener('fulfillio-warehouse-sync', handleSync);
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [portalMode, loadWarehouseBins]);

  // Helper to update orders state and persist to localStorage
  const updateOrdersAndPersist = (
    updater: (prev: WarehousePipelineOrder[]) => WarehousePipelineOrder[]
  ) => {
    setOrders((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(next));
        syncAdminOrdersToMerchant(next);
        window.dispatchEvent(
          new CustomEvent('fulfillio-warehouse-sync', {
            detail: { source: 'OrdersPipelineManager' },
          })
        );
      } catch (e) {
        console.error('Failed to save orders to localStorage:', e);
      }
      return next;
    });
  };

  // Reset page when any filter or page size changes
  useEffect(() => {
    setCurrentPage(1);
    setSelectedIds([]);
  }, [searchQuery, merchantFilter, courierFilter, binFilter, staffFilter, workerScope, activeTab, pickSubFilter, pageSize]);

  // Sync tab props
  useEffect(() => {
    if (controlledTab) {
      setInternalTab(controlledTab);
      setSelectedIds([]);
    }
  }, [controlledTab]);

  useEffect(() => {
    if (!controlledTab) {
      setInternalTab(initialTab);
      setSelectedIds([]);
    }
  }, [initialTab, controlledTab]);

  const handleSelectTab = (tab: PipelineMainTab) => {
    setInternalTab(tab);
    setSelectedIds([]);
    onTabChange?.(tab);
  };

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ message: msg, type });
    setTimeout(
      () => setToast((prev) => (prev?.message === msg ? null : prev)),
      type === 'error' ? 6000 : 3800
    );
  };

  const cancelPrintRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cancelPrintRef.current?.();
    };
  }, []);

  // Printing trigger
  const triggerIsolatedPrint = (
    mode: Exclude<IsolatedPrintMode, null>,
    targetOrders: WarehousePipelineOrder[],
    noteOptions?: CustomerNotePrintOptions | null,
    formatOverride?: MemoPrintFormat
  ) => {
    if (targetOrders.length === 0) return;
    cancelPrintRef.current?.();
    const effectiveFormat = formatOverride ?? memoPrintFormat;
    if (formatOverride) {
      setMemoPrintFormat(formatOverride);
      saveMemoPrintFormat(formatOverride);
    }
    setCustomerNotePrintOptions(mode === 'CUSTOMER_NOTE' ? noteOptions ?? null : null);
    setPrintMode(mode);
    setPrintingOrders(targetOrders);
    cancelPrintRef.current = runIsolatedInvoicePrint(
      () => {
        cancelPrintRef.current = null;
        setPrintMode(null);
      },
      { memoFormat: mode === 'MEMOS' ? effectiveFormat : undefined }
    );
  };

  const handlePrintCustomerNote = (
    targetOrder: WarehousePipelineOrder,
    options: CustomerNotePrintOptions
  ) => {
    const trimmed = options.noteText.trim();
    if (!trimmed) return;
    if (trimmed !== (targetOrder.personalNote || '').trim()) {
      updateOrdersAndPersist((prev) =>
        prev.map((o) => (o.id === targetOrder.id ? { ...o, personalNote: trimmed } : o))
      );
      void updateOrderNotesInDatabase(targetOrder.dbId || targetOrder.id, {
        personalNote: trimmed,
      });
    }
    setPreviewNoteOrder(null);
    setIsNoteDesignStudioOpen(false);
    triggerIsolatedPrint('CUSTOMER_NOTE', [{ ...targetOrder, personalNote: trimmed }], options);
    showToast(`Printing separate personal note card (inside parcel) for ${targetOrder.id}.`);
  };

  const handlePrintOrderSkuLabel = (order: WarehousePipelineOrder) => {
    triggerIsolatedPrint('ORDER_SKU_LABEL', [order]);
    showToast(`Printing Order ID & SKU pick label for ${order.id}.`);
  };

  const handleRequestMarkPicked = (targetOrders: WarehousePipelineOrder[]) => {
    if (targetOrders.length === 0) return;
    const unpickedMultiOrders = targetOrders.filter(
      (o) => !getOrderPickProgress(o).canMoveToPack
    );
    if (unpickedMultiOrders.length > 0) {
      const sampleIds = unpickedMultiOrders
        .slice(0, 3)
        .map((o) => o.id)
        .join(', ');
      const extra =
        unpickedMultiOrders.length > 3 ? ` (+${unpickedMultiOrders.length - 3} more)` : '';
      showToast(
        `Multi-item order(s) must have all items picked in Order Details before moving to Pack: ${sampleIds}${extra}.`,
        'error'
      );
      return;
    }
    setPendingAction({ type: 'MARK_PICKED', orders: targetOrders });
  };

  const handleBulkPrintCustomerNotes = () => {
    if (selectedOrders.length === 0) return;
    const ordersWithPersonalNotes = selectedOrders.filter(
      (o) => o.personalNote && o.personalNote.trim().length > 0
    );
    if (ordersWithPersonalNotes.length === 0) {
      showToast(
        'None of the selected orders have a Personal Note attached.',
        'error'
      );
      return;
    }
    triggerIsolatedPrint('CUSTOMER_NOTE', ordersWithPersonalNotes, null);
    showToast(
      `Printing ${ordersWithPersonalNotes.length} separate personal note card(s) with your active design.`
    );
  };

  // Helper: check if an order belongs to / was handled by the active worker
  const isOrderAssignedToWorker = useCallback(
    (o: WarehousePipelineOrder) => {
      if (!activeWorker) return false;
      return (
        (Boolean(o.assignedStaffId) && o.assignedStaffId === activeWorker.id) ||
        (Boolean(o.assignedStaffCode) && o.assignedStaffCode === activeWorker.staffCode) ||
        (typeof o.assignedStaffName === 'string' &&
          o.assignedStaffName.toLowerCase() === activeWorker.name.toLowerCase())
      );
    },
    [activeWorker]
  );

  const isOrderHandledByWorker = useCallback(
    (o: WarehousePipelineOrder) => {
      if (!activeWorker) return false;
      return (
        o.lastHandledByStaffId === activeWorker.id ||
        o.pickedByStaffId === activeWorker.id ||
        o.packedByStaffId === activeWorker.id ||
        o.dispatchedByStaffId === activeWorker.id ||
        o.lastHandledByStaffName === activeWorker.name ||
        o.pickedByStaffName === activeWorker.name ||
        o.packedByStaffName === activeWorker.name ||
        o.dispatchedByStaffName === activeWorker.name ||
        Boolean(
          o.staffActivities?.some(
            (a) =>
              a.staffId === activeWorker.id ||
              a.staffCode === activeWorker.staffCode ||
              a.staffName === activeWorker.name
          )
        )
      );
    },
    [activeWorker]
  );

  // Strictly active warehouse pipeline orders (exclude completed/handed-over & cancelled/returned)
  const activePipelineOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.stage === 'PICK' ||
          o.stage === 'WAITING' ||
          o.stage === 'PACK' ||
          o.stage === 'DISPATCH'
      ),
    [orders]
  );

  // Resolve current worker's assigned bins (fresh from staffList or session)
  const myAssignedBins = useMemo<string[]>(() => {
    if (portalMode !== 'worker') return [];
    const matchedStaff = activeWorker
      ? staffList.find(
          (s) =>
            (activeWorker.id && s.id === activeWorker.id) ||
            (activeWorker.staffCode && s.staffCode === activeWorker.staffCode)
        )
      : null;
    const rawBins =
      matchedStaff?.assignedBins && matchedStaff.assignedBins.length > 0
        ? matchedStaff.assignedBins
        : activeWorker?.assignedBins || [];
    return Array.from(
      new Set(rawBins.map((b) => String(b || '').trim().toUpperCase()).filter(Boolean))
    ).sort();
  }, [portalMode, activeWorker, staffList]);

  const orderMatchesBinSet = useCallback(
    (order: WarehousePipelineOrder, targets: string[]) => {
      if (targets.length === 0) return false;
      const targetSet = new Set(targets.map((t) => cleanBinCode(t)).filter(Boolean));
      const primaryBin = cleanBinCode(order.bin);
      if (primaryBin && targetSet.has(primaryBin)) return true;
      if (order.items && order.items.length > 0) {
        return order.items.some((it) => {
          const itemBin = cleanBinCode(it.bin);
          return Boolean(itemBin && targetSet.has(itemBin));
        });
      }
      return false;
    },
    []
  );

  // Worker scope counters
  const workerScopeCounts = useMemo(
    () => ({
      myBins: activePipelineOrders.filter((o) => orderMatchesBinSet(o, myAssignedBins)).length,
      myAssigned: activePipelineOrders.filter(isOrderAssignedToWorker).length,
      unassigned: activePipelineOrders.filter((o) => !o.assignedStaffId && !o.assignedStaffName)
        .length,
      allActive: activePipelineOrders.length,
      handledByMe: orders.filter(isOrderHandledByWorker).length,
    }),
    [
      activePipelineOrders,
      orders,
      myAssignedBins,
      orderMatchesBinSet,
      isOrderAssignedToWorker,
      isOrderHandledByWorker,
    ]
  );

  // Scoped base pool for Worker Portal
  const scopedPipelineOrders = useMemo(() => {
    if (portalMode !== 'worker') return activePipelineOrders;
    if (workerScope === 'MY_BINS') {
      return activePipelineOrders.filter((o) => orderMatchesBinSet(o, myAssignedBins));
    }
    if (workerScope === 'MY_ASSIGNED') {
      return activePipelineOrders.filter(isOrderAssignedToWorker);
    }
    if (workerScope === 'UNASSIGNED') {
      return activePipelineOrders.filter((o) => !o.assignedStaffId && !o.assignedStaffName);
    }
    if (workerScope === 'HANDLED_BY_ME') {
      return activePipelineOrders.filter(isOrderHandledByWorker);
    }
    return activePipelineOrders;
  }, [
    portalMode,
    workerScope,
    activePipelineOrders,
    myAssignedBins,
    orderMatchesBinSet,
    isOrderAssignedToWorker,
    isOrderHandledByWorker,
  ]);

  // Bin filter options: strictly sourced from actual Warehouse Bins registry when available
  const binOptions = useMemo<string[]>(() => {
    if (warehouseBins !== null) {
      return warehouseBins;
    }
    // Fallback only if Warehouse Bins registry has not been initialized on this device
    const ignored = new Set(['UNASSIGNED', 'PENDING APPROVAL', 'ASSIGNED ON INTAKE', 'N/A']);
    const set = new Set<string>(myAssignedBins.map((b) => cleanBinCode(b)).filter(Boolean));
    for (const o of activePipelineOrders) {
      const b = cleanBinCode(o.bin);
      if (b && !ignored.has(b)) set.add(b);
      if (o.items) {
        for (const it of o.items) {
          const ib = cleanBinCode(it.bin);
          if (ib && !ignored.has(ib)) set.add(ib);
        }
      }
    }
    return Array.from(set).sort();
  }, [warehouseBins, activePipelineOrders, myAssignedBins]);

  useEffect(() => {
    if (binFilter !== 'ALL' && binFilter !== 'MY_BINS' && !binOptions.includes(binFilter)) {
      setBinFilter('ALL');
    }
  }, [binFilter, binOptions]);

  // Dynamic merchant options
  const merchants = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of activePipelineOrders) {
      if (o.merchantCode) {
        map.set(o.merchantCode, o.merchantName || o.merchantCode);
      }
    }
    return Array.from(map.entries())
      .map(([code, name]) => ({ code, name }))
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [activePipelineOrders]);

  // Filtered pipeline orders for the active stage
  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedPipelineOrders.filter((o) => {
      const matchesMerchant = merchantFilter === 'ALL' || o.merchantCode === merchantFilter;
      const matchesCourier = courierFilter === 'ALL' || o.courier === courierFilter;
      const matchesBin =
        binFilter === 'ALL' ||
        (binFilter === 'MY_BINS'
          ? orderMatchesBinSet(o, myAssignedBins)
          : orderMatchesBinSet(o, [binFilter]));
      const matchesStaff =
        portalMode !== 'admin' ||
        staffFilter === 'ALL' ||
        (staffFilter === 'UNASSIGNED'
          ? !o.assignedStaffId && !o.assignedStaffName
          : o.assignedStaffId === staffFilter || o.assignedStaffCode === staffFilter);

      const matchesSearch =
        !q ||
        o.id.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.includes(searchQuery.trim()) ||
        o.sku.toLowerCase().includes(q) ||
        (o.productTitle && o.productTitle.toLowerCase().includes(q)) ||
        (o.assignedStaffName && o.assignedStaffName.toLowerCase().includes(q)) ||
        (o.assignedStaffCode && o.assignedStaffCode.toLowerCase().includes(q)) ||
        (o.lastHandledByStaffName && o.lastHandledByStaffName.toLowerCase().includes(q)) ||
        (o.items &&
          o.items.some(
            (it) =>
              it.sku.toLowerCase().includes(q) || it.title.toLowerCase().includes(q)
          )) ||
        o.bin.toLowerCase().includes(q) ||
        o.memoCode.toLowerCase().includes(q);

      if (!matchesMerchant || !matchesCourier || !matchesBin || !matchesStaff || !matchesSearch) {
        return false;
      }

      if (activeTab === 'pick') {
        return pickSubFilter === 'READY' ? o.stage === 'PICK' : o.stage === 'WAITING';
      }
      if (activeTab === 'pack') return o.stage === 'PACK';
      return o.stage === 'DISPATCH';
    });
  }, [
    scopedPipelineOrders,
    activeTab,
    pickSubFilter,
    merchantFilter,
    courierFilter,
    binFilter,
    myAssignedBins,
    orderMatchesBinSet,
    staffFilter,
    portalMode,
    searchQuery,
  ]);

  // Stage counts (reflecting worker scope when in Worker Portal)
  const counts = useMemo(
    () => ({
      pickReady: scopedPipelineOrders.filter((o) => o.stage === 'PICK').length,
      pickWaiting: scopedPipelineOrders.filter((o) => o.stage === 'WAITING').length,
      pack: scopedPipelineOrders.filter((o) => o.stage === 'PACK').length,
      packBooked: scopedPipelineOrders.filter(
        (o) => o.stage === 'PACK' && o.isCourierBooked
      ).length,
      dispatch: scopedPipelineOrders.filter((o) => o.stage === 'DISPATCH').length,
      dispatchBooked: scopedPipelineOrders.filter(
        (o) => o.stage === 'DISPATCH' && o.isCourierBooked
      ).length,
    }),
    [scopedPipelineOrders]
  );

  // Pagination calculations
  const totalItems = filteredOrders.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedOrders = filteredOrders.slice(startIndex, startIndex + pageSize);

  const allVisibleSelected =
    paginatedOrders.length > 0 && paginatedOrders.every((o) => selectedIds.includes(o.id));

  const toggleSelectAll = () => {
    setSelectedIds(allVisibleSelected ? [] : paginatedOrders.map((o) => o.id));
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Helper to stamp actor & append activity locally
  const stampOrderWithActor = (
    order: WarehousePipelineOrder,
    action: string,
    toStage: string,
    notes?: string
  ): Partial<WarehousePipelineOrder> => {
    const actor = getCurrentActor();
    const nowIso = new Date().toISOString();
    const activityEntry: OrderStaffActivityEntry = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orderId: order.id,
      staffId: actor.id,
      staffCode: actor.code,
      staffName: actor.name,
      action,
      fromStage: order.stage,
      toStage,
      notes: notes || null,
      createdAt: nowIso,
    };

    const autoAssign =
      actor.isStaff && !order.assignedStaffId && !order.assignedStaffName
        ? {
            assignedStaffId: actor.id,
            assignedStaffCode: actor.code,
            assignedStaffName: actor.name,
            assignedAt: nowIso,
            assignedByName: actor.name,
          }
        : {};

    const stageStamp: Partial<WarehousePipelineOrder> = {};
    if (action === 'PICKED') {
      stageStamp.pickedByStaffId = actor.id;
      stageStamp.pickedByStaffName = actor.name;
      stageStamp.pickedAt = nowIso;
    } else if (action === 'PACKED_AND_PRINTED') {
      stageStamp.packedByStaffId = actor.id;
      stageStamp.packedByStaffName = actor.name;
      stageStamp.packedAt = nowIso;
    } else if (action === 'COURIER_BOOKED' || action === 'HANDED_OVER') {
      stageStamp.dispatchedByStaffId = actor.id;
      stageStamp.dispatchedByStaffName = actor.name;
      stageStamp.dispatchedAt = nowIso;
    }

    return {
      ...autoAssign,
      ...stageStamp,
      lastHandledByStaffId: actor.id,
      lastHandledByStaffCode: actor.code,
      lastHandledByStaffName: actor.name,
      lastHandledAt: nowIso,
      staffActivities: [activityEntry, ...(order.staffActivities || [])].slice(0, 25),
    };
  };

  // Assign / unassign staff to one or multiple orders
  const applyStaffAssignment = async (
    orderIds: string[],
    staffId: string | null,
    note?: string
  ) => {
    const actor = getCurrentActor();
    const targetStaff = staffId
      ? staffList.find((s) => s.id === staffId || s.staffCode === staffId) ||
        (activeWorker && (activeWorker.id === staffId || activeWorker.staffCode === staffId)
          ? {
              id: activeWorker.id,
              staffCode: activeWorker.staffCode,
              name: activeWorker.name,
            }
          : null)
      : null;

    const nowIso = new Date().toISOString();

    updateOrdersAndPersist((prev) =>
      prev.map((o) => {
        if (!orderIds.includes(o.id)) return o;
        const isSelfClaim = Boolean(targetStaff && actor.id && targetStaff.id === actor.id);
        const activity: OrderStaffActivityEntry = {
          id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          orderId: o.id,
          staffId: targetStaff ? targetStaff.id : actor.id,
          staffCode: targetStaff ? targetStaff.staffCode : actor.code,
          staffName: targetStaff ? targetStaff.name : actor.name,
          action: !targetStaff ? 'UNASSIGNED' : isSelfClaim ? 'SELF_CLAIMED' : 'ASSIGNED',
          fromStage: o.stage,
          toStage: o.stage,
          notes:
            note ||
            (!targetStaff
              ? `Unassigned by ${actor.name}`
              : isSelfClaim
              ? `Self-claimed by ${targetStaff.name}`
              : `Assigned to ${targetStaff.name} by ${actor.name}`),
          createdAt: nowIso,
        };
        return {
          ...o,
          assignedStaffId: targetStaff ? targetStaff.id : null,
          assignedStaffCode: targetStaff ? targetStaff.staffCode : null,
          assignedStaffName: targetStaff ? targetStaff.name : null,
          assignedAt: targetStaff ? nowIso : null,
          assignedByName: targetStaff ? actor.name : null,
          staffActivities: [activity, ...(o.staffActivities || [])].slice(0, 25),
        };
      })
    );

    if (orderIds.length === 1) {
      staffApi.assignOrderStaff(orderIds[0], staffId, note).catch(() => {});
    } else if (orderIds.length > 1) {
      staffApi.bulkAssignOrderStaff(orderIds, staffId, note).catch(() => {});
    }

    setSelectedIds([]);
    if (!targetStaff) {
      showToast(`Removed staff assignment from ${orderIds.length} order(s).`);
    } else if (actor.isStaff && targetStaff.id === actor.id) {
      showToast(`Claimed ${orderIds.length} order(s) to your queue (${targetStaff.staffCode}).`);
    } else {
      showToast(
        `Assigned ${orderIds.length} order(s) to ${targetStaff.name} (${targetStaff.staffCode}).`
      );
    }
  };

  const handleInlineStaffAssign = (orderId: string, staffId: string | null) => {
    applyStaffAssignment([orderId], staffId);
  };

  const handleClaimOrder = (order: WarehousePipelineOrder) => {
    const w = activeWorker || getActiveWorkerSession();
    if (!w) {
      showToast('Sign in as a warehouse staff member to claim orders.', 'error');
      return;
    }
    applyStaffAssignment([order.id], w.id, `Claimed in Worker Portal by ${w.name}`);
  };

  const handleInlineCourierChange = (orderId: string, newCourier: CourierPartner) => {
    updateOrdersAndPersist((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              courier: newCourier,
              ...stampOrderWithActor(
                o,
                'COURIER_CHANGED',
                o.stage,
                newCourier ? `Courier changed to ${newCourier}` : 'Courier cleared'
              ),
            }
          : o
      )
    );
    const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/+$/, '');
    authorizedPortalFetch(`${API_BASE}/orders/${encodeURIComponent(orderId)}/courier`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ courierProvider: newCourier || null }),
    }).catch(() => {});
    showToast(
      newCourier
        ? `Courier for ${orderId} updated to ${newCourier}.`
        : `Courier for ${orderId} cleared (Unassigned).`
    );
  };

  // Execute Confirmed Stage Actions
  const handleConfirmAction = async (
    action: PendingConfirmationAction,
    holdReasonInput?: string,
    courierOverride?: 'KEEP_ORDER_COURIER' | CourierPartner,
    selectedStaffId?: string | null,
    memoFormat?: MemoPrintFormat
  ) => {
    const ids = action.orders.map((o) => o.id);

    switch (action.type) {
      case 'ASSIGN_STAFF':
        await applyStaffAssignment(ids, selectedStaffId ?? null, holdReasonInput?.trim() || undefined);
        break;

      case 'MARK_PICKED': {
        const unpickedMulti = action.orders.filter(
          (o) => !getOrderPickProgress(o).canMoveToPack
        );
        if (unpickedMulti.length > 0) {
          showToast(
            `Cannot move multi-item order(s) to Pack until all items are picked in Order Details (${unpickedMulti
              .slice(0, 3)
              .map((o) => o.id)
              .join(', ')}).`,
            'error'
          );
          return;
        }
        const pickResults = await Promise.all(
          action.orders.map(async (ord) => ({
            id: ord.id,
            ok: await updateOrderStatusInDatabase(ord.dbId || ord.id, 'PACKED', {
              isMemoPrinted: false,
            }).catch(() => false),
          }))
        );
        const succeededIds = pickResults.filter((r) => r.ok).map((r) => r.id);
        const failedCount = ids.length - succeededIds.length;
        if (succeededIds.length === 0) {
          showToast(
            'Could not move order(s) to Pack on server. Verify all items are picked and try again.',
            'error'
          );
          return;
        }
        const nowIso = new Date().toISOString();
        const actor = getCurrentActor();
        updateOrdersAndPersist((prev) =>
          prev.map((o) =>
            succeededIds.includes(o.id)
              ? {
                  ...o,
                  stage: 'PACK',
                  dbStatus: 'PACKED',
                  isMemoPrinted: false,
                  holdReason: undefined,
                  items: o.items?.map((it) =>
                    it.isPicked
                      ? it
                      : {
                          ...it,
                          isPicked: true,
                          pickedAt: nowIso,
                          pickedByStaffId: actor.id,
                          pickedByStaffName: actor.name,
                        }
                  ),
                  ...stampOrderWithActor(o, 'PICKED', 'PACK', 'Items verified & picked from bin'),
                }
              : o
          )
        );
        setSelectedIds([]);
        if (failedCount > 0) {
          showToast(
            `Moved ${succeededIds.length} order(s) to 2. Packing, but ${failedCount} failed on server.`,
            'error'
          );
        } else {
          showToast(`${succeededIds.length} order(s) verified from Bin & moved to 2. Packing!`);
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('fulfillio-warehouse-sync', {
              detail: { source: 'OrdersPipelineManager', synced: true },
            })
          );
        }
        break;
      }

      case 'MARK_WAITING': {
        const reason = holdReasonInput?.trim() || 'Awaiting merchant stock delivery';
        updateOrdersAndPersist((prev) =>
          prev.map((o) =>
            ids.includes(o.id)
              ? {
                  ...o,
                  stage: 'WAITING',
                  dbStatus: 'ON_HOLD_STOCK',
                  holdReason: reason,
                  ...stampOrderWithActor(o, 'PUT_ON_HOLD', 'WAITING', reason),
                }
              : o
          )
        );
        setSelectedIds([]);
        await Promise.all(
          action.orders.map((ord) =>
            updateOrderStatusInDatabase(ord.dbId || ord.id, 'ON_HOLD_STOCK').catch(() => false)
          )
        );
        showToast(`${ids.length} order(s) moved to Waiting / Hold (${reason}).`);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('fulfillio-warehouse-sync', {
              detail: { source: 'OrdersPipelineManager', synced: true },
            })
          );
        }
        break;
      }

      case 'RESUME_PICK': {
        updateOrdersAndPersist((prev) =>
          prev.map((o) =>
            ids.includes(o.id)
              ? {
                  ...o,
                  stage: 'PICK',
                  dbStatus: 'ALLOCATED',
                  holdReason: undefined,
                  ...stampOrderWithActor(o, 'RESUMED_PICK', 'PICK', 'Restored to Ready to Pick'),
                }
              : o
          )
        );
        setSelectedIds([]);
        setPickSubFilter('READY');
        await Promise.all(
          action.orders.map((ord) =>
            updateOrderStatusInDatabase(ord.dbId || ord.id, 'ALLOCATED').catch(() => false)
          )
        );
        showToast(`${ids.length} order(s) restored to Ready to Pick!`);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('fulfillio-warehouse-sync', {
              detail: { source: 'OrdersPipelineManager', synced: true },
            })
          );
        }
        break;
      }

      case 'PRINT_AND_PACK': {
        const unbookedOrders = action.orders.filter((o) => !o.isCourierBooked);
        if (unbookedOrders.length > 0) {
          showToast(
            'Please book courier first before printing 4x6" memo.',
            'error'
          );
          return;
        }
        const packResults = await Promise.all(
          action.orders.map(async (ord) => ({
            id: ord.id,
            ok: await updateOrderStatusInDatabase(ord.dbId || ord.id, 'PACKED', {
              isMemoPrinted: true,
            }).catch(() => false),
          }))
        );
        const succeededIds = packResults.filter((r) => r.ok).map((r) => r.id);
        const failedCount = ids.length - succeededIds.length;
        if (succeededIds.length === 0) {
          showToast('Failed to update order status to PACKED in database. Please retry.', 'error');
          return;
        }
        const effectiveFormat = memoFormat ?? memoPrintFormat;
        const formatLabel =
          effectiveFormat === 'POS_80MM' ? '80mm POS Receipt' : '4x6" Thermal Memo';
        const succeededOrders = action.orders.filter((o) => succeededIds.includes(o.id));
        updateOrdersAndPersist((prev) =>
          prev.map((o) =>
            succeededIds.includes(o.id)
              ? {
                  ...o,
                  stage: 'DISPATCH',
                  dbStatus: 'PACKED',
                  isMemoPrinted: true,
                  ...stampOrderWithActor(
                    o,
                    'PACKED_AND_PRINTED',
                    'DISPATCH',
                    `${formatLabel} printed & parcel sealed`
                  ),
                }
              : o
          )
        );
        setSelectedIds([]);
        if (failedCount > 0) {
          showToast(
            `Packed ${succeededIds.length} order(s), but ${failedCount} failed to update in database.`,
            'error'
          );
        } else {
          showToast(
            `Printed ${succeededOrders.length} ${formatLabel}(s) & moved to 3. Courier Dispatch!`
          );
        }
        triggerIsolatedPrint('MEMOS', succeededOrders, null, effectiveFormat);
        break;
      }

      case 'BOOK_COURIER': {
        const missingCourier = action.orders.some(
          (o) => (courierOverride === 'KEEP_ORDER_COURIER' || !courierOverride) && !o.courier
        );
        if (missingCourier) {
          showToast('Please select a Courier Partner before booking dispatch.', 'error');
          setPendingAction(null);
          return;
        }

        const toProviderCode = (partner: CourierPartner): 'STEADFAST' | 'PATHAO' | 'REDX' => {
          const upper = String(partner || '').toUpperCase();
          if (upper.includes('PATHAO')) return 'PATHAO';
          if (upper.includes('REDX')) return 'REDX';
          return 'STEADFAST';
        };

        // Group selected orders by target courier provider
        const grouped = new Map<
          'STEADFAST' | 'PATHAO' | 'REDX',
          { partner: CourierPartner; orders: WarehousePipelineOrder[] }
        >();
        for (const ord of action.orders) {
          const finalCourier: CourierPartner =
            courierOverride === 'KEEP_ORDER_COURIER' || !courierOverride
              ? ord.courier
              : courierOverride;
          const providerCode = toProviderCode(finalCourier);
          const bucket = grouped.get(providerCode) || { partner: finalCourier, orders: [] };
          bucket.orders.push(ord);
          grouped.set(providerCode, bucket);
        }

        const bookedMap = new Map<
          string,
          { courier: CourierPartner; trackingCode: string; consignmentId: string }
        >();
        const errors: string[] = [];

        for (const [providerCode, bucket] of grouped.entries()) {
          if (bucket.orders.length === 1) {
            const ord = bucket.orders[0];
            try {
              const res = await shippingApi.bookConsignment({
                orderId: ord.dbId || ord.id,
                provider: providerCode,
              });
              bookedMap.set(ord.id, {
                courier: bucket.partner,
                trackingCode: res.trackingCode,
                consignmentId: res.consignmentId,
              });
            } catch (err: any) {
              errors.push(`${ord.id}: ${err?.message || 'Courier booking failed'}`);
            }
          } else {
            try {
              const res = await shippingApi.bookBulkConsignments({
                orderIds: bucket.orders.map((o) => o.dbId || o.id),
                provider: providerCode,
              });
              for (const item of res.results || []) {
                const matched = bucket.orders.find(
                  (o) =>
                    o.dbId === item.orderId ||
                    o.id === item.orderId ||
                    o.id === item.invoice
                );
                if (item.success && item.trackingCode && item.consignmentId && matched) {
                  bookedMap.set(matched.id, {
                    courier: bucket.partner,
                    trackingCode: item.trackingCode,
                    consignmentId: item.consignmentId,
                  });
                } else if (!item.success) {
                  errors.push(
                    `${matched?.id || item.invoice || item.orderId}: ${item.error || 'Booking failed'}`
                  );
                }
              }
            } catch (err: any) {
              errors.push(`${providerCode} bulk booking failed: ${err?.message || 'API error'}`);
            }
          }
        }

        if (bookedMap.size > 0) {
          updateOrdersAndPersist((prev) =>
            prev.map((o) => {
              const booked = bookedMap.get(o.id);
              if (!booked) return o;
              const nextStage = o.isMemoPrinted ? 'DISPATCH' : o.stage;
              return {
                ...o,
                courier: booked.courier,
                stage: nextStage,
                isCourierBooked: true,
                trackingCode: booked.trackingCode,
                consignmentId: booked.consignmentId,
                ...stampOrderWithActor(
                  o,
                  'COURIER_BOOKED',
                  nextStage,
                  `Booked with ${booked.courier} (Tracking: ${booked.trackingCode})`
                ),
              };
            })
          );
          setSelectedIds([]);
        }

        const bookedInPack = action.orders.some(
          (o) => bookedMap.has(o.id) && o.stage === 'PACK' && !o.isMemoPrinted
        );

        if (bookedMap.size > 0 && errors.length === 0) {
          showToast(
            bookedInPack
              ? `Booked ${bookedMap.size} parcel(s) via Courier API! Ready to print 4x6" Memo & Move to Dispatch.`
              : `Booked ${bookedMap.size} parcel(s) via Courier API with live Tracking ID!`,
            'success'
          );
        } else if (bookedMap.size > 0 && errors.length > 0) {
          showToast(
            `Booked ${bookedMap.size} parcel(s), ${errors.length} failed: ${errors[0]}`,
            'error'
          );
        } else {
          showToast(
            `Courier booking failed — ${errors[0] || 'Check courier API settings in Admin > Couriers.'}`,
            'error'
          );
        }
        break;
      }

      case 'CONFIRM_HANDOVER': {
        const unbooked = action.orders.filter((o) => !o.isCourierBooked || !o.trackingCode);
        if (unbooked.length > 0) {
          showToast(
            `Book courier first before handover (${unbooked.length} order(s) have no Tracking ID yet).`,
            'error'
          );
          setPendingAction(null);
          return;
        }
        const results = await Promise.all(
          ids.map(async (id) => ({
            id,
            ok: await updateOrderStatusInDatabase(id, 'DISPATCHED').catch(() => false),
          }))
        );
        const succeededIds = results.filter((r) => r.ok).map((r) => r.id);
        const failedCount = ids.length - succeededIds.length;
        if (succeededIds.length === 0) {
          showToast('Failed to update orders to DISPATCHED in database. Please retry.', 'error');
          return;
        }
        updateOrdersAndPersist((prev) =>
          prev.map((o) => {
            if (!succeededIds.includes(o.id)) return o;
            return {
              ...o,
              stage: 'HANDED_OVER',
              dbStatus: 'DISPATCHED',
              isCourierBooked: true,
              handedOverAt: 'Just now',
              ...stampOrderWithActor(
                o,
                'HANDED_OVER',
                'HANDED_OVER',
                `Handed over to ${o.courier || 'courier'} pickup rider`
              ),
            };
          })
        );
        setSelectedIds([]);
        if (failedCount > 0) {
          showToast(
            `${succeededIds.length} parcel(s) handed over, but ${failedCount} failed to update in database.`,
            'error'
          );
        } else {
          showToast(
            `${succeededIds.length} parcel(s) handed over to courier & moved to Delivery Tracker!`
          );
        }
        break;
      }

      case 'CANCEL_ORDER': {
        const cancelReason = holdReasonInput?.trim() || 'Cancelled from Order Pipeline';
        const cancelResults = await Promise.all(
          action.orders.map(async (ord) => ({
            id: ord.id,
            ok: await cancelOrderInDatabase(ord.id, cancelReason).catch(() => false),
          }))
        );
        const succeededIds = cancelResults.filter((r) => r.ok).map((r) => r.id);
        const failedCount = ids.length - succeededIds.length;
        if (succeededIds.length === 0) {
          showToast('Failed to cancel order(s) in database. Please retry.', 'error');
          return;
        }
        updateOrdersAndPersist((prev) =>
          prev.map((o) =>
            succeededIds.includes(o.id)
              ? {
                  ...o,
                  stage: 'CANCELLED',
                  holdReason: cancelReason,
                  ...stampOrderWithActor(o, 'CANCELLED', 'CANCELLED', cancelReason),
                }
              : o
          )
        );
        setSelectedIds([]);
        if (failedCount > 0) {
          showToast(
            `Cancelled ${succeededIds.length} order(s), but ${failedCount} failed to cancel in database.`,
            'error'
          );
        } else {
          showToast(
            `Order ${succeededIds.join(', ')} cancelled and moved to Returns & Cancellations (Pending Restock).`
          );
        }
        break;
      }
    }
  };

  const selectedOrders = useMemo(
    () => filteredOrders.filter((o) => selectedIds.includes(o.id)),
    [filteredOrders, selectedIds]
  );

  const currentWorkerId = activeWorker?.id || activeWorker?.staffCode || null;

  return (
    <div className={portalMode === 'worker' ? 'space-y-3' : 'space-y-6'}>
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

      {/* Header */}
      {portalMode === 'worker' ? (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {lockedStage === 'pick' ? (
              <PackageCheck className="h-5 w-5 text-orange-500 shrink-0" />
            ) : lockedStage === 'pack' ? (
              <Printer className="h-5 w-5 text-indigo-400 shrink-0" />
            ) : lockedStage === 'dispatch' ? (
              <Truck className="h-5 w-5 text-emerald-400 shrink-0" />
            ) : (
              <Layers className="h-5 w-5 text-orange-500 shrink-0" />
            )}
            <h1 className="text-base sm:text-lg font-black tracking-tight text-navy-900 dark:text-white truncate">
              {lockedStage === 'pick'
                ? 'Pick'
                : lockedStage === 'pack'
                ? 'Pack'
                : lockedStage === 'dispatch'
                ? 'Handover'
                : 'Pipeline'}
            </h1>
            <span
              className={`font-mono text-xs font-bold px-2 py-0.5 rounded-lg border shrink-0 ${
                lockedStage === 'pack'
                  ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/25'
                  : lockedStage === 'dispatch'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25'
              }`}
            >
              {lockedStage === 'pick'
                ? counts.pickReady
                : lockedStage === 'pack'
                ? counts.pack
                : lockedStage === 'dispatch'
                ? counts.dispatch
                : counts.pickReady + counts.pack + counts.dispatch}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeTab === 'pick' && pickSubFilter === 'READY' && (
              <button
                type="button"
                onClick={() =>
                  triggerIsolatedPrint(
                    'PICK_SHEET',
                    selectedOrders.length > 0 ? selectedOrders : filteredOrders
                  )
                }
                className="h-9 px-3 rounded-xl bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer active:scale-95"
              >
                <Printer className="w-3.5 h-3.5 text-orange-500" />
                <span>Print Sheet</span>
              </button>
            )}
            {activeTab === 'dispatch' && (
              <button
                type="button"
                onClick={() =>
                  triggerIsolatedPrint(
                    'MANIFEST',
                    selectedOrders.length > 0 ? selectedOrders : filteredOrders
                  )
                }
                className="h-9 px-3 rounded-xl bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer active:scale-95"
              >
                <FileText className="w-3.5 h-3.5 text-orange-500" />
                <span>Manifest</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-navy-900 dark:text-white">
              Order Pipeline
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Active warehouse workflow: 1. Pick List (Bin Verified) → 2. Packing (4x6&quot; Print) → 3. Courier Dispatch.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/admin/staff"
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 flex items-center gap-2 shadow-2xs transition-colors"
            >
              <UserCog className="h-4 w-4 text-orange-600 dark:text-orange-400" />
              <span>Manage Staff</span>
            </Link>
            <Link
              href="/admin/orders/all"
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 flex items-center gap-2 shadow-2xs transition-colors"
            >
              <ListOrdered className="h-4 w-4 text-orange-600 dark:text-orange-400" />
              <span>All Orders History</span>
            </Link>
          </div>
        </div>
      )}

      {/* Staff Scope Switcher (Compact single-row pill strip) */}
      {portalMode === 'worker' && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {myAssignedBins.length > 0 && (
            <button
              type="button"
              onClick={() => setWorkerScope('MY_BINS')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 border ${
                workerScope === 'MY_BINS'
                  ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                  : 'bg-white dark:bg-navy-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-orange-500/40'
              }`}
              title={`Assigned Bins: ${myAssignedBins.join(', ')}`}
            >
              <MapPin className="w-3 h-3 shrink-0" />
              <span>My Bins</span>
              <span
                className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono ${
                  workerScope === 'MY_BINS'
                    ? 'bg-black/20 text-white'
                    : 'bg-slate-100 dark:bg-navy-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                {workerScopeCounts.myBins}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setWorkerScope('ALL_ACTIVE')}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 border ${
              workerScope === 'ALL_ACTIVE'
                ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                : 'bg-white dark:bg-navy-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-orange-500/40'
            }`}
          >
            <Layers className="w-3 h-3 shrink-0" />
            <span>All</span>
            <span
              className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono ${
                workerScope === 'ALL_ACTIVE'
                  ? 'bg-black/20 text-white'
                  : 'bg-slate-100 dark:bg-navy-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              {workerScopeCounts.allActive}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setWorkerScope('HANDLED_BY_ME')}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 border ${
              workerScope === 'HANDLED_BY_ME'
                ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                : 'bg-white dark:bg-navy-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-orange-500/40'
            }`}
          >
            <ClipboardCheck className="w-3 h-3 shrink-0" />
            <span>Handled</span>
            <span
              className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono ${
                workerScope === 'HANDLED_BY_ME'
                  ? 'bg-black/20 text-white'
                  : 'bg-slate-100 dark:bg-navy-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              {workerScopeCounts.handledByMe}
            </span>
          </button>
        </div>
      )}

      {/* 3 Clickable Stage KPI Cards (Hidden when locked to a single dedicated stage page) */}
      {!lockedStage && (
        <PipelineStageCards
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          counts={counts}
        />
      )}

      {/* Active Filter Indicator */}
      {searchQuery && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-orange-500/10 border border-orange-500/25 text-xs text-navy-900 dark:text-slate-100 shadow-2xs animate-in fade-in-50">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-orange-600 dark:text-orange-400">Filtering pipeline orders for:</span>
            <span className="font-mono font-bold px-2.5 py-0.5 rounded-md bg-white dark:bg-navy-800 text-orange-600 dark:text-orange-400 border border-orange-500/30">
              {searchQuery}
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              ({filteredOrders.length} matching order{filteredOrders.length !== 1 ? 's' : ''} in this stage)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="px-2.5 py-1 rounded-lg bg-white dark:bg-navy-800 hover:bg-slate-100 dark:hover:bg-navy-700 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer shrink-0"
          >
            Clear Filter
          </button>
        </div>
      )}

      {/* Filters & Stage-Scoped Bulk Action Bar */}
      <PipelineFiltersBar
        portalMode={portalMode}
        activeTab={activeTab}
        pickSubFilter={pickSubFilter}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        merchantFilter={merchantFilter}
        onMerchantFilterChange={setMerchantFilter}
        merchants={merchants}
        courierFilter={courierFilter}
        onCourierFilterChange={setCourierFilter}
        binFilter={binFilter}
        onBinFilterChange={setBinFilter}
        binOptions={binOptions}
        myAssignedBins={myAssignedBins}
        staffFilter={staffFilter}
        onStaffFilterChange={setStaffFilter}
        staffOptions={staffList}
        onResetFilters={() => {
          setSearchQuery('');
          setMerchantFilter('ALL');
          setCourierFilter('ALL');
          setBinFilter('ALL');
          setStaffFilter('ALL');
        }}
        selectedOrders={selectedOrders}
        onPrintPickSheet={() =>
          triggerIsolatedPrint('PICK_SHEET', selectedOrders.length > 0 ? selectedOrders : filteredOrders)
        }
        onMarkWaiting={() => setPendingAction({ type: 'MARK_WAITING', orders: selectedOrders })}
        onMarkPicked={() => handleRequestMarkPicked(selectedOrders)}
        onResumePick={() => setPendingAction({ type: 'RESUME_PICK', orders: selectedOrders })}
        onPrintAndPack={() => {
          if (selectedOrders.some((o) => !o.isCourierBooked)) {
            showToast('Please book courier first before printing 4x6" memo.', 'error');
            return;
          }
          setPendingAction({ type: 'PRINT_AND_PACK', orders: selectedOrders });
        }}
        onPrintManifest={() =>
          triggerIsolatedPrint('MANIFEST', selectedOrders.length > 0 ? selectedOrders : filteredOrders)
        }
        onBookCourier={() => setPendingAction({ type: 'BOOK_COURIER', orders: selectedOrders })}
        onConfirmHandover={() =>
          setPendingAction({ type: 'CONFIRM_HANDOVER', orders: selectedOrders })
        }
        onPrintMemos={() => triggerIsolatedPrint('MEMOS', selectedOrders)}
        onPrintCustomerNotes={handleBulkPrintCustomerNotes}
        onCancelSelected={() => setPendingAction({ type: 'CANCEL_ORDER', orders: selectedOrders })}
        onAssignStaffSelected={() =>
          setPendingAction({ type: 'ASSIGN_STAFF', orders: selectedOrders })
        }
        onClaimSelected={() => {
          const w = activeWorker || getActiveWorkerSession();
          if (!w) {
            showToast('Sign in as a warehouse staff member to claim orders.', 'error');
            return;
          }
          applyStaffAssignment(
            selectedOrders.map((o) => o.id),
            w.id,
            `Bulk claimed by ${w.name}`
          );
        }}
        onUnassignSelected={() =>
          applyStaffAssignment(
            selectedOrders.map((o) => o.id),
            null
          )
        }
      />

      {/* Pipeline Stage Views (Pick -> Pack -> Dispatch) */}
      {activeTab === 'pick' && (
        <OrdersPickTab
          portalMode={portalMode}
          orders={paginatedOrders}
          selectedIds={selectedIds}
          staffOptions={staffList}
          currentWorkerId={currentWorkerId}
          onToggleSelectRow={toggleSelectRow}
          onToggleSelectAll={toggleSelectAll}
          allVisibleSelected={allVisibleSelected}
          onClearSelection={() => setSelectedIds([])}
          pickSubFilter={pickSubFilter}
          onPickSubFilterChange={(sub) => {
            setPickSubFilter(sub);
            setSelectedIds([]);
          }}
          counts={counts}
          totalItems={totalItems}
          startIndex={startIndex}
          pageSize={pageSize}
          safePage={safePage}
          totalPages={totalPages}
          onPageSizeChange={setPageSize}
          onPageChange={setCurrentPage}
          onPreviewMemo={(ord) => setPreviewMemoOrder(ord)}
          onPreviewNote={(ord) => setPreviewNoteOrder(ord)}
          onPrintOrderSkuLabel={handlePrintOrderSkuLabel}
          onInlineCourierChange={handleInlineCourierChange}
          onInlineStaffAssign={handleInlineStaffAssign}
          onAssignStaffModal={(ord) =>
            setPendingAction({
              type: 'ASSIGN_STAFF',
              orders: [ord],
              initialStaffId: ord.assignedStaffId || null,
            })
          }
          onClaimOrder={handleClaimOrder}
          onMarkWaiting={(ord) => setPendingAction({ type: 'MARK_WAITING', orders: [ord] })}
          onMarkPicked={(ord) => handleRequestMarkPicked([ord])}
          onResumePick={(ord) => setPendingAction({ type: 'RESUME_PICK', orders: [ord] })}
          onPrintAndPack={(ord) => setPendingAction({ type: 'PRINT_AND_PACK', orders: [ord] })}
          onBookCourier={(ord) => setPendingAction({ type: 'BOOK_COURIER', orders: [ord] })}
          onConfirmHandover={(ord) =>
            setPendingAction({ type: 'CONFIRM_HANDOVER', orders: [ord] })
          }
          onCancelOrder={(ord) => setPendingAction({ type: 'CANCEL_ORDER', orders: [ord] })}
        />
      )}

      {activeTab === 'pack' && (
        <OrdersPackTab
          portalMode={portalMode}
          orders={paginatedOrders}
          selectedIds={selectedIds}
          staffOptions={staffList}
          currentWorkerId={currentWorkerId}
          onToggleSelectRow={toggleSelectRow}
          onToggleSelectAll={toggleSelectAll}
          allVisibleSelected={allVisibleSelected}
          onClearSelection={() => setSelectedIds([])}
          totalItems={totalItems}
          startIndex={startIndex}
          pageSize={pageSize}
          safePage={safePage}
          totalPages={totalPages}
          onPageSizeChange={setPageSize}
          onPageChange={setCurrentPage}
          onPreviewMemo={(ord) => setPreviewMemoOrder(ord)}
          onPreviewNote={(ord) => setPreviewNoteOrder(ord)}
          onOpenNoteDesignStudio={() => setIsNoteDesignStudioOpen(true)}
          onInlineCourierChange={handleInlineCourierChange}
          onInlineStaffAssign={handleInlineStaffAssign}
          onAssignStaffModal={(ord) =>
            setPendingAction({
              type: 'ASSIGN_STAFF',
              orders: [ord],
              initialStaffId: ord.assignedStaffId || null,
            })
          }
          onClaimOrder={handleClaimOrder}
          onMarkWaiting={(ord) => setPendingAction({ type: 'MARK_WAITING', orders: [ord] })}
          onMarkPicked={(ord) => setPendingAction({ type: 'MARK_PICKED', orders: [ord] })}
          onResumePick={(ord) => setPendingAction({ type: 'RESUME_PICK', orders: [ord] })}
          onPrintAndPack={(ord) => setPendingAction({ type: 'PRINT_AND_PACK', orders: [ord] })}
          onBookCourier={(ord) => setPendingAction({ type: 'BOOK_COURIER', orders: [ord] })}
          onConfirmHandover={(ord) =>
            setPendingAction({ type: 'CONFIRM_HANDOVER', orders: [ord] })
          }
          onCancelOrder={(ord) => setPendingAction({ type: 'CANCEL_ORDER', orders: [ord] })}
        />
      )}

      {activeTab === 'dispatch' && (
        <OrdersDispatchTab
          portalMode={portalMode}
          orders={paginatedOrders}
          selectedIds={selectedIds}
          staffOptions={staffList}
          currentWorkerId={currentWorkerId}
          onToggleSelectRow={toggleSelectRow}
          onToggleSelectAll={toggleSelectAll}
          allVisibleSelected={allVisibleSelected}
          onClearSelection={() => setSelectedIds([])}
          totalItems={totalItems}
          startIndex={startIndex}
          pageSize={pageSize}
          safePage={safePage}
          totalPages={totalPages}
          onPageSizeChange={setPageSize}
          onPageChange={setCurrentPage}
          onPreviewMemo={(ord) => setPreviewMemoOrder(ord)}
          onPreviewNote={(ord) => setPreviewNoteOrder(ord)}
          onInlineCourierChange={handleInlineCourierChange}
          onInlineStaffAssign={handleInlineStaffAssign}
          onAssignStaffModal={(ord) =>
            setPendingAction({
              type: 'ASSIGN_STAFF',
              orders: [ord],
              initialStaffId: ord.assignedStaffId || null,
            })
          }
          onClaimOrder={handleClaimOrder}
          onMarkWaiting={(ord) => setPendingAction({ type: 'MARK_WAITING', orders: [ord] })}
          onMarkPicked={(ord) => setPendingAction({ type: 'MARK_PICKED', orders: [ord] })}
          onResumePick={(ord) => setPendingAction({ type: 'RESUME_PICK', orders: [ord] })}
          onPrintAndPack={(ord) => setPendingAction({ type: 'PRINT_AND_PACK', orders: [ord] })}
          onBookCourier={(ord) => setPendingAction({ type: 'BOOK_COURIER', orders: [ord] })}
          onConfirmHandover={(ord) =>
            setPendingAction({ type: 'CONFIRM_HANDOVER', orders: [ord] })
          }
          onCancelOrder={(ord) => setPendingAction({ type: 'CANCEL_ORDER', orders: [ord] })}
        />
      )}

      {/* Modals */}
      <ActionConfirmModal
        isOpen={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        pendingAction={pendingAction}
        staffOptions={staffList}
        onPreviewNote={(ord) => {
          setPendingAction(null);
          setPreviewNoteOrder(ord);
        }}
        onConfirm={handleConfirmAction}
      />

      {Boolean(previewMemoOrder) && (
        <MemoPreviewModal
          isOpen={Boolean(previewMemoOrder)}
          onClose={() => setPreviewMemoOrder(null)}
          order={previewMemoOrder}
          onCustomizeNoteDesign={(ord) => {
            setPreviewMemoOrder(null);
            setPreviewNoteOrder(ord);
          }}
          onPrint={(format) => {
            if (!previewMemoOrder) return;
            const targetOrder = previewMemoOrder;
            setMemoPrintFormat(format);
            saveMemoPrintFormat(format);
            setPreviewMemoOrder(null);
            if (targetOrder.stage === 'PACK') {
              if (!targetOrder.isCourierBooked) {
                showToast('Please book courier first before printing memo.', 'error');
                return;
              }
              setPendingAction({ type: 'PRINT_AND_PACK', orders: [targetOrder] });
              return;
            }
            triggerIsolatedPrint('MEMOS', [targetOrder], null, format);
          }}
        />
      )}

      {(Boolean(previewNoteOrder) || isNoteDesignStudioOpen) && (
        <CustomerNotePrintModal
          isOpen={Boolean(previewNoteOrder) || isNoteDesignStudioOpen}
          onClose={() => {
            setPreviewNoteOrder(null);
            setIsNoteDesignStudioOpen(false);
          }}
          order={previewNoteOrder}
          onPrintNote={handlePrintCustomerNote}
        />
      )}

      {Boolean(printMode) && printingOrders.length > 0 && (
        <IsolatedPrintPortal
          printMode={printMode}
          orders={printingOrders}
          customerNoteOptions={customerNotePrintOptions}
          memoFormat={memoPrintFormat}
        />
      )}
    </div>
  );
}

export default OrdersPipelineManager;
