'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Truck } from 'lucide-react';
import { buildCourierTrackingLink } from '@fulfillio/contracts';
import { fetchOrdersFromDatabase } from '@/lib/warehouseSync';
import {
  CourierPartner,
  DeliveryTrackingStatus,
  DispatchedOrderRecord,
  MerchantSummaryRow,
} from './types';
import { DeliveryKpiCards } from './components/DeliveryKpiCards';
import { MerchantDeliverySummaryTable } from './components/MerchantDeliverySummaryTable';
import { DeliveryFiltersBar } from './components/DeliveryFiltersBar';
import { DispatchedOrdersTable } from './components/DispatchedOrdersTable';

function mapDbStatusToDeliveryStatus(dbStatus?: string): DeliveryTrackingStatus | null {
  const upper = (dbStatus || '').toUpperCase();
  if (upper === 'DELIVERED' || upper === 'PARTIAL_DELIVERED') return 'DELIVERED';
  if (upper === 'RETURNED') return 'RETURNED';
  if (upper === 'DISPATCHED') return 'IN_TRANSIT';
  return null;
}

function normalizeCourier(raw?: string): CourierPartner {
  if (raw === 'Pathao') return 'Pathao';
  if (raw === 'RedX') return 'RedX';
  return 'Steadfast';
}

export function WarehouseDeliveryTracker() {
  const [orders, setOrders] = useState<DispatchedOrderRecord[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [merchantFilter, setMerchantFilter] = useState<string>('ALL');
  const [courierFilter, setCourierFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const loadDeliveryOrders = useCallback(async () => {
    try {
      const dbOrders = await fetchOrdersFromDatabase({ limit: 500 });
      const mapped: DispatchedOrderRecord[] = [];
      for (const o of dbOrders) {
        const deliveryStatus = mapDbStatusToDeliveryStatus(o.dbStatus);
        if (!deliveryStatus) continue;
        // Do not show unbooked parcels in the Delivery & Dispatch Tracker
        if (deliveryStatus === 'IN_TRANSIT' && !o.trackingCode && !o.consignmentId) continue;
        mapped.push({
          id: o.id,
          dispatchedAt: o.createdAt || 'Today',
          merchantCode: o.merchantCode || 'UNKNOWN',
          merchantName: o.merchantName || 'Merchant',
          productTitle: o.productTitle || 'Order Item',
          fullSku: o.sku || 'SKU-N/A',
          qtySent: o.qty || 1,
          customerName: o.customerName || 'Customer',
          customerPhone: o.customerPhone || '',
          city: o.city || 'Dhaka',
          courier: normalizeCourier(o.courier),
          trackingCode: o.trackingCode || o.consignmentId || '—',
          trackingLink:
            o.courierTrackingLink ||
            buildCourierTrackingLink(o.courier, o.trackingCode) ||
            undefined,
          codAmount: Number(o.codAmount) || 0,
          status: deliveryStatus,
          returnStatus: o.returnStatus,
        });
      }
      setOrders(mapped);
    } catch (err) {
      console.warn('[WarehouseDeliveryTracker] Failed to load orders from DB:', err);
    }
  }, []);

  useEffect(() => {
    loadDeliveryOrders();
  }, [loadDeliveryOrders]);

  const kpiStats = useMemo(() => {
    const totalOrders = orders.length;
    const totalProductsSent = orders.reduce((sum, o) => sum + o.qtySent, 0);
    const inTransitCount = orders.filter((o) => o.status === 'IN_TRANSIT').length;
    const deliveredCount = orders.filter((o) => o.status === 'DELIVERED').length;
    const returnedCount = orders.filter((o) => o.status === 'RETURNED').length;
    const completedParcels = deliveredCount + returnedCount;
    const deliverySuccessRate =
      completedParcels > 0 ? Math.round((deliveredCount / completedParcels) * 100) : 100;

    return {
      totalOrders,
      totalProductsSent,
      inTransitCount,
      deliveredCount,
      returnedCount,
      deliverySuccessRate,
    };
  }, [orders]);

  const dynamicMerchantsList = useMemo(() => {
    const seen = new Map<string, string>();
    for (const o of orders) {
      if (!seen.has(o.merchantCode)) {
        seen.set(o.merchantCode, o.merchantName);
      }
    }
    return Array.from(seen.entries()).map(([code, name]) => ({ code, name }));
  }, [orders]);

  const merchantSummaryRows: MerchantSummaryRow[] = useMemo(() => {
    return dynamicMerchantsList.map((m) => {
      const mOrders = orders.filter((o) => o.merchantCode === m.code);
      return {
        ...m,
        dispatchedOrders: mOrders.length,
        totalQty: mOrders.reduce((sum, o) => sum + o.qtySent, 0),
        inTransit: mOrders.filter((o) => o.status === 'IN_TRANSIT').length,
        delivered: mOrders.filter((o) => o.status === 'DELIVERED').length,
        returned: mOrders.filter((o) => o.status === 'RETURNED').length,
        totalCodValue: mOrders.reduce((sum, o) => sum + o.codAmount, 0),
      };
    });
  }, [orders, dynamicMerchantsList]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        o.id.toLowerCase().includes(q) ||
        o.trackingCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.fullSku.toLowerCase().includes(q) ||
        o.productTitle.toLowerCase().includes(q);
      const matchesMerchant = merchantFilter === 'ALL' || o.merchantCode === merchantFilter;
      const matchesCourier = courierFilter === 'ALL' || o.courier === courierFilter;
      const matchesStatus = statusFilter === 'ALL' || o.status === statusFilter;

      return matchesSearch && matchesMerchant && matchesCourier && matchesStatus;
    });
  }, [orders, searchQuery, merchantFilter, courierFilter, statusFilter]);

  return (
    <div className="space-y-6 text-navy-800 dark:text-white">
      <div className="bg-white/90 dark:bg-navy-900/90 border border-slate-200 dark:border-white/10 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-navy-800 dark:text-white tracking-tight">
              Courier Dispatch &amp; Post-Handover Delivery Tracker
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Read-only live delivery tracker — courier webhooks update delivery and return disposition (Restocked / Unsellable) automatically.
            </p>
          </div>
        </div>
      </div>

      <DeliveryKpiCards kpiStats={kpiStats} />

      <MerchantDeliverySummaryTable
        rows={merchantSummaryRows}
        selectedMerchant={merchantFilter}
        onSelectMerchant={(code) =>
          setMerchantFilter((prev) => (prev === code ? 'ALL' : code))
        }
      />

      <div className="space-y-4">
        <DeliveryFiltersBar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          merchantFilter={merchantFilter}
          onMerchantFilterChange={setMerchantFilter}
          courierFilter={courierFilter}
          onCourierFilterChange={setCourierFilter}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          merchants={dynamicMerchantsList}
        />

        <DispatchedOrdersTable orders={filteredOrders} />
      </div>
    </div>
  );
}

export default WarehouseDeliveryTracker;
