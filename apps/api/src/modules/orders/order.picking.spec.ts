import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { OrderStatus, UserRole } from '@fulfillio/contracts';
import { RolesGuard } from '../../common/guards/roles.guard';
import { OrderController } from './order.controller';
import { OrderService } from './order.service';
import { PickOrderItemDto } from './dto/order.dto';

function makeRolesContext(controllerClass: any, handler: Function, user: any) {
  return {
    getType: () => 'http',
    getClass: () => controllerClass,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => ({ user }),
      getResponse: () => ({}),
    }),
  } as any;
}

function createPickingHarness(initialOrder: any) {
  let currentOrder = {
    ...initialOrder,
    items: (initialOrder.items || []).map((item: any) => ({ ...item })),
  };
  const staffActivities: any[] = [];
  const itemPickUpdates: Array<{ orderId: string; itemId: string; data: any }> = [];
  let updateStatusCalls = 0;

  const mockRepo: any = {
    findById: async (id: string, merchantId?: string) => {
      const cleanId = (id || '').replace(/^#/, '').trim();
      const matches =
        currentOrder.id === id ||
        currentOrder.id === cleanId ||
        currentOrder.externalOrderId === id ||
        currentOrder.externalOrderId === cleanId ||
        currentOrder.externalOrderId === `#${cleanId}`;
      if (!matches) return null;
      if (merchantId && currentOrder.merchantId !== merchantId) return null;
      return {
        ...currentOrder,
        items: currentOrder.items.map((item: any) => ({ ...item })),
        staffActivities: [...staffActivities],
      };
    },
    findStaffByIdOrCode: async (lookupId: string) => {
      if (lookupId === 'stf-1' || lookupId === 'STF-001') {
        return {
          id: 'stf-1',
          staffCode: 'STF-001',
          name: 'Karim Picker',
          role: UserRole.WAREHOUSE_OPERATOR,
          isActive: true,
        };
      }
      return null;
    },
    updateOrderItemPickStatus: async (orderId: string, itemId: string, data: any) => {
      itemPickUpdates.push({ orderId, itemId, data });
      let count = 0;
      currentOrder = {
        ...currentOrder,
        items: currentOrder.items.map((item: any) => {
          if (item.id === itemId && currentOrder.id === orderId) {
            count += 1;
            return {
              ...item,
              isPicked: data.isPicked,
              pickedAt: data.pickedAt,
              pickedByStaffId: data.pickedByStaffId,
              pickedByStaffName: data.pickedByStaffName,
            };
          }
          return item;
        }),
      };
      return { count };
    },
    recordStaffActivity: async (entry: any) => {
      staffActivities.push(entry);
      return entry;
    },
    updateStatus: async (_id: string, nextStatus: OrderStatus, options?: any) => {
      updateStatusCalls += 1;
      currentOrder = {
        ...currentOrder,
        status: nextStatus,
        ...(options?.extraData || {}),
        ...(options?.isMemoPrinted === true
          ? { isMemoPrinted: true, memoPrintedAt: new Date() }
          : options?.isMemoPrinted === false
            ? { isMemoPrinted: false, memoPrintedAt: null }
            : {}),
      };
      return {
        ...currentOrder,
        items: currentOrder.items.map((item: any) => ({ ...item })),
        staffActivities: [...staffActivities],
      };
    },
  };

  const service = new OrderService(
    mockRepo,
    { reserveStockForOrder: async () => true, consumeReservedStockForOrder: async () => true } as any,
    { recordCompletedOrderEarning: async () => ({}), reverseOrderEarning: async () => ({}) } as any,
    {} as any,
  );

  return {
    service,
    getOrder: () => currentOrder,
    staffActivities,
    itemPickUpdates,
    getUpdateStatusCalls: () => updateStatusCalls,
  };
}

describe('Order Item Picking & Pick-Before-Pack Enforcement', () => {
  it('picks and unpicks an individual item via pickOrderItem (by UUID or externalOrderId), logs staff activity, and returns pickSummary', async () => {
    const harness = createPickingHarness({
      id: 'ord-multi-1',
      externalOrderId: 'EXT-MULTI-1',
      merchantId: 'mrc-1',
      status: OrderStatus.PICKING,
      items: [
        {
          id: 'item-1',
          orderId: 'ord-multi-1',
          sku: 'SKU-TEE-BLK-M',
          productTitle: 'Cotton Tee',
          quantity: 2,
          isPicked: false,
          pickedAt: null,
          pickedByStaffId: null,
          pickedByStaffName: null,
        },
        {
          id: 'item-2',
          orderId: 'ord-multi-1',
          sku: 'SKU-CAP-RED',
          productTitle: 'Baseball Cap',
          quantity: 1,
          isPicked: false,
          pickedAt: null,
          pickedByStaffId: null,
          pickedByStaffName: null,
        },
      ],
    });

    const actor = {
      userId: 'stf-1',
      staffId: 'stf-1',
      staffCode: 'STF-001',
      name: 'Karim Picker',
      role: UserRole.WAREHOUSE_OPERATOR,
    };

    // Pick first item using externalOrderId
    const pickedRes: any = await harness.service.pickOrderItem('EXT-MULTI-1', 'item-1', true, {
      actor,
    });

    assert.equal(pickedRes.id, 'ord-multi-1');
    assert.equal(pickedRes.items[0].isPicked, true);
    assert.ok(pickedRes.items[0].pickedAt instanceof Date);
    assert.equal(pickedRes.items[0].pickedByStaffId, 'stf-1');
    assert.equal(pickedRes.items[0].pickedByStaffName, 'Karim Picker');
    assert.equal(pickedRes.items[1].isPicked, false);
    assert.deepEqual(pickedRes.pickSummary, {
      totalItems: 2,
      totalUnits: 3,
      pickedItems: 1,
      remainingItems: 1,
      isSingleItem: false,
      allPicked: false,
    });

    assert.equal(harness.staffActivities.length, 1);
    assert.equal(harness.staffActivities[0].action, 'ITEM_PICKED');
    assert.equal(harness.staffActivities[0].fromStage, OrderStatus.PICKING);
    assert.equal(harness.staffActivities[0].toStage, OrderStatus.PICKING);
    assert.match(harness.staffActivities[0].notes, /Cotton Tee/);
    assert.match(harness.staffActivities[0].notes, /SKU-TEE-BLK-M/);

    // Unpick first item using UUID
    const unpickedRes: any = await harness.service.pickOrderItem('ord-multi-1', 'item-1', false, {
      actor,
    });

    assert.equal(unpickedRes.items[0].isPicked, false);
    assert.equal(unpickedRes.items[0].pickedAt, null);
    assert.equal(unpickedRes.items[0].pickedByStaffId, null);
    assert.equal(unpickedRes.items[0].pickedByStaffName, null);
    assert.deepEqual(unpickedRes.pickSummary, {
      totalItems: 2,
      totalUnits: 3,
      pickedItems: 0,
      remainingItems: 2,
      isSingleItem: false,
      allPicked: false,
    });

    assert.equal(harness.staffActivities.length, 2);
    assert.equal(harness.staffActivities[1].action, 'ITEM_UNPICKED');
    assert.equal(harness.staffActivities[1].fromStage, OrderStatus.PICKING);
    assert.equal(harness.staffActivities[1].toStage, OrderStatus.PICKING);
    assert.match(harness.staffActivities[1].notes, /Cotton Tee/);
  });

  it('rejects unknown order, foreign/unknown itemId, and terminal/post-pack order statuses in pickOrderItem', async () => {
    const harness = createPickingHarness({
      id: 'ord-1',
      externalOrderId: 'EXT-1',
      merchantId: 'mrc-1',
      status: OrderStatus.ALLOCATED,
      items: [{ id: 'item-1', orderId: 'ord-1', sku: 'SKU-1', productTitle: 'Shirt', quantity: 1 }],
    });

    await assert.rejects(
      () => harness.service.pickOrderItem('ord-missing', 'item-1', true),
      NotFoundException,
    );

    await assert.rejects(
      () => harness.service.pickOrderItem('ord-1', 'item-other-order', true),
      NotFoundException,
    );

    for (const blockedStatus of [
      OrderStatus.DISPATCHED,
      OrderStatus.DELIVERED,
      OrderStatus.PARTIAL_DELIVERED,
      OrderStatus.CANCELLED,
      OrderStatus.RETURNED,
    ]) {
      const blockedHarness = createPickingHarness({
        id: 'ord-blocked',
        externalOrderId: 'EXT-BLK',
        merchantId: 'mrc-1',
        status: blockedStatus,
        items: [{ id: 'item-1', orderId: 'ord-blocked', sku: 'SKU-1', quantity: 1 }],
      });

      await assert.rejects(
        () => blockedHarness.service.pickOrderItem('ord-blocked', 'item-1', true),
        BadRequestException,
        `Expected pickOrderItem to reject order in status ${blockedStatus}`,
      );
    }
  });

  it('allows moving a 1-item order directly to PACKED and auto-marks the single item as picked', async () => {
    const harness = createPickingHarness({
      id: 'ord-single-1',
      externalOrderId: 'EXT-SINGLE-1',
      merchantId: 'mrc-1',
      status: OrderStatus.ALLOCATED,
      items: [
        {
          id: 'item-only',
          orderId: 'ord-single-1',
          sku: 'SKU-SINGLE',
          productTitle: 'Solo Jacket',
          quantity: 1,
          isPicked: false,
          pickedAt: null,
          pickedByStaffId: null,
          pickedByStaffName: null,
        },
      ],
    });

    const updated: any = await harness.service.updateOrderStatus(
      'ord-single-1',
      OrderStatus.PACKED,
      undefined,
      {
        actor: {
          userId: 'stf-1',
          staffId: 'stf-1',
          name: 'Karim Picker',
          role: UserRole.WAREHOUSE_OPERATOR,
        },
      },
    );

    assert.equal(updated.status, OrderStatus.PACKED);
    assert.equal(harness.itemPickUpdates.length, 1);
    assert.equal(harness.itemPickUpdates[0].itemId, 'item-only');
    assert.equal(updated.items[0].isPicked, true);
    assert.ok(updated.items[0].pickedAt instanceof Date);
    assert.equal(updated.items[0].pickedByStaffId, 'stf-1');
    assert.equal(updated.items[0].pickedByStaffName, 'Karim Picker');
  });

  it('blocks a multi-item order from moving to PACKED when not all items are picked', async () => {
    const harness = createPickingHarness({
      id: 'ord-multi-block',
      externalOrderId: 'EXT-MULTI-BLK',
      merchantId: 'mrc-1',
      status: OrderStatus.PICKING,
      items: [
        {
          id: 'item-a',
          orderId: 'ord-multi-block',
          sku: 'SKU-A',
          productTitle: 'Item A',
          quantity: 1,
          isPicked: true,
          pickedAt: new Date('2026-12-21T10:00:00.000Z'),
          pickedByStaffId: 'stf-1',
          pickedByStaffName: 'Karim Picker',
        },
        {
          id: 'item-b',
          orderId: 'ord-multi-block',
          sku: 'SKU-B',
          productTitle: 'Item B',
          quantity: 2,
          isPicked: false,
          pickedAt: null,
          pickedByStaffId: null,
          pickedByStaffName: null,
        },
      ],
    });

    await assert.rejects(
      () => harness.service.updateOrderStatus('ord-multi-block', OrderStatus.PACKED),
      (err: any) => {
        assert.ok(err instanceof BadRequestException);
        assert.match(err.message, /1\/2 picked/);
        assert.match(err.message, /1 remaining/);
        return true;
      },
    );

    assert.equal(harness.getUpdateStatusCalls(), 0);
    assert.equal(harness.getOrder().status, OrderStatus.PICKING);
  });

  it('allows a multi-item order to move to PACKED once all items are picked', async () => {
    const harness = createPickingHarness({
      id: 'ord-multi-ok',
      externalOrderId: 'EXT-MULTI-OK',
      merchantId: 'mrc-1',
      status: OrderStatus.PICKING,
      items: [
        { id: 'item-a', orderId: 'ord-multi-ok', sku: 'SKU-A', productTitle: 'Item A', quantity: 1, isPicked: false },
        { id: 'item-b', orderId: 'ord-multi-ok', sku: 'SKU-B', productTitle: 'Item B', quantity: 1, isPicked: false },
      ],
    });

    await harness.service.pickOrderItem('ord-multi-ok', 'item-a', true);
    const secondPick: any = await harness.service.pickOrderItem('ord-multi-ok', 'item-b', true);
    assert.equal(secondPick.pickSummary.allPicked, true);
    assert.equal(secondPick.pickSummary.remainingItems, 0);

    const packed: any = await harness.service.updateOrderStatus('ord-multi-ok', OrderStatus.PACKED);
    assert.equal(packed.status, OrderStatus.PACKED);
    assert.equal(harness.getUpdateStatusCalls(), 1);
  });

  it('allows PACKED -> PACKED (isMemoPrinted: true) transition without false rejection even if items are unpicked', async () => {
    const harness = createPickingHarness({
      id: 'ord-packed-print',
      externalOrderId: 'EXT-PACKED-PRINT',
      merchantId: 'mrc-1',
      status: OrderStatus.PACKED,
      isMemoPrinted: false,
      items: [
        { id: 'item-1', orderId: 'ord-packed-print', sku: 'SKU-1', quantity: 1, isPicked: false },
        { id: 'item-2', orderId: 'ord-packed-print', sku: 'SKU-2', quantity: 1, isPicked: false },
      ],
    });

    const updated: any = await harness.service.updateOrderStatus(
      'ord-packed-print',
      OrderStatus.PACKED,
      undefined,
      { isMemoPrinted: true },
    );

    assert.equal(updated.status, OrderStatus.PACKED);
    assert.equal(updated.isMemoPrinted, true);
    assert.equal(harness.getUpdateStatusCalls(), 1);
  });

  it('validates PickOrderItemDto and enforces SUPER_ADMIN / WAREHOUSE_OPERATOR roles on OrderController.pickItem', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    const emptyValid = await pipe.transform({}, { type: 'body', metatype: PickOrderItemDto });
    assert.equal(emptyValid.isPicked, undefined);

    const falseValid = await pipe.transform(
      { isPicked: false, actorStaffId: 'stf-1' },
      { type: 'body', metatype: PickOrderItemDto },
    );
    assert.equal(falseValid.isPicked, false);
    assert.equal(falseValid.actorStaffId, 'stf-1');

    await assert.rejects(
      () =>
        pipe.transform(
          { isPicked: 'yes', extraField: true },
          { type: 'body', metatype: PickOrderItemDto },
        ),
      BadRequestException,
    );

    const rolesGuard = new RolesGuard(new Reflector());
    for (const allowedRole of [UserRole.SUPER_ADMIN, UserRole.WAREHOUSE_OPERATOR]) {
      assert.equal(
        rolesGuard.canActivate(
          makeRolesContext(OrderController, OrderController.prototype.pickItem, {
            sub: 'u-1',
            role: allowedRole,
          }),
        ),
        true,
      );
    }

    for (const deniedRole of [UserRole.MERCHANT, UserRole.RESELLER, UserRole.COURIER_AGENT]) {
      assert.throws(
        () =>
          rolesGuard.canActivate(
            makeRolesContext(OrderController, OrderController.prototype.pickItem, {
              sub: 'u-2',
              role: deniedRole,
            }),
          ),
        ForbiddenException,
      );
    }

    // Verify controller passes default isPicked=true and extracts actor
    let capturedCall: any = null;
    const controller = new OrderController({
      pickOrderItem: async (orderId: string, itemId: string, isPicked: boolean, opts: any) => {
        capturedCall = { orderId, itemId, isPicked, opts };
        return { id: orderId };
      },
    } as any);

    await controller.pickItem(
      {
        user: {
          sub: 'stf-1',
          staffCode: 'STF-001',
          name: 'Karim Picker',
          role: UserRole.WAREHOUSE_OPERATOR,
        },
        headers: {},
      },
      'ord-1',
      'item-1',
      {},
    );

    assert.equal(capturedCall.orderId, 'ord-1');
    assert.equal(capturedCall.itemId, 'item-1');
    assert.equal(capturedCall.isPicked, true);
    assert.equal(capturedCall.opts.actor.staffId, 'stf-1');
  });
});
