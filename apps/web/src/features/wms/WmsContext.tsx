'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { WmsOrder, WmsStationProfile, WmsStage } from './types';
import { INITIAL_WMS_ORDERS, INITIAL_STATION_PROFILE } from './mockData';
import { wmsApi } from './api';
import {
  getActiveWorkerSession,
  setActiveWorkerSession,
  ActiveWorkerSession,
} from '@/lib/warehouseSync';

const STORAGE_KEY_ORDERS = 'fulfillio_wms_orders_v1';
const STORAGE_KEY_STATION = 'fulfillio_wms_station_v1';

export type AudioToneType = 'success' | 'error' | 'print';

interface WmsContextType {
  orders: WmsOrder[];
  station: WmsStationProfile;
  activeWorker: ActiveWorkerSession | null;
  audioEnabled: boolean;
  loading: boolean;
  toggleAudio: () => void;
  playAudio: (type: AudioToneType) => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  activePrintOrder: WmsOrder | null;
  setActivePrintOrder: (order: WmsOrder | null) => void;

  // Pipeline Actions
  refreshOrders: () => Promise<void>;
  markPicked: (orderId: string) => void;
  markBatchPicked: (orderIds: string[]) => void;
  packAndPrintOrder: (orderId: string, packagingType?: string) => void;
  bookCourier: (orderId: string) => void;
  bookAllByCourier: (courier: string) => void;
  handoverToCourier: (courier: string, riderName: string) => void;

  // Station & Operator
  updateStation: (stationName: string, zone: string) => void;
  switchOperator: (name: string, id: string, extra?: Partial<ActiveWorkerSession>) => void;

  // Quick stats
  counts: {
    readyToPick: number;
    picked: number;
    packed: number;
    booked: number;
    dispatched: number;
  };
}

const WmsContext = createContext<WmsContextType | undefined>(undefined);

export function WmsProvider({ children }: { children: ReactNode }) {
  const [orders, setOrders] = useState<WmsOrder[]>(INITIAL_WMS_ORDERS);
  const [station, setStation] = useState<WmsStationProfile>(INITIAL_STATION_PROFILE);
  const [activeWorker, setActiveWorker] = useState<ActiveWorkerSession | null>(null);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [loading, setLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [activePrintOrder, setActivePrintOrder] = useState<WmsOrder | null>(null);

  const saveOrders = (updated: WmsOrder[]) => {
    setOrders(updated);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
    }
  };

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((current) => (current === msg ? null : current));
    }, 4000);
  }, []);

  // Fetch orders from backend API with fallback
  const refreshOrders = useCallback(async () => {
    setLoading(true);
    try {
      const liveOrders = await wmsApi.getOrders();
      if (liveOrders && liveOrders.length > 0) {
        saveOrders(liveOrders);
      }
    } catch (err) {
      console.warn('WMS live order fetch fallback to cache', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load + worker session sync
  useEffect(() => {
    const syncStationFromSession = () => {
      if (typeof window === 'undefined') return;
      try {
        const worker = getActiveWorkerSession();
        setActiveWorker(worker);
        const savedStation = localStorage.getItem(STORAGE_KEY_STATION);
        const parsedStation: WmsStationProfile = savedStation
          ? JSON.parse(savedStation)
          : INITIAL_STATION_PROFILE;
        if (worker) {
          setStation({
            ...parsedStation,
            operatorName: worker.name || parsedStation.operatorName,
            operatorId: worker.staffCode || worker.id || parsedStation.operatorId,
            stationName: worker.assignedStation || parsedStation.stationName,
            zone: worker.assignedZone || parsedStation.zone,
            shift: worker.shift || parsedStation.shift,
          });
        } else {
          setStation(parsedStation);
        }
      } catch (e) {
        console.error('Failed to load WMS station cache', e);
      }
    };

    syncStationFromSession();
    refreshOrders();

    const handleWarehouseSync = () => {
      syncStationFromSession();
      refreshOrders();
    };

    const handleFocusOrVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      refreshOrders();
    };

    const pollInterval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      refreshOrders();
    }, 15_000);

    window.addEventListener('fulfillio-warehouse-sync', handleWarehouseSync);
    window.addEventListener('storage', handleWarehouseSync);
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);
    return () => {
      window.clearInterval(pollInterval);
      window.removeEventListener('fulfillio-warehouse-sync', handleWarehouseSync);
      window.removeEventListener('storage', handleWarehouseSync);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [refreshOrders]);

  // Web Audio API tone generator (zero latency, no audio file dependencies)
  const playAudio = useCallback(
    (type: AudioToneType) => {
      if (!audioEnabled || typeof window === 'undefined') return;
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();

        if (type === 'success') {
          // 880Hz crisp beep
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(880, ctx.currentTime);
          gain.gain.setValueAtTime(0.15, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.15);
        } else if (type === 'error') {
          // 220Hz low buzzer
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(220, ctx.currentTime);
          gain.gain.setValueAtTime(0.2, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.35);
        } else if (type === 'print') {
          // Double chirp fanfare
          const osc1 = ctx.createOscillator();
          const gain1 = ctx.createGain();
          osc1.type = 'triangle';
          osc1.frequency.setValueAtTime(587.33, ctx.currentTime);
          osc1.frequency.setValueAtTime(880, ctx.currentTime + 0.1);
          gain1.gain.setValueAtTime(0.15, ctx.currentTime);
          gain1.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.28);
          osc1.connect(gain1);
          gain1.connect(ctx.destination);
          osc1.start();
          osc1.stop(ctx.currentTime + 0.28);
        }
      } catch (err) {
        console.error('Audio synthesizer error', err);
      }
    },
    [audioEnabled],
  );

  const toggleAudio = () => {
    setAudioEnabled((prev) => !prev);
    showToast(!audioEnabled ? 'Audio feedback enabled' : 'Audio feedback muted');
  };

  // Step 1: Mark Picked (Backend-verified sync with rollback on rejection)
  const markPicked = async (orderId: string) => {
    const previousOrders = orders;
    const updated = orders.map((o) =>
      o.id === orderId ? { ...o, stage: 'PICKED' as WmsStage, selected: true } : o,
    );
    saveOrders(updated);

    const ok = await wmsApi.markPicked(orderId).catch(() => false);
    if (!ok) {
      saveOrders(previousOrders);
      playAudio('error');
      showToast(`Failed to mark order ${orderId} as picked on server. Please retry.`);
      return;
    }

    playAudio('success');
    showToast(`Order ${orderId} picked from bin and queued for pack desk!`);
  };

  const markBatchPicked = async (orderIds: string[]) => {
    const previousOrders = orders;
    const results = await Promise.all(
      orderIds.map(async (id) => ({ id, ok: await wmsApi.markPicked(id).catch(() => false) })),
    );
    const succeededIds = new Set(results.filter((r) => r.ok).map((r) => r.id));
    const failedCount = orderIds.length - succeededIds.size;

    if (succeededIds.size > 0) {
      const updated = previousOrders.map((o) =>
        succeededIds.has(o.id) ? { ...o, stage: 'PICKED' as WmsStage, selected: true } : o,
      );
      saveOrders(updated);
    }

    if (failedCount === 0) {
      playAudio('success');
      showToast(`${succeededIds.size} orders batch-picked from bins!`);
    } else {
      playAudio(succeededIds.size > 0 ? 'success' : 'error');
      showToast(
        `Batch pick: ${succeededIds.size} succeeded, ${failedCount} failed to sync with server.`,
      );
    }
  };

  // Step 2: Pack & Print Dynamic Memo (Backend double-print lock verified)
  const packAndPrintOrder = async (orderId: string, packagingType = 'POLY_LARGE') => {
    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder) return;

    const ok = await wmsApi.packAndPrint(orderId, packagingType).catch(() => false);
    if (!ok) {
      playAudio('error');
      showToast(`Failed to pack & lock memo for order ${orderId}. Please check order status.`);
      return;
    }

    const timeString = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const updated = orders.map((o) =>
      o.id === orderId
        ? {
            ...o,
            stage: 'PACKED' as WmsStage,
            packagingType,
            packedAt: timeString,
            selected: false,
          }
        : o,
    );

    saveOrders(updated);
    playAudio('print');
    setActivePrintOrder({
      ...targetOrder,
      stage: 'PACKED',
      packagingType,
      packedAt: timeString,
    });
    showToast(`Order ${orderId} packed into ${packagingType} & 4x6 Memo printed!`);
  };

  // Step 3: Synchronous Courier API Booking (Strict Real Mode — no fake fallback on error)
  const bookCourier = async (orderId: string) => {
    const target = orders.find((o) => o.id === orderId);
    if (!target) return;

    try {
      const res = await wmsApi.bookCourier(orderId, target.courier);
      const timeString = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      const updated = orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              stage: 'BOOKED' as WmsStage,
              trackingNumber: res.trackingCode,
              bookedAt: timeString,
            }
          : o,
      );

      saveOrders(updated);
      playAudio('success');
      showToast(
        `Consignment booked with ${target.courier}${res.isSimulated ? ' (Sandbox)' : ''}! Tracking: ${res.trackingCode}`,
      );
    } catch (err: any) {
      playAudio('error');
      showToast(`Booking failed for ${orderId}: ${err?.message || 'Courier API error'}`);
    }
  };

  const bookAllByCourier = async (courierName: string) => {
    const eligible = orders.filter((o) => o.stage === 'PACKED' && o.courier === courierName);
    if (eligible.length === 0) {
      showToast(`No packed parcels found waiting for ${courierName} booking!`);
      return;
    }

    try {
      const bulkRes = await wmsApi.bookBulkCouriers(
        eligible.map((o) => o.id),
        courierName,
      );
      const timeString = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const successMap = new Map(
        bulkRes.results
          .filter((r) => r.success && r.trackingCode)
          .map((r) => [r.orderId, r.trackingCode as string]),
      );

      if (successMap.size > 0) {
        const updated = orders.map((o) => {
          const tracking = successMap.get(o.id);
          if (tracking) {
            return {
              ...o,
              stage: 'BOOKED' as WmsStage,
              trackingNumber: tracking,
              bookedAt: timeString,
            };
          }
          return o;
        });
        saveOrders(updated);
      }

      if (bulkRes.failed === 0) {
        playAudio('success');
        showToast(`Bulk booked ${bulkRes.succeeded} parcel(s) to ${courierName}!`);
      } else {
        const firstErr = bulkRes.results.find((r) => !r.success)?.error;
        playAudio(bulkRes.succeeded > 0 ? 'success' : 'error');
        showToast(
          `${courierName} bulk booking: ${bulkRes.succeeded} succeeded, ${bulkRes.failed} failed${firstErr ? ` (${firstErr})` : ''}.`,
        );
      }
    } catch (err: any) {
      playAudio('error');
      showToast(`Bulk ${courierName} booking failed: ${err?.message || 'Courier API error'}`);
    }
  };

  // Step 4: Courier Handover & Manifest Dispatch
  const handoverToCourier = async (courierName: string, riderName: string) => {
    const bookedForCourier = orders.filter((o) => o.stage === 'BOOKED' && o.courier === courierName);
    if (bookedForCourier.length === 0) {
      showToast(`No booked parcels waiting for ${courierName} driver handover!`);
      return;
    }

    const ids = bookedForCourier.map((o) => o.id);
    const ok = await wmsApi.handoverToCourier(ids).catch(() => false);
    if (!ok) {
      playAudio('error');
      showToast(`Handover to ${courierName} failed to sync with server. Please retry.`);
      return;
    }

    const timeString = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const updated = orders.map((o) =>
      o.stage === 'BOOKED' && o.courier === courierName
        ? {
            ...o,
            stage: 'DISPATCHED' as WmsStage,
            dispatchedAt: timeString,
          }
        : o,
    );

    saveOrders(updated);
    playAudio('print');
    showToast(
      `Dispatched ${bookedForCourier.length} parcel(s) to ${courierName} rider (${riderName})! Manifest logged.`,
    );
  };

  // Station and Operator Management
  const updateStation = (stationName: string, zone: string) => {
    const next = { ...station, stationName, zone };
    setStation(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_STATION, JSON.stringify(next));
    }
    showToast(`Workstation updated to: ${stationName}`);
  };

  const switchOperator = (
    operatorName: string,
    operatorId: string,
    extra?: Partial<ActiveWorkerSession>,
  ) => {
    const next = {
      ...station,
      operatorName,
      operatorId,
      stationName: extra?.assignedStation || station.stationName,
      zone: extra?.assignedZone || station.zone,
      shift: extra?.shift || station.shift,
    };
    setStation(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_STATION, JSON.stringify(next));
      const nextWorker: ActiveWorkerSession = {
        id: extra?.id || operatorId,
        staffCode: extra?.staffCode || operatorId,
        name: operatorName,
        email: extra?.email || activeWorker?.email || `${operatorId.toLowerCase()}@fulfillio.online`,
        phone: extra?.phone || activeWorker?.phone || '',
        role: extra?.role || 'WAREHOUSE_OPERATOR',
        designation: extra?.designation || 'Warehouse Operator',
        department: extra?.department || 'Warehouse Operations',
        shift: extra?.shift || next.shift,
        assignedStation: extra?.assignedStation || next.stationName,
        assignedZone: extra?.assignedZone || next.zone,
        assignedBins: Array.isArray(extra?.assignedBins)
          ? extra.assignedBins
          : activeWorker?.assignedBins || [],
        authenticatedAt: new Date().toISOString(),
      };
      setActiveWorker(nextWorker);
      setActiveWorkerSession(nextWorker);
    }
    showToast(`Operator switched: ${operatorName} (${operatorId})`);
  };

  const counts = {
    readyToPick: orders.filter((o) => o.stage === 'READY_TO_PICK').length,
    picked: orders.filter((o) => o.stage === 'PICKED').length,
    packed: orders.filter((o) => o.stage === 'PACKED').length,
    booked: orders.filter((o) => o.stage === 'BOOKED').length,
    dispatched: orders.filter((o) => o.stage === 'DISPATCHED').length,
  };

  return (
    <WmsContext.Provider
      value={{
        orders,
        station,
        activeWorker,
        audioEnabled,
        loading,
        toggleAudio,
        playAudio,
        toastMessage,
        showToast,
        activePrintOrder,
        setActivePrintOrder,
        refreshOrders,
        markPicked,
        markBatchPicked,
        packAndPrintOrder,
        bookCourier,
        bookAllByCourier,
        handoverToCourier,
        updateStation,
        switchOperator,
        counts,
      }}
    >
      {children}
    </WmsContext.Provider>
  );
}

export function useWms() {
  const context = useContext(WmsContext);
  if (!context) {
    throw new Error('useWms must be used within a WmsProvider');
  }
  return context;
}
