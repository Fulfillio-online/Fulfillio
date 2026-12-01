'use client';

import React, { useState, useEffect } from 'react';
import { Eye, EyeOff, KeyRound, Save, UserPlus } from 'lucide-react';
import { Modal } from '@/components/admin/AdminModal';
import type { CreateStaffDto, StaffProfileDto, UpdateStaffDto, UserRole } from '@fulfillio/contracts';

interface StaffFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingStaff: StaffProfileDto | null;
  onSubmit: (payload: CreateStaffDto | UpdateStaffDto, editingId?: string) => Promise<void>;
}

const DESIGNATION_OPTIONS = [
  'Floor Supervisor',
  'Senior Picker',
  'Picker',
  'Packing Specialist',
  'Packer',
  'Dispatch Officer',
  'Courier Coordinator',
  'Warehouse Operator',
];

const DEPARTMENT_OPTIONS = [
  'Warehouse Operations',
  'Picking & Packing',
  'Dispatch & Courier',
  'Inbound & Receiving',
  'Returns & QC',
];

const SHIFT_OPTIONS = [
  'Morning (08:00 - 16:00)',
  'Evening (16:00 - 00:00)',
  'Night (00:00 - 08:00)',
  'Full Day (09:00 - 18:00)',
];

const STATION_OPTIONS = [
  'Pack Station 01 (Central Hub)',
  'Pack Station 02 (Bulk & Boxes)',
  'Pick Runner Cart #1',
  'Pick Runner Cart #2',
  'Courier Handover Bay 01',
  'Inbound Receiving Dock',
];

const ZONE_OPTIONS = ['All Zones', 'Zone A', 'Zone B', 'Zone C', 'Dispatch Bay'];

export function StaffFormModal({
  isOpen,
  onClose,
  editingStaff,
  onSubmit,
}: StaffFormModalProps) {
  const isEdit = Boolean(editingStaff);

  const [name, setName] = useState('');
  const [staffCode, setStaffCode] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [workerPin, setWorkerPin] = useState('');
  const [role, setRole] = useState<UserRole>('WAREHOUSE_OPERATOR' as UserRole);
  const [designation, setDesignation] = useState('Warehouse Operator');
  const [department, setDepartment] = useState('Warehouse Operations');
  const [shift, setShift] = useState('Morning (08:00 - 16:00)');
  const [assignedStation, setAssignedStation] = useState('Pack Station 01 (Central Hub)');
  const [assignedZone, setAssignedZone] = useState('All Zones');
  const [isActive, setIsActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setPassword('');
    setShowPassword(false);

    if (editingStaff) {
      setName(editingStaff.name || '');
      setStaffCode(editingStaff.staffCode || '');
      setEmail(editingStaff.email || '');
      setPhone(editingStaff.phone || '');
      setWorkerPin(editingStaff.workerPin || '');
      setRole((editingStaff.role as UserRole) || ('WAREHOUSE_OPERATOR' as UserRole));
      setDesignation(editingStaff.designation || 'Warehouse Operator');
      setDepartment(editingStaff.department || 'Warehouse Operations');
      setShift(editingStaff.shift || 'Morning (08:00 - 16:00)');
      setAssignedStation(editingStaff.assignedStation || 'Pack Station 01 (Central Hub)');
      setAssignedZone(editingStaff.assignedZone || 'All Zones');
      setIsActive(editingStaff.isActive !== false);
      setNotes(editingStaff.notes || '');
    } else {
      setName('');
      setStaffCode('');
      setEmail('');
      setPhone('');
      setWorkerPin('');
      setRole('WAREHOUSE_OPERATOR' as UserRole);
      setDesignation('Warehouse Operator');
      setDepartment('Warehouse Operations');
      setShift('Morning (08:00 - 16:00)');
      setAssignedStation('Pack Station 01 (Central Hub)');
      setAssignedZone('All Zones');
      setIsActive(true);
      setNotes('');
    }
  }, [isOpen, editingStaff]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Staff full name is required.');
      return;
    }
    if (!email.trim()) {
      setError('Staff email address is required.');
      return;
    }
    if (!isEdit && password.trim().length < 4) {
      setError('Password must be at least 4 characters.');
      return;
    }
    if (isEdit && password.trim().length > 0 && password.trim().length < 4) {
      setError('New password must be at least 4 characters.');
      return;
    }

    setSaving(true);
    try {
      if (isEdit && editingStaff) {
        const updatePayload: UpdateStaffDto = {
          name: name.trim(),
          staffCode: staffCode.trim().toUpperCase() || undefined,
          email: email.trim().toLowerCase(),
          phone: phone.trim() || null,
          workerPin: workerPin.trim() || null,
          role,
          designation,
          department,
          shift,
          assignedStation,
          assignedZone,
          isActive,
          notes: notes.trim() || null,
          ...(password.trim() ? { password: password.trim() } : {}),
        };
        await onSubmit(updatePayload, editingStaff.id);
      } else {
        const createPayload: CreateStaffDto = {
          name: name.trim(),
          staffCode: staffCode.trim().toUpperCase() || undefined,
          email: email.trim().toLowerCase(),
          phone: phone.trim() || undefined,
          password: password.trim(),
          workerPin: workerPin.trim() || undefined,
          role,
          designation,
          department,
          shift,
          assignedStation,
          assignedZone,
          isActive,
          notes: notes.trim() || undefined,
        };
        await onSubmit(createPayload);
      }
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save staff profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? `Edit Staff Profile · ${editingStaff?.staffCode}` : 'Add Warehouse Staff Member'}
      subtitle={
        isEdit
          ? 'Update profile details, station assignment, shift schedule, or login credentials.'
          : 'Create a staff account with Worker Portal access for order pipeline execution.'
      }
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 font-semibold">
            {error}
          </div>
        )}

        {/* Row 1: Name & Staff Code */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Md. Rafiqul Islam"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Staff Code
            </label>
            <input
              type="text"
              value={staffCode}
              onChange={(e) => setStaffCode(e.target.value.toUpperCase())}
              placeholder="Auto (STF-005)"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white font-mono focus:outline-none focus:border-orange-500"
            />
          </div>
        </div>

        {/* Row 2: Email & Phone */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Login Email *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="staff@fulfillio.online"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Phone Number
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="017XX-XXXXXX"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white tabular-nums focus:outline-none focus:border-orange-500"
            />
          </div>
        </div>

        {/* Row 3: Password & 4-Digit PIN */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200 dark:border-white/10">
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              {isEdit ? 'Reset Password (optional)' : 'Portal Password *'}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required={!isEdit}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isEdit ? 'Leave blank to keep unchanged' : 'Min 4 characters'}
                className="w-full pl-3 pr-9 py-2 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white font-mono focus:outline-none focus:border-orange-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Toggle password visibility"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-1">
              <KeyRound className="w-3.5 h-3.5 text-orange-500" />
              <span>Station Quick PIN (4-digit)</span>
            </label>
            <input
              type="text"
              maxLength={6}
              value={workerPin}
              onChange={(e) => setWorkerPin(e.target.value.replace(/\D/g, ''))}
              placeholder="e.g. 1234"
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white font-mono focus:outline-none focus:border-orange-500"
            />
          </div>
        </div>

        {/* Row 4: Role, Designation, Department */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              System Role
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white font-semibold focus:outline-none focus:border-orange-500 cursor-pointer"
            >
              <option value="WAREHOUSE_OPERATOR">Warehouse Operator</option>
              <option value="COURIER_AGENT">Courier / Dispatch Agent</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Designation
            </label>
            <select
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white font-semibold focus:outline-none focus:border-orange-500 cursor-pointer"
            >
              {DESIGNATION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Department
            </label>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white font-semibold focus:outline-none focus:border-orange-500 cursor-pointer"
            >
              {DEPARTMENT_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 5: Shift, Station, Zone */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Shift Schedule
            </label>
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white font-semibold focus:outline-none focus:border-orange-500 cursor-pointer"
            >
              {SHIFT_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Assigned Station
            </label>
            <select
              value={assignedStation}
              onChange={(e) => setAssignedStation(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white font-semibold focus:outline-none focus:border-orange-500 cursor-pointer"
            >
              {STATION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Warehouse Zone
            </label>
            <select
              value={assignedZone}
              onChange={(e) => setAssignedZone(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white font-semibold focus:outline-none focus:border-orange-500 cursor-pointer"
            >
              {ZONE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 6: Notes & Status */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Notes / Responsibilities
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes on duties, permissions, or shift handoff..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white focus:outline-none focus:border-orange-500 resize-none"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Account Status
            </label>
            <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500 cursor-pointer"
              />
              <div>
                <span className="font-bold text-navy-900 dark:text-white block leading-tight">
                  {isActive ? 'Active on Roster' : 'Suspended'}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isActive ? 'Can log in & handle orders' : 'Worker portal login blocked'}
                </span>
              </div>
            </label>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 font-semibold transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold flex items-center gap-2 shadow-md shadow-orange-600/20 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
          >
            {isEdit ? <Save className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
            <span>{saving ? 'Saving...' : isEdit ? 'Save Profile Changes' : 'Create Staff Account'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}
