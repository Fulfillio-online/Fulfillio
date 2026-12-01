'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Box,
  Clock,
  ExternalLink,
  Mail,
  MapPin,
  PackageCheck,
  Phone,
  Printer,
  Truck,
  UserMinus,
  Warehouse,
} from 'lucide-react';
import { Modal } from '@/components/admin/AdminModal';
import { staffApi, StaffProfileDetailResponse } from '@/lib/api/staffApi';
import type { StaffProfileDto } from '@fulfillio/contracts';
import { STORAGE_KEY_ORDERS } from '@/features/admin/orders/mockData';
import type { WarehousePipelineOrder } from '@/features/admin/orders/types';

interface StaffDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  staff: StaffProfileDto | null;
  onEdit: (staff: StaffProfileDto) => void;
  onOrderUnassigned?: () => void;
}

const ACTION_LABELS: Record<string, string> = {
  ASSIGNED: 'Assigned Order',
  UNASSIGNED: 'Unassigned Order',
  SELF_CLAIMED: 'Claimed Order',
  PICKED: 'Picked from Bin',
  PUT_ON_HOLD: 'Put on Hold',
  RESUMED_PICK: 'Resumed to Pick',
  PACKED_AND_PRINTED: 'Packed & Printed 4x6"',
  COURIER_CHANGED: 'Updated Courier',
  COURIER_BOOKED: 'Booked Courier API',
  HANDED_OVER: 'Handed Over to Driver',
  CANCELLED: 'Cancelled Order',
};

export function StaffDetailModal({
  isOpen,
  onClose,
  staff,
  onEdit,
  onOrderUnassigned,
}: StaffDetailModalProps) {
  const [detail, setDetail] = useState<StaffProfileDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'assigned' | 'handled' | 'activity'>('assigned');
  const [unassigningId, setUnassigningId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !staff) return;
    let cancelled = false;
    setLoading(true);
    setActiveTab('assigned');

    const load = async () => {
      try {
        const res = await staffApi.getStaffProfile(staff.id);
        if (!cancelled) {
          setDetail(res);
          setLoading(false);
          return;
        }
      } catch {
        // Fallback: compute from cached orders in localStorage
      }

      if (!cancelled) {
        try {
          const raw = localStorage.getItem(STORAGE_KEY_ORDERS);
          const allOrders: WarehousePipelineOrder[] = raw ? JSON.parse(raw) : [];
          const assignedOrders = allOrders
            .filter(
              (o) =>
                o.assignedStaffId === staff.id ||
                (o.assignedStaffCode && o.assignedStaffCode === staff.staffCode)
            )
            .map((o) => ({
              id: o.dbId || o.id,
              externalOrderId: o.id,
              customerName: o.customerName,
              status: o.dbStatus || o.stage,
              codAmount: o.codAmount,
              merchant: { merchantCode: o.merchantCode, businessName: o.merchantName },
            }));

          const handledOrders = allOrders
            .filter(
              (o) =>
                o.lastHandledByStaffId === staff.id ||
                o.pickedByStaffId === staff.id ||
                o.packedByStaffId === staff.id ||
                o.dispatchedByStaffId === staff.id ||
                o.pickedByStaffName === staff.name ||
                o.packedByStaffName === staff.name ||
                o.dispatchedByStaffName === staff.name
            )
            .map((o) => ({
              id: o.dbId || o.id,
              externalOrderId: o.id,
              customerName: o.customerName,
              status: o.dbStatus || o.stage,
              codAmount: o.codAmount,
              merchant: { merchantCode: o.merchantCode, businessName: o.merchantName },
            }));

          const activities = allOrders
            .flatMap((o) =>
              (o.staffActivities || [])
                .filter(
                  (a) =>
                    a.staffId === staff.id ||
                    a.staffCode === staff.staffCode ||
                    a.staffName === staff.name
                )
                .map((a) => ({
                  ...a,
                  orderId: a.orderId || o.id,
                  order: {
                    id: o.dbId || o.id,
                    externalOrderId: o.id,
                    customerName: o.customerName,
                    status: o.dbStatus || o.stage,
                    codAmount: o.codAmount,
                  },
                }))
            )
            .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

          setDetail({
            profile: staff,
            assignedOrders,
            handledOrders,
            activities,
          });
        } catch {
          setDetail({
            profile: staff,
            assignedOrders: [],
            handledOrders: [],
            activities: [],
          });
        }
        setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, staff]);

  if (!staff) return null;

  const profile = detail?.profile || staff;
  const assignedOrders = detail?.assignedOrders || [];
  const handledOrders = detail?.handledOrders || [];
  const activities = detail?.activities || [];

  const handleUnassign = async (orderId: string) => {
    setUnassigningId(orderId);
    try {
      await staffApi.assignOrderStaff(orderId, null, 'Unassigned from Staff Profile view');
    } catch {
      // also sync local cache
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY_ORDERS);
      if (raw) {
        const list: WarehousePipelineOrder[] = JSON.parse(raw);
        const updated = list.map((o) =>
          o.id === orderId || o.dbId === orderId
            ? {
                ...o,
                assignedStaffId: null,
                assignedStaffCode: null,
                assignedStaffName: null,
                assignedAt: null,
              }
            : o
        );
        localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent('fulfillio-warehouse-sync', { detail: { source: 'StaffDetailModal' } }));
      }
    } catch {}
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            assignedOrders: prev.assignedOrders.filter(
              (o) => o.id !== orderId && o.externalOrderId !== orderId
            ),
          }
        : prev
    );
    setUnassigningId(null);
    onOrderUnassigned?.();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${profile.name} (${profile.staffCode})`}
      subtitle={`${profile.designation || 'Warehouse Operator'} · ${profile.department || 'Warehouse Operations'}`}
      size="lg"
    >
      <div className="space-y-4 text-xs">
        {/* Top Profile Summary */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-navy-950/70 border border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-12 w-12 rounded-2xl bg-orange-500/15 border border-orange-500/30 text-orange-600 dark:text-orange-400 flex items-center justify-center font-black text-base shrink-0">
              {profile.name
                .split(' ')
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-extrabold text-sm text-navy-900 dark:text-white">
                  {profile.name}
                </span>
                <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/25">
                  {profile.staffCode}
                </span>
                <span
                  className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full border select-none ${
                    profile.isActive
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                      : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                  }`}
                >
                  {profile.isActive ? 'Active' : 'Suspended'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  {profile.email}
                </span>
                {profile.phone && (
                  <span className="flex items-center gap-1 tabular-nums">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {profile.phone}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1">
                  <Warehouse className="w-3.5 h-3.5 text-orange-500" />
                  {profile.assignedStation || 'Unassigned Station'}
                </span>
                <span className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  {profile.assignedZone || 'All Zones'}
                  {profile.assignedBins && profile.assignedBins.length > 0 && (
                    <span className="ml-1 inline-flex flex-wrap items-center gap-1">
                      {profile.assignedBins.map((bin) => (
                        <span
                          key={bin}
                          className="px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-500/30 font-mono text-[10px] font-bold"
                        >
                          {bin}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  {profile.shift || 'Standard Shift'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(profile);
            }}
            className="px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs shadow-sm transition-colors cursor-pointer shrink-0 self-start sm:self-center"
          >
            Edit Profile
          </button>
        </div>

        {/* Performance KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold flex items-center gap-1.5">
              <Box className="w-3.5 h-3.5 text-orange-500" />
              <span>Assigned Active</span>
            </div>
            <div className="text-xl font-black text-navy-900 dark:text-white mt-1 tabular-nums">
              {profile.stats?.assignedActive ?? assignedOrders.length}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold flex items-center gap-1.5">
              <PackageCheck className="w-3.5 h-3.5 text-amber-500" />
              <span>Picked</span>
            </div>
            <div className="text-xl font-black text-navy-900 dark:text-white mt-1 tabular-nums">
              {profile.stats?.pickedCount ?? 0}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5 text-indigo-500" />
              <span>Packed &amp; Printed</span>
            </div>
            <div className="text-xl font-black text-navy-900 dark:text-white mt-1 tabular-nums">
              {profile.stats?.packedCount ?? 0}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-emerald-500" />
              <span>Dispatched</span>
            </div>
            <div className="text-xl font-black text-navy-900 dark:text-white mt-1 tabular-nums">
              {profile.stats?.dispatchedCount ?? 0}
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-white/10 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab('assigned')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
              activeTab === 'assigned'
                ? 'bg-orange-600 text-white'
                : 'bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-navy-700'
            }`}
          >
            Assigned Orders ({assignedOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('handled')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
              activeTab === 'handled'
                ? 'bg-orange-600 text-white'
                : 'bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-navy-700'
            }`}
          >
            Orders Handled ({handledOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('activity')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
              activeTab === 'activity'
                ? 'bg-orange-600 text-white'
                : 'bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-navy-700'
            }`}
          >
            Activity Log ({activities.length})
          </button>
        </div>

        {/* Tab Content */}
        <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
          {loading ? (
            <div className="p-8 text-center text-slate-400 animate-pulse">
              Loading staff order records...
            </div>
          ) : activeTab === 'assigned' ? (
            assignedOrders.length === 0 ? (
              <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
                No orders are currently assigned to {profile.name}. Assign orders from the Order Pipeline.
              </div>
            ) : (
              assignedOrders.map((ord) => {
                const displayId = ord.externalOrderId || ord.id;
                return (
                  <div
                    key={ord.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200 dark:border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/admin/orders/${encodeURIComponent(displayId)}`}
                          className="font-mono font-black text-navy-900 dark:text-white hover:text-orange-600 dark:hover:text-orange-400 flex items-center gap-1"
                        >
                          <span>{displayId}</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                          {ord.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {ord.customerName} · {ord.merchant?.businessName || ord.merchant?.merchantCode || 'Merchant'} · ৳{' '}
                        {Number(ord.codAmount || 0).toLocaleString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={unassigningId === displayId}
                      onClick={() => handleUnassign(displayId)}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 font-semibold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                      <span>Unassign</span>
                    </button>
                  </div>
                );
              })
            )
          ) : activeTab === 'handled' ? (
            handledOrders.length === 0 ? (
              <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
                No handled orders recorded for {profile.name} yet.
              </div>
            ) : (
              handledOrders.map((ord) => {
                const displayId = ord.externalOrderId || ord.id;
                return (
                  <div
                    key={ord.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200 dark:border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/admin/orders/${encodeURIComponent(displayId)}`}
                          className="font-mono font-black text-navy-900 dark:text-white hover:text-orange-600 dark:hover:text-orange-400 flex items-center gap-1"
                        >
                          <span>{displayId}</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                          {ord.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {ord.customerName} · ৳ {Number(ord.codAmount || 0).toLocaleString()}
                      </div>
                    </div>
                    <Link
                      href={`/admin/orders/${encodeURIComponent(displayId)}`}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-orange-500 font-semibold shrink-0"
                    >
                      View Order
                    </Link>
                  </div>
                );
              })
            )
          ) : activities.length === 0 ? (
            <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
              No pipeline activity logs recorded yet.
            </div>
          ) : (
            activities.map((act) => {
              const displayOrderId = act.order?.externalOrderId || act.orderId;
              return (
                <div
                  key={act.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200 dark:border-white/10 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="h-7 w-7 rounded-lg bg-orange-500/10 border border-orange-500/20 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0 mt-0.5">
                      <Activity className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-navy-900 dark:text-white">
                          {ACTION_LABELS[act.action] || act.action}
                        </span>
                        <Link
                          href={`/admin/orders/${encodeURIComponent(displayOrderId)}`}
                          className="font-mono font-bold text-orange-600 dark:text-orange-400 hover:underline"
                        >
                          {displayOrderId}
                        </Link>
                      </div>
                      {act.notes && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                          {act.notes}
                        </p>
                      )}
                      {act.fromStage && act.toStage && act.fromStage !== act.toStage && (
                        <p className="text-[10px] font-mono text-slate-400 mt-0.5">
                          {act.fromStage} → {act.toStage}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                    {new Date(act.createdAt).toLocaleString()}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}
