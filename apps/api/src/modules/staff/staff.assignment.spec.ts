import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { StaffService } from './staff.service';
import { OrderService } from '../orders/order.service';
import { OrderStatus, UserRole } from '@fulfillio/contracts';

describe('Staff Management & Order Staff Assignment / Handling Attribution', () => {
  it('creates staff profiles with auto-generated staffCode, enforces unique email, and toggles active status', async () => {
    const users: Array<Record<string, any>> = [];
    const mockStaffRepo: any = {
      findByEmail: async (email: string) => users.find((u) => u.email === email) || null,
      findByStaffCode: async (code: string) => users.find((u) => u.staffCode === code) || null,
      findById: async (id: string) => users.find((u) => u.id === id || u.staffCode === id) || null,
      generateNextStaffCode: async () => `STF-${String(users.length + 1).padStart(3, '0')}`,
      create: async (data: any) => {
        const created = {
          id: `user-${users.length + 1}`,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        users.push(created);
        return created;
      },
      update: async (id: string, data: any) => {
        const idx = users.findIndex((u) => u.id === id);
        users[idx] = { ...users[idx], ...data, updatedAt: new Date() };
        return users[idx];
      },
      getStaffWorkloadStats: async (ids: string[]) => {
        const map = new Map<string, any>();
        for (const id of ids) {
          map.set(id, {
            assignedActive: 2,
            pickedCount: 5,
            packedCount: 3,
            dispatchedCount: 1,
            totalHandled: 9,
          });
        }
        return map;
      },
      findMany: async () => users,
    };

    const staffService = new StaffService(mockStaffRepo);

    const created = await staffService.createStaff({
      name: 'Jasim Uddin',
      email: 'jasim@fulfillio.online',
      phone: '01711-000111',
      password: 'password123',
      designation: 'Senior Picker',
      department: 'Picking & Packing',
      shift: 'Morning (08:00 - 16:00)',
      assignedStation: 'Pack Station 01',
    });

    assert.equal(created.staffCode, 'STF-001');
    assert.equal(created.isActive, true);
    assert.equal(created.role, UserRole.WAREHOUSE_OPERATOR);

    await assert.rejects(
      () =>
        staffService.createStaff({
          name: 'Duplicate',
          email: 'jasim@fulfillio.online',
          password: 'password123',
        }),
      /already exists/,
    );

    const suspended = await staffService.toggleStaffStatus(created.id, false);
    assert.equal(suspended.isActive, false);
    assert.equal(suspended.stats?.assignedActive, 2);
  });

  it('assigns staff to orders, blocks suspended staff assignment, and stamps stage handler & activity log on status transitions', async () => {
    const staffMembers: Record<string, any> = {
      'staff-1': {
        id: 'staff-1',
        staffCode: 'STF-001',
        name: 'Jasim Uddin',
        email: 'jasim@fulfillio.online',
        role: UserRole.WAREHOUSE_OPERATOR,
        isActive: true,
      },
      'staff-2': {
        id: 'staff-2',
        staffCode: 'STF-002',
        name: 'Suspended Worker',
        email: 'suspended@fulfillio.online',
        role: UserRole.WAREHOUSE_OPERATOR,
        isActive: false,
      },
    };

    const orderStore: Record<string, any> = {
      'ORD-1001': {
        id: 'ORD-1001',
        merchantId: 'merch-1',
        status: OrderStatus.ALLOCATED,
        assignedStaffId: null,
        items: [],
      },
    };
    const activities: Array<Record<string, any>> = [];

    const mockOrderRepo: any = {
      findById: async (id: string) => orderStore[id] || null,
      findStaffByIdOrCode: async (id: string) =>
        Object.values(staffMembers).find((s) => s.id === id || s.staffCode === id) || null,
      assignStaffToOrder: async (orderId: string, staffId: string | null, assignedByName?: string) => {
        orderStore[orderId] = {
          ...orderStore[orderId],
          assignedStaffId: staffId,
          assignedAt: staffId ? new Date() : null,
          assignedByName: staffId ? assignedByName : null,
        };
        return orderStore[orderId];
      },
      updateStatus: async (orderId: string, status: OrderStatus, options?: any) => {
        orderStore[orderId] = {
          ...orderStore[orderId],
          status,
          ...(options?.isMemoPrinted ? { isMemoPrinted: true } : {}),
          ...(options?.extraData || {}),
        };
        return orderStore[orderId];
      },
      recordStaffActivity: async (entry: any) => {
        activities.push(entry);
        return entry;
      },
      getOrderStaffActivities: async (orderId: string) =>
        activities.filter((a) => a.orderId === orderId),
    };

    const orderService = new OrderService(
      mockOrderRepo,
      {} as any,
      { recordCompletedOrderEarning: async () => {}, reverseOrderEarning: async () => {} } as any,
      {} as any,
    );

    // 1. Suspended staff cannot be assigned
    await assert.rejects(
      () => orderService.assignOrderStaff('ORD-1001', 'staff-2'),
      /suspended staff member/,
    );

    // 2. Active staff performs PICK -> auto-assigns & stamps pickedByStaffName + records activity
    const pickedOrder = await orderService.updateOrderStatus(
      'ORD-1001',
      OrderStatus.PACKED,
      undefined,
      {
        actor: {
          staffId: 'staff-1',
          staffCode: 'STF-001',
          name: 'Jasim Uddin',
          role: UserRole.WAREHOUSE_OPERATOR,
        },
      },
    );

    assert.equal(pickedOrder.assignedStaffId, 'staff-1');
    assert.equal(pickedOrder.pickedByStaffName, 'Jasim Uddin');
    assert.equal(pickedOrder.lastHandledByStaffId, 'staff-1');
    assert.equal(activities.length, 1);
    assert.equal(activities[0].action, 'PICKED');

    // 3. Packing & printing memo stamps packedByStaffName
    const packedOrder = await orderService.updateOrderStatus(
      'ORD-1001',
      OrderStatus.PACKED,
      undefined,
      {
        isMemoPrinted: true,
        actor: {
          staffId: 'staff-1',
          staffCode: 'STF-001',
          name: 'Jasim Uddin',
          role: UserRole.WAREHOUSE_OPERATOR,
        },
      },
    );
    assert.equal(packedOrder.packedByStaffName, 'Jasim Uddin');
    assert.equal(activities[1].action, 'PACKED_AND_PRINTED');

    // 4. Handover / Dispatched stamps dispatchedByStaffName
    const dispatchedOrder = await orderService.updateOrderStatus(
      'ORD-1001',
      OrderStatus.DISPATCHED,
      undefined,
      {
        actor: {
          staffId: 'staff-1',
          staffCode: 'STF-001',
          name: 'Jasim Uddin',
          role: UserRole.WAREHOUSE_OPERATOR,
        },
      },
    );
    assert.equal(dispatchedOrder.dispatchedByStaffName, 'Jasim Uddin');
    assert.equal(activities[2].action, 'HANDED_OVER');

    // 5. Explicit Admin unassign works cleanly and records UNASSIGNED
    const unassigned = await orderService.assignOrderStaff('ORD-1001', null, {
      actor: { name: 'Super Admin', role: UserRole.SUPER_ADMIN },
    });
    assert.equal(unassigned.assignedStaffId, null);
    assert.equal(activities[3].action, 'UNASSIGNED');
  });
});
