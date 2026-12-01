'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit2,
  Eye,
  Layers,
  MoreVertical,
  Phone,
  RotateCcw,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Warehouse,
} from 'lucide-react';
import { SearchInput } from '@/components/ui';
import { staffApi, getCachedStaffDirectory, setCachedStaffDirectory } from '@/lib/api/staffApi';
import type { CreateStaffDto, StaffProfileDto, UpdateStaffDto } from '@fulfillio/contracts';
import { StaffFormModal } from './StaffFormModal';
import { StaffDetailModal } from './StaffDetailModal';

export function StaffDirectoryManager() {
  const [staffList, setStaffList] = useState<StaffProfileDto[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED'>('ALL');
  const [shiftFilter, setShiftFilter] = useState<string>('ALL');
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');

  // Selection & Bulk Actions
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState<string>('');

  // Pagination
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Modals & Menus
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffProfileDto | null>(null);
  const [detailStaff, setDetailStaff] = useState<StaffProfileDto | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [expandedMobileId, setExpandedMobileId] = useState<string | null>(null);

  // Portaled dropdown menu state
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const portalRef = useRef<HTMLDivElement>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast((prev) => (prev?.message === message ? null : prev)), 4000);
  };

  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const items = await staffApi.listStaff();
      setStaffList(items);
    } catch {
      setStaffList(getCachedStaffDirectory());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaff();
    const handleSync = () => {
      loadStaff();
    };
    window.addEventListener('fulfillio-warehouse-sync', handleSync);
    return () => window.removeEventListener('fulfillio-warehouse-sync', handleSync);
  }, [loadStaff]);

  useEffect(() => {
    setCurrentPage(1);
    setSelectedIds([]);
  }, [searchQuery, statusFilter, shiftFilter, departmentFilter, pageSize]);

  // Close floating portal menu on outside click / scroll / escape
  useEffect(() => {
    if (!openMenuId) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (portalRef.current && !portalRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    const handleScrollResize = () => setOpenMenuId(null);

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScrollResize, true);
    window.addEventListener('resize', handleScrollResize);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScrollResize, true);
      window.removeEventListener('resize', handleScrollResize);
    };
  }, [openMenuId]);

  const handleToggleMenu = (id: string, e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (openMenuId === id) {
      setOpenMenuId(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuHeight = 220;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUpward = spaceBelow < menuHeight && spaceAbove >= spaceBelow;
    const rawTop = openUpward ? rect.top - menuHeight - 6 : rect.bottom + 6;
    const clampedTop = Math.max(10, Math.min(rawTop, window.innerHeight - menuHeight - 10));

    setMenuStyle({
      position: 'fixed',
      top: clampedTop,
      right: Math.max(10, window.innerWidth - rect.right),
      maxHeight: 'calc(100vh - 20px)',
      overflowY: 'auto',
      zIndex: 9999,
    });
    setOpenMenuId(id);
  };

  // Filtered staff
  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return staffList.filter((s) => {
      if (statusFilter === 'ACTIVE' && !s.isActive) return false;
      if (statusFilter === 'SUSPENDED' && s.isActive) return false;
      if (shiftFilter !== 'ALL' && !(s.shift || '').toLowerCase().includes(shiftFilter.toLowerCase())) {
        return false;
      }
      if (departmentFilter !== 'ALL' && (s.department || '') !== departmentFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.staffCode.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        (s.designation || '').toLowerCase().includes(q) ||
        (s.assignedStation || '').toLowerCase().includes(q)
      );
    });
  }, [staffList, searchQuery, statusFilter, shiftFilter, departmentFilter]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    staffList.forEach((s) => {
      if (s.department) set.add(s.department);
    });
    return Array.from(set).sort();
  }, [staffList]);

  // KPI metrics
  const kpis = useMemo(() => {
    const total = staffList.length;
    const active = staffList.filter((s) => s.isActive).length;
    const assignedActive = staffList.reduce((sum, s) => sum + (s.stats?.assignedActive || 0), 0);
    const totalHandled = staffList.reduce((sum, s) => sum + (s.stats?.totalHandled || 0), 0);
    return { total, active, assignedActive, totalHandled };
  }, [staffList]);

  // Pagination
  const totalItems = filteredStaff.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedStaff = filteredStaff.slice(startIndex, startIndex + pageSize);

  const allVisibleSelected =
    paginatedStaff.length > 0 && paginatedStaff.every((s) => selectedIds.includes(s.id));

  const toggleSelectAll = () => {
    setSelectedIds(allVisibleSelected ? [] : paginatedStaff.map((s) => s.id));
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSaveStaff = async (payload: CreateStaffDto | UpdateStaffDto, editingId?: string) => {
    try {
      if (editingId) {
        const updated = await staffApi.updateStaff(editingId, payload as UpdateStaffDto);
        setStaffList((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        showToast(`Updated profile for ${updated.name} (${updated.staffCode}).`);
      } else {
        const created = await staffApi.createStaff(payload as CreateStaffDto);
        setStaffList((prev) => [...prev, created]);
        showToast(`Created staff account: ${created.name} (${created.staffCode}).`);
      }
    } catch (err: any) {
      // Offline demo fallback if backend is unreachable (status 0)
      if (err?.status === 0) {
        if (editingId) {
          const updatedList = staffList.map((s) =>
            s.id === editingId
              ? {
                  ...s,
                  ...(payload as UpdateStaffDto),
                  updatedAt: new Date().toISOString(),
                }
              : s
          );
          setStaffList(updatedList);
          setCachedStaffDirectory(updatedList);
          showToast('Staff profile updated (local cache).');
          return;
        }
        const createDto = payload as CreateStaffDto;
        const nextNum = staffList.length + 1;
        const localStaff: StaffProfileDto = {
          id: `stf-local-${Date.now()}`,
          staffCode: createDto.staffCode || `STF-${String(nextNum).padStart(3, '0')}`,
          name: createDto.name,
          email: createDto.email,
          phone: createDto.phone || null,
          role: createDto.role || ('WAREHOUSE_OPERATOR' as any),
          designation: createDto.designation || 'Warehouse Operator',
          department: createDto.department || 'Warehouse Operations',
          shift: createDto.shift || 'Morning (08:00 - 16:00)',
          assignedStation: createDto.assignedStation || 'Pack Station 01',
          assignedZone: createDto.assignedZone || 'All Zones',
          assignedBins: Array.isArray(createDto.assignedBins) ? createDto.assignedBins : [],
          workerPin: createDto.workerPin || null,
          isActive: createDto.isActive !== false,
          notes: createDto.notes || null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          stats: { assignedActive: 0, pickedCount: 0, packedCount: 0, dispatchedCount: 0, totalHandled: 0 },
        };
        const nextList = [...staffList, localStaff];
        setStaffList(nextList);
        setCachedStaffDirectory(nextList);
        showToast(`Created staff profile: ${localStaff.name} (${localStaff.staffCode}).`);
        return;
      }
      throw err;
    }
  };

  const handleToggleStatus = async (staff: StaffProfileDto) => {
    setOpenMenuId(null);
    const nextActive = !staff.isActive;
    try {
      const updated = await staffApi.toggleStaffStatus(staff.id, nextActive);
      setStaffList((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      showToast(
        nextActive
          ? `${staff.name} (${staff.staffCode}) activated on roster.`
          : `${staff.name} (${staff.staffCode}) suspended.`
      );
    } catch {
      const nextList = staffList.map((s) =>
        s.id === staff.id ? { ...s, isActive: nextActive } : s
      );
      setStaffList(nextList);
      setCachedStaffDirectory(nextList);
      showToast(
        nextActive
          ? `${staff.name} activated.`
          : `${staff.name} suspended.`
      );
    }
  };

  const handleDeleteStaff = async (staff: StaffProfileDto) => {
    setOpenMenuId(null);
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `Delete staff profile "${staff.name} (${staff.staffCode})"? Assigned orders will be safely unassigned while past audit history is preserved.`
      )
    ) {
      return;
    }
    try {
      await staffApi.deleteStaff(staff.id);
      setStaffList((prev) => prev.filter((s) => s.id !== staff.id));
      showToast(`Deleted staff profile ${staff.name} (${staff.staffCode}).`);
    } catch {
      const nextList = staffList.filter((s) => s.id !== staff.id);
      setStaffList(nextList);
      setCachedStaffDirectory(nextList);
      showToast(`Removed staff profile ${staff.name}.`);
    }
  };

  const handleApplyBulkAction = async () => {
    if (!bulkAction || selectedIds.length === 0) return;
    const targetActive = bulkAction === 'ACTIVATE';
    await Promise.all(
      selectedIds.map((id) =>
        staffApi.toggleStaffStatus(id, targetActive).catch(() => null)
      )
    );
    const nextList = staffList.map((s) =>
      selectedIds.includes(s.id) ? { ...s, isActive: targetActive } : s
    );
    setStaffList(nextList);
    setCachedStaffDirectory(nextList);
    showToast(
      `${selectedIds.length} staff account(s) ${targetActive ? 'activated' : 'suspended'}.`
    );
    setSelectedIds([]);
    setBulkAction('');
  };

  const activeMenuStaff = openMenuId ? staffList.find((s) => s.id === openMenuId) || null : null;
  const hasActiveFilters = Boolean(
    searchQuery || statusFilter !== 'ALL' || shiftFilter !== 'ALL' || departmentFilter !== 'ALL'
  );

  return (
    <div className="space-y-6">
      {/* Toast */}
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white">
            Staff Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Manage warehouse staff profiles, Worker Portal access, shift stations, and monitor order assignments &amp; fulfillment output.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/admin/orders"
            className="px-3.5 py-2 rounded-xl bg-white dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 flex items-center gap-2 shadow-2xs transition-colors"
          >
            <Layers className="h-4 w-4 text-orange-600 dark:text-orange-400" />
            <span>Assign in Order Pipeline</span>
          </Link>

          <button
            type="button"
            onClick={() => {
              setEditingStaff(null);
              setIsFormOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold flex items-center gap-2 shadow-md shadow-orange-600/25 active:scale-95 transition-all cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            <span>Add New Staff</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Total Staff Roster
            </span>
            <div className="h-8 w-8 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-navy-900 dark:text-white mt-2 tabular-nums">
            {kpis.total}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Registered warehouse operators
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Active Staff
            </span>
            <div className="h-8 w-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2 tabular-nums">
            {kpis.active}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {kpis.total - kpis.active} suspended / inactive
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Assigned Active Orders
            </span>
            <div className="h-8 w-8 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Boxes className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-navy-900 dark:text-white mt-2 tabular-nums">
            {kpis.assignedActive}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Orders currently assigned to staff
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200/80 dark:border-white/10 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Pipeline Actions Handled
            </span>
            <div className="h-8 w-8 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-navy-900 dark:text-white mt-2 tabular-nums">
            {kpis.totalHandled}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Total picks, packs &amp; dispatches logged
          </p>
        </div>
      </div>

      {/* Filters & Bulk Actions Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/90 dark:bg-navy-900/90 p-3 sm:p-4 shadow-sm space-y-3">
        <div className="w-full">
          <SearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            onClear={() => setSearchQuery('')}
            placeholder="Search by Staff Name, Code (STF-001), Email, Phone, Designation or Station..."
            className="w-full text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-white/5">
          {/* Bulk Actions */}
          <select
            value={bulkAction}
            onChange={(e) => setBulkAction(e.target.value)}
            aria-label="Bulk Actions"
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 focus:outline-none focus:border-orange-500 cursor-pointer"
          >
            <option value="">Bulk Actions</option>
            <option value="ACTIVATE">Activate Selected</option>
            <option value="SUSPEND">Suspend Selected</option>
          </select>

          <button
            type="button"
            onClick={handleApplyBulkAction}
            disabled={!bulkAction || selectedIds.length === 0}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
              bulkAction && selectedIds.length > 0
                ? 'bg-orange-600 hover:bg-orange-500 text-white border-orange-600 shadow-sm cursor-pointer active:scale-95'
                : 'bg-slate-100 dark:bg-navy-800 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-white/10 cursor-not-allowed opacity-60'
            }`}
          >
            Apply
          </button>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            aria-label="Filter by Status"
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 focus:outline-none focus:border-orange-500 cursor-pointer"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="SUSPENDED">Suspended Only</option>
          </select>

          {/* Shift Filter */}
          <select
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value)}
            aria-label="Filter by Shift"
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 focus:outline-none focus:border-orange-500 cursor-pointer"
          >
            <option value="ALL">All Shifts</option>
            <option value="Morning">Morning Shift</option>
            <option value="Evening">Evening Shift</option>
            <option value="Night">Night Shift</option>
          </select>

          {/* Department Filter */}
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            aria-label="Filter by Department"
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 focus:outline-none focus:border-orange-500 cursor-pointer"
          >
            <option value="ALL">All Departments</option>
            {departments.map((dep) => (
              <option key={dep} value={dep}>
                {dep}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
                setShiftFilter('ALL');
                setDepartmentFilter('ALL');
              }}
              className="px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Staff Directory Table Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 overflow-hidden shadow-lg">
        {/* Sub-header */}
        <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50/80 dark:bg-navy-950/80 border-b border-slate-200 dark:border-white/10 text-xs text-slate-600 dark:text-slate-300">
          <span className="text-slate-500 dark:text-slate-400 font-medium">
            {selectedIds.length > 0
              ? `${selectedIds.length} staff member(s) selected`
              : `${totalItems} staff profile(s) found`}
          </span>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 dark:text-slate-400 font-medium">Show</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              aria-label="Rows per page"
              className="px-2 py-1 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 text-xs font-semibold text-navy-800 dark:text-slate-100 cursor-pointer"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span className="text-slate-500 dark:text-slate-400 font-medium">rows</span>
          </div>
        </div>

        {/* Mobile Expandable Cards (< md) */}
        <div className="block md:hidden p-3 space-y-2.5">
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-400 animate-pulse">
              Loading staff directory...
            </div>
          ) : paginatedStaff.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No warehouse staff profiles match your search.
            </div>
          ) : (
            paginatedStaff.map((staff) => {
              const isExpanded = expandedMobileId === staff.id;
              return (
                <div
                  key={staff.id}
                  className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 overflow-hidden"
                >
                  <div
                    onClick={() => setExpandedMobileId(isExpanded ? null : staff.id)}
                    className="p-4 flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(staff.id)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleSelectRow(staff.id)}
                        className="h-4 w-4 rounded border-slate-300 text-orange-600 mt-1 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-navy-900 dark:text-white">
                            {staff.name}
                          </span>
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/25">
                            {staff.staffCode}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {staff.designation} · {staff.assignedStation}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span
                        className={`inline-flex items-center justify-center text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full border select-none ${
                          staff.isActive
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                        }`}
                      >
                        {staff.isActive ? 'Active' : 'Suspended'}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 transition-transform ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </div>
                  {isExpanded && (
                    <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-white/5 bg-slate-50/50 dark:bg-navy-950/50 space-y-3 text-xs">
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <span className="text-slate-400 block">Email</span>
                          <span className="font-semibold text-navy-900 dark:text-slate-100 break-all">
                            {staff.email}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Shift</span>
                          <span className="font-semibold text-navy-900 dark:text-slate-100">
                            {staff.shift}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Assigned Active</span>
                          <span className="font-bold text-orange-600 dark:text-orange-400">
                            {staff.stats?.assignedActive || 0} orders
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Total Handled</span>
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            {staff.stats?.totalHandled || 0} actions
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setDetailStaff(staff)}
                          className="px-3 py-1.5 rounded-lg bg-orange-600 text-white font-bold text-[11px] cursor-pointer"
                        >
                          View Orders &amp; History
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingStaff(staff);
                            setIsFormOpen(true);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-white dark:bg-navy-800 border border-slate-200 dark:border-white/10 text-navy-900 dark:text-white font-semibold text-[11px] cursor-pointer"
                        >
                          Edit Profile
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table (>= md) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 dark:bg-navy-950/80 text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wider font-bold border-b border-slate-200 dark:border-white/10">
              <tr>
                <th className="py-3 px-3.5 w-10">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select All Staff"
                    className="h-3.5 w-3.5 rounded border-slate-300 dark:border-white/15 text-orange-600 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-3.5">Staff Member</th>
                <th className="py-3 px-3.5">Designation &amp; Station</th>
                <th className="py-3 px-3.5">Shift &amp; Zone</th>
                <th className="py-3 px-3.5">Order Workload</th>
                <th className="py-3 px-3.5 text-center">Status</th>
                <th className="py-3 px-3.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400 animate-pulse">
                    Loading staff directory...
                  </td>
                </tr>
              ) : paginatedStaff.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-500 dark:text-slate-400">
                    No staff profiles match your active filters.
                  </td>
                </tr>
              ) : (
                paginatedStaff.map((staff) => (
                  <tr
                    key={staff.id}
                    className={`transition-colors ${
                      selectedIds.includes(staff.id)
                        ? 'bg-orange-50/60 dark:bg-orange-950/15'
                        : 'hover:bg-slate-50 dark:hover:bg-navy-800/40'
                    }`}
                  >
                    <td className="py-3.5 px-3.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(staff.id)}
                        onChange={() => toggleSelectRow(staff.id)}
                        aria-label={`Select ${staff.name}`}
                        className="h-3.5 w-3.5 rounded border-slate-300 dark:border-white/15 text-orange-600 cursor-pointer"
                      />
                    </td>

                    {/* Staff Member */}
                    <td className="py-3.5 px-3.5">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-600 dark:text-orange-400 flex items-center justify-center font-extrabold text-xs shrink-0">
                          {staff.name
                            .split(' ')
                            .map((w) => w[0])
                            .join('')
                            .slice(0, 2)
                            .toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setDetailStaff(staff)}
                              className="font-bold text-navy-900 dark:text-white hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer text-left truncate"
                            >
                              {staff.name}
                            </button>
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-navy-950 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10">
                              {staff.staffCode}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {staff.email}
                            {staff.phone && (
                              <span className="ml-2 inline-flex items-center gap-0.5 tabular-nums">
                                <Phone className="w-3 h-3 inline text-slate-400" /> {staff.phone}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Designation & Station */}
                    <td className="py-3.5 px-3.5">
                      <div className="font-bold text-navy-900 dark:text-slate-100">
                        {staff.designation || 'Warehouse Operator'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                        <Warehouse className="w-3 h-3 text-orange-500 shrink-0" />
                        <span className="truncate max-w-[180px]">
                          {staff.assignedStation || 'Unassigned Station'}
                        </span>
                      </div>
                    </td>

                    {/* Shift & Zone */}
                    <td className="py-3.5 px-3.5">
                      <div className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{staff.shift || 'Morning'}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {staff.department || 'Operations'} · {staff.assignedZone || 'All Zones'}
                      </div>
                      {staff.assignedBins && staff.assignedBins.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          {staff.assignedBins.slice(0, 4).map((bin) => (
                            <span
                              key={bin}
                              className="px-1.5 py-0.5 rounded bg-orange-500/10 text-orange-700 dark:text-orange-300 border border-orange-500/25 font-mono text-[10px] font-bold"
                            >
                              {bin}
                            </span>
                          ))}
                          {staff.assignedBins.length > 4 && (
                            <span className="text-[10px] font-semibold text-slate-400">
                              +{staff.assignedBins.length - 4}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Order Workload */}
                    <td className="py-3.5 px-3.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-orange-500/10 text-orange-700 dark:text-orange-300 border border-orange-500/25 font-mono font-bold text-[11px]">
                          {staff.stats?.assignedActive || 0} Assigned
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 font-mono font-bold text-[11px]">
                          {staff.stats?.totalHandled || 0} Handled
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 font-mono">
                        Pick: {staff.stats?.pickedCount || 0} · Pack: {staff.stats?.packedCount || 0} · Dispatch:{' '}
                        {staff.stats?.dispatchedCount || 0}
                      </div>
                    </td>

                    {/* Status (PURE INFORMATIVE TEXT BADGE — NEVER A BUTTON) */}
                    <td className="py-3.5 px-3.5 text-center">
                      <span
                        className={`inline-flex items-center justify-center text-[11px] uppercase font-bold tracking-wider px-2.5 py-1 rounded-full border select-none ${
                          staff.isActive
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                        }`}
                      >
                        {staff.isActive ? 'Active' : 'Suspended'}
                      </span>
                    </td>

                    {/* Actions (ONLY ONE 3-Dots Trigger) */}
                    <td className="py-3.5 px-3.5 text-center">
                      <div className="flex items-center justify-center">
                        <button
                          type="button"
                          onClick={(e) => handleToggleMenu(staff.id, e)}
                          className="p-2 rounded-xl text-slate-500 hover:text-navy-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors cursor-pointer"
                          aria-label={`Actions menu for ${staff.name}`}
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-slate-50/80 dark:bg-navy-950/80 border-t border-slate-200 dark:border-white/10 text-xs text-slate-600 dark:text-slate-300">
          <div>
            Showing{' '}
            <strong className="text-navy-900 dark:text-white font-mono">
              {totalItems > 0 ? startIndex + 1 : 0}
            </strong>{' '}
            to{' '}
            <strong className="text-navy-900 dark:text-white font-mono">
              {Math.min(startIndex + pageSize, totalItems)}
            </strong>{' '}
            of{' '}
            <strong className="text-navy-900 dark:text-white font-mono">{totalItems}</strong> staff
            members
          </div>

          <div className="flex items-center gap-2">
            <span className="font-medium">
              Page <strong className="text-navy-900 dark:text-white">{safePage}</strong> of{' '}
              <strong className="text-navy-900 dark:text-white">{totalPages}</strong>
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-navy-800 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-navy-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-navy-800 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Portaled Actions Dropdown */}
      {activeMenuStaff &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={portalRef}
            style={menuStyle}
            className="w-56 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-white/10 shadow-2xl py-1.5 text-left text-xs font-sans"
          >
            <button
              type="button"
              onClick={() => {
                setDetailStaff(activeMenuStaff);
                setOpenMenuId(null);
              }}
              className="w-full px-3.5 py-2 text-left text-navy-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-navy-800 flex items-center gap-2 font-semibold cursor-pointer"
            >
              <Eye className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
              <span>View Profile &amp; Orders</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingStaff(activeMenuStaff);
                setIsFormOpen(true);
                setOpenMenuId(null);
              }}
              className="w-full px-3.5 py-2 text-left text-navy-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-navy-800 flex items-center gap-2 font-semibold cursor-pointer"
            >
              <Edit2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Edit Profile &amp; Credentials</span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleStatus(activeMenuStaff)}
              className={`w-full px-3.5 py-2 text-left flex items-center gap-2 font-semibold cursor-pointer ${
                activeMenuStaff.isActive
                  ? 'text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                  : 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
              }`}
            >
              {activeMenuStaff.isActive ? (
                <>
                  <ShieldOff className="w-4 h-4 shrink-0" />
                  <span>Suspend Staff Access</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Activate Staff Access</span>
                </>
              )}
            </button>

            <div className="border-t border-slate-100 dark:border-white/10 my-1" />

            <button
              type="button"
              onClick={() => handleDeleteStaff(activeMenuStaff)}
              className="w-full px-3.5 py-2 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2 font-semibold cursor-pointer"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>Delete Staff Profile</span>
            </button>
          </div>,
          document.body
        )}

      {/* Create / Edit Modal */}
      <StaffFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingStaff(null);
        }}
        editingStaff={editingStaff}
        onSubmit={handleSaveStaff}
      />

      {/* Profile & Assigned/Handled Orders Modal */}
      <StaffDetailModal
        isOpen={Boolean(detailStaff)}
        onClose={() => setDetailStaff(null)}
        staff={detailStaff}
        onEdit={(s) => {
          setEditingStaff(s);
          setIsFormOpen(true);
        }}
        onOrderUnassigned={() => loadStaff()}
      />
    </div>
  );
}

export default StaffDirectoryManager;
