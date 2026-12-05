'use client';

import React, { useState, useEffect } from 'react';
import { X, Check, Warehouse, User, Lock, AlertCircle } from 'lucide-react';
import { useWms } from '../WmsContext';
import { staffApi, getCachedStaffDirectory } from '@/lib/api/staffApi';
import { authenticateWorkerPin } from '@/lib/warehouseSync';
import type { StaffProfileDto } from '@fulfillio/contracts';

interface StationSwitchModalProps {
  onClose: () => void;
}

const AVAILABLE_STATIONS = [
  { id: 'PACK-01', name: 'Pack Station 01 (Central Hub)', zone: 'Zone A (Apparel & Footwear)' },
  { id: 'PACK-02', name: 'Pack Station 02 (Bulk & Boxes)', zone: 'Zone B (Large Parcel & Fragile)' },
  { id: 'PICK-RUNNER-01', name: 'Pick Runner Cart #1', zone: 'Zone A (Racks 01 - 10)' },
  { id: 'DISPATCH-DOCK', name: 'Courier Handover Bay 01', zone: 'Outbound Loading Dock' },
];

export function StationSwitchModal({ onClose }: StationSwitchModalProps) {
  const { station, activeWorker, updateStation, switchOperator } = useWms();
  const [staffOptions, setStaffOptions] = useState<StaffProfileDto[]>(() =>
    getCachedStaffDirectory().filter((s) => s.isActive !== false)
  );
  const [selectedStationId, setSelectedStationId] = useState(
    AVAILABLE_STATIONS.find((s) => s.name === station.stationName)?.id || station.stationId
  );
  const [selectedStaffId, setSelectedStaffId] = useState(
    activeWorker?.id ||
      staffOptions.find((s) => s.staffCode === station.operatorId)?.id ||
      staffOptions[0]?.id ||
      ''
  );
  const [badgeScanInput, setBadgeScanInput] = useState('');
  const [workerPin, setWorkerPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  useEffect(() => {
    staffApi
      .listStaff({ status: 'ACTIVE' })
      .then((list) => {
        const active = list.filter((s) => s.isActive !== false);
        if (active.length > 0) setStaffOptions(active);
      })
      .catch(() => {});
  }, []);

  const targetStaffSelected = staffOptions.find(
    (s) => s.id === selectedStaffId || s.staffCode === selectedStaffId
  );
  const isSwitchingOperator = Boolean(
    targetStaffSelected &&
      activeWorker &&
      targetStaffSelected.id !== activeWorker.id &&
      targetStaffSelected.staffCode !== activeWorker.staffCode
  );

  const handleSave = async () => {
    setPinError(null);
    const targetStation = AVAILABLE_STATIONS.find((s) => s.id === selectedStationId);
    const targetStaff = targetStaffSelected;

    if (isSwitchingOperator && targetStaff) {
      const cleanPin = workerPin.trim();
      if (!cleanPin) {
        setPinError(`Enter ${targetStaff.name}'s Worker PIN to switch operator.`);
        return;
      }
      setIsVerifying(true);
      const authRes = await authenticateWorkerPin(targetStaff.staffCode || targetStaff.email, cleanPin);
      setIsVerifying(false);
      if (!authRes.ok || !authRes.session) {
        setPinError(authRes.error || 'Invalid Worker PIN. Operator switch blocked.');
        return;
      }

      if (targetStation) {
        updateStation(targetStation.name, targetStation.zone);
      }
      switchOperator(authRes.session.name, authRes.session.staffCode, {
        ...authRes.session,
        assignedStation: targetStation?.name || authRes.session.assignedStation || station.stationName,
        assignedZone: targetStation?.zone || authRes.session.assignedZone || station.zone,
        assignedBins: authRes.session.assignedBins || targetStaff.assignedBins || [],
      });
      onClose();
      return;
    }

    if (targetStation) {
      updateStation(targetStation.name, targetStation.zone);
    }
    if (targetStaff) {
      switchOperator(targetStaff.name, targetStaff.staffCode, {
        id: targetStaff.id,
        staffCode: targetStaff.staffCode,
        name: targetStaff.name,
        email: targetStaff.email,
        phone: targetStaff.phone || '',
        role: targetStaff.role,
        designation: targetStaff.designation || 'Warehouse Operator',
        department: targetStaff.department || 'Warehouse Operations',
        shift: targetStaff.shift || 'Morning (08:00 - 16:00)',
        assignedStation: targetStation?.name || targetStaff.assignedStation || station.stationName,
        assignedZone: targetStation?.zone || targetStaff.assignedZone || station.zone,
        assignedBins: targetStaff.assignedBins || activeWorker?.assignedBins || [],
      });
    }
    onClose();
  };

  const handleBadgeScan = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && badgeScanInput.trim()) {
      const scanned = badgeScanInput.trim().toUpperCase();
      const match = staffOptions.find(
        (o) =>
          o.staffCode.toUpperCase() === scanned ||
          o.email.toUpperCase() === scanned ||
          o.name.toLowerCase().includes(scanned.toLowerCase())
      );
      if (match) {
        setSelectedStaffId(match.id);
        setBadgeScanInput('');
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 bg-slate-50 dark:bg-navy-950 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-600 dark:text-orange-400">
              <Warehouse className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-navy-900 dark:text-slate-100">
                Workstation &amp; Staff Switch
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Select active station or switch active staff profile from roster
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-navy-800 text-slate-500 dark:text-slate-400 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto">
          {/* Badge Barcode Scanner Input */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
              <span>Quick Staff Code Scan</span>
              <span className="text-[10px] text-orange-600 dark:text-orange-400 font-mono">
                USB/HID Ready
              </span>
            </label>
            <input
              type="text"
              placeholder="Scan badge barcode or type Staff Code (e.g. STF-001)..."
              value={badgeScanInput}
              onChange={(e) => setBadgeScanInput(e.target.value)}
              onKeyDown={handleBadgeScan}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 rounded-xl text-xs text-navy-900 dark:text-slate-100 focus:outline-none focus:border-orange-500 font-mono"
            />
          </div>

          {/* Station Selection */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
              Select Workstation:
            </label>
            <div className="grid grid-cols-1 gap-2">
              {AVAILABLE_STATIONS.map((st) => (
                <div
                  key={st.id}
                  onClick={() => setSelectedStationId(st.id)}
                  className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                    selectedStationId === st.id
                      ? 'bg-orange-500/10 border-orange-500/60 text-navy-900 dark:text-white'
                      : 'bg-slate-50 dark:bg-navy-950 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-orange-500/30'
                  }`}
                >
                  <div>
                    <span className="font-bold text-xs block">{st.name}</span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">{st.zone}</span>
                  </div>
                  {selectedStationId === st.id && (
                    <Check className="h-4 w-4 text-orange-600 dark:text-orange-400" />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Operator Selection (Live from Admin Staff Roster) */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
              Active Staff Member ({staffOptions.length} active):
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {staffOptions.map((op) => (
                <div
                  key={op.id}
                  onClick={() => setSelectedStaffId(op.id)}
                  className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                    selectedStaffId === op.id
                      ? 'bg-orange-500/10 border-orange-500/60 text-navy-900 dark:text-white'
                      : 'bg-slate-50 dark:bg-navy-950 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:border-orange-500/30'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <User className="h-3.5 w-3.5 text-orange-500 shrink-0" />
                    <div className="min-w-0">
                      <span className="font-bold text-xs block text-navy-900 dark:text-slate-100 truncate">
                        {op.name}
                      </span>
                      <span className="text-[10px] font-mono text-orange-600 dark:text-orange-400 block truncate">
                        {op.staffCode} · {op.designation || 'Operator'}
                      </span>
                    </div>
                  </div>
                  {selectedStaffId === op.id && (
                    <Check className="h-4 w-4 text-orange-600 dark:text-orange-400 shrink-0" />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Worker PIN Verification when switching to another staff member */}
          {isSwitchingOperator && targetStaffSelected && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
              <label className="text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" />
                <span>Verify Worker PIN for {targetStaffSelected.name} ({targetStaffSelected.staffCode})</span>
              </label>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="Enter 4–6 digit Worker PIN"
                value={workerPin}
                onChange={(e) => {
                  setWorkerPin(e.target.value);
                  if (pinError) setPinError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSave();
                }}
                className="w-full px-3 py-2 bg-white dark:bg-navy-950 border border-amber-500/40 rounded-xl text-xs text-navy-900 dark:text-slate-100 focus:outline-none focus:border-orange-500 font-mono tracking-widest"
              />
              {pinError && (
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{pinError}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 dark:bg-navy-950 border-t border-slate-200 dark:border-white/10 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-navy-800 hover:bg-slate-300 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isVerifying}
            onClick={handleSave}
            className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-md active:scale-95 flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="h-4 w-4" />
            <span>{isVerifying ? 'Verifying PIN...' : 'Apply Changes'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
