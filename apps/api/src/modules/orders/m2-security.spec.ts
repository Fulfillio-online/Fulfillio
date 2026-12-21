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
import {
  CourierProvider,
  OrderStatus,
  PackagingType,
  StockMovementReason,
  UserRole,
} from '@fulfillio/contracts';
import { RolesGuard } from '../../common/guards/roles.guard';
import { OrderController } from './order.controller';
import { OrderService } from './order.service';
import { OrderRepository } from './order.repository';
import { UpdateOrderStatusDto } from './dto/order.dto';
import { FulfillmentController } from '../fulfillment/fulfillment.controller';
import {
  InitiateFulfillmentDto,
  TransitionFulfillmentDto,
} from '../fulfillment/dto/fulfillment.dto';
import { PackingController } from '../packing/packing.controller';
import { PackingService } from '../packing/packing.service';
import {
  PackingBatchPrintDto,
  VerifyPackingBarcodeDto,
} from '../packing/dto/packing.dto';
import { ReturnsController } from '../returns/returns.controller';
import { ReturnsRepository } from '../returns/returns.repository';
import {
  IntakeReturnDto,
  QcInspectDto,
  RestockCancelledOrderDto,
} from '../returns/dto/returns.dto';
import { ShippingController } from '../shipping/shipping.controller';
import { ShippingService } from '../shipping/shipping.service';
import { ShippingRepository } from '../shipping/shipping.repository';

function makeRolesContext(
  controllerClass: any,
  handler: Function,
  user: any,
) {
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

describe('Milestone M2 Security Hardening Suite', () => {
  describe('F-001: Explicit @Roles & Tenant Isolation across Orders, Fulfillment, Returns, Packing, Shipping', () => {
    const rolesGuard = new RolesGuard(new Reflector());

    it('denies COURIER_AGENT across all OrderController, FulfillmentController, ReturnsController, and PackingController routes', () => {
      const courierUser = { sub: 'courier-1', role: UserRole.COURIER_AGENT };

      const deniedHandlers: Array<[any, Function]> = [
        [OrderController, OrderController.prototype.listOrders],
        [OrderController, OrderController.prototype.checkFraudRatio],
        [OrderController, OrderController.prototype.getOrderById],
        [OrderController, OrderController.prototype.updateStatus],
        [OrderController, OrderController.prototype.ingestOrder],
        [OrderController, OrderController.prototype.bulkCreateOrders],
        [OrderController, OrderController.prototype.cancelOrder],
        [OrderController, OrderController.prototype.revertToPending],
        [OrderController, OrderController.prototype.bulkAssignStaff],
        [OrderController, OrderController.prototype.assignStaff],
        [OrderController, OrderController.prototype.getStaffActivity],
        [OrderController, OrderController.prototype.updateCourier],
        [OrderController, OrderController.prototype.updateNotes],
        [OrderController, OrderController.prototype.verifyItem],
        [OrderController, OrderController.prototype.pickItem],
        [OrderController, OrderController.prototype.batchPrintLock],
        [OrderController, OrderController.prototype.generateWavePick],
        [FulfillmentController, FulfillmentController.prototype.getAll],
        [FulfillmentController, FulfillmentController.prototype.getByOrder],
        [FulfillmentController, FulfillmentController.prototype.initiate],
        [FulfillmentController, FulfillmentController.prototype.transition],
        [ReturnsController, ReturnsController.prototype.listReturns],
        [ReturnsController, ReturnsController.prototype.listCancelledOrders],
        [ReturnsController, ReturnsController.prototype.listRecoveryLedger],
        [ReturnsController, ReturnsController.prototype.getReturnStats],
        [ReturnsController, ReturnsController.prototype.restockCancelledOrder],
        [ReturnsController, ReturnsController.prototype.listBins],
        [ReturnsController, ReturnsController.prototype.intakeReturn],
        [ReturnsController, ReturnsController.prototype.qcInspect],
        [PackingController, PackingController.prototype.getPackingQueue],
        [PackingController, PackingController.prototype.batchPrint],
        [PackingController, PackingController.prototype.getOrderForPacking],
        [PackingController, PackingController.prototype.verifyBarcode],
        [ShippingController, ShippingController.prototype.listIntegrations],
      ];

      for (const [ctrl, handler] of deniedHandlers) {
        assert.throws(
          () => rolesGuard.canActivate(makeRolesContext(ctrl, handler, courierUser)),
          ForbiddenException,
          `Expected COURIER_AGENT to be denied on ${ctrl.name}.${handler.name}`,
        );
      }
    });

    it('permits MERCHANT & RESELLER strictly on allowed read/create/cancel routes and denies warehouse mutations', () => {
      for (const role of [UserRole.MERCHANT, UserRole.RESELLER]) {
        const user = { sub: 'u-1', merchantId: 'mrc-1', role };

        assert.equal(
          rolesGuard.canActivate(
            makeRolesContext(OrderController, OrderController.prototype.listOrders, user),
          ),
          true,
        );
        assert.equal(
          rolesGuard.canActivate(
            makeRolesContext(OrderController, OrderController.prototype.cancelOrder, user),
          ),
          true,
        );
        assert.equal(
          rolesGuard.canActivate(
            makeRolesContext(OrderController, OrderController.prototype.revertToPending, user),
          ),
          true,
        );
        assert.equal(
          rolesGuard.canActivate(
            makeRolesContext(FulfillmentController, FulfillmentController.prototype.getAll, user),
          ),
          true,
        );
        assert.equal(
          rolesGuard.canActivate(
            makeRolesContext(ReturnsController, ReturnsController.prototype.listReturns, user),
          ),
          true,
        );
        assert.equal(
          rolesGuard.canActivate(
            makeRolesContext(
              ShippingController,
              ShippingController.prototype.getOrderTrackingHistory,
              user,
            ),
          ),
          true,
        );

        assert.throws(
          () =>
            rolesGuard.canActivate(
              makeRolesContext(OrderController, OrderController.prototype.batchPrintLock, user),
            ),
          ForbiddenException,
        );
        assert.throws(
          () =>
            rolesGuard.canActivate(
              makeRolesContext(ReturnsController, ReturnsController.prototype.intakeReturn, user),
            ),
          ForbiddenException,
        );
        assert.throws(
          () =>
            rolesGuard.canActivate(
              makeRolesContext(PackingController, PackingController.prototype.batchPrint, user),
            ),
          ForbiddenException,
        );
      }
    });

    it('restricts ShippingController tracking-history & return-request strictly to tenant for RESELLER while allowing COURIER_AGENT handover/tracking', async () => {
      const mockShippingService: any = {
        getOrderTrackingHistory: async (_orderId: string, merchantId?: string) => ({
          scopedMerchantId: merchantId ?? null,
        }),
        createCourierReturnRequest: async (_orderId: string, _reason?: string, merchantId?: string) => ({
          scopedMerchantId: merchantId ?? null,
        }),
      };
      const controller = new ShippingController(mockShippingService);

      const resellerReq = { user: { sub: 'res-1', merchantId: 'mrc-res-1', role: UserRole.RESELLER } };
      const resTracking: any = await controller.getOrderTrackingHistory(resellerReq, 'ord-1');
      assert.equal(resTracking.scopedMerchantId, 'mrc-res-1');

      const resReturn: any = await controller.createReturnRequest(resellerReq, 'ord-1', { reason: 'Damaged' });
      assert.equal(resReturn.scopedMerchantId, 'mrc-res-1');

      const courierReq = { user: { sub: 'cur-1', role: UserRole.COURIER_AGENT } };
      assert.equal(
        rolesGuard.canActivate(
          makeRolesContext(
            ShippingController,
            ShippingController.prototype.getOrderTrackingHistory,
            courierReq.user,
          ),
        ),
        true,
      );
      const curTracking: any = await controller.getOrderTrackingHistory(courierReq, 'ord-1');
      assert.equal(curTracking.scopedMerchantId, null);
    });
  });

  describe('F-003: Safe Merchant Projection (no apiKeyHash/webhookSecret/payoutAccount/kycData leaks)', () => {
    it('uses explicit safe merchant select in OrderRepository.findById and ShippingRepository queries', async () => {
      let capturedOrderInclude: any = null;
      const orderRepo = new OrderRepository({
        order: {
          findFirst: async ({ include }: any) => {
            capturedOrderInclude = include;
            return null;
          },
        },
      } as any);

      await orderRepo.findById('ord-1', 'mrc-1');
      assert.notEqual(capturedOrderInclude.merchant, true);
      assert.deepEqual(Object.keys(capturedOrderInclude.merchant.select).sort(), [
        'businessName',
        'email',
        'id',
        'location',
        'logoUrl',
        'merchantCode',
        'phone',
        'status',
      ]);

      const capturedShippingIncludes: any[] = [];
      const shippingRepo = new ShippingRepository({
        order: {
          findFirst: async ({ include }: any) => {
            capturedShippingIncludes.push(include);
            return null;
          },
          findMany: async ({ include }: any) => {
            capturedShippingIncludes.push(include);
            return [];
          },
        },
      } as any);

      await shippingRepo.findOrderForBooking('ord-1');
      await shippingRepo.findOrdersForBulkBooking(['ord-1']);
      await shippingRepo.getManifestOrders(CourierProvider.STEADFAST);

      assert.equal(capturedShippingIncludes.length, 3);
      for (const inc of capturedShippingIncludes) {
        assert.notEqual(inc.merchant, true);
        assert.equal(inc.merchant.select.apiKeyHash, undefined);
        assert.equal(inc.merchant.select.webhookSecret, undefined);
        assert.equal(inc.merchant.select.kycData, undefined);
        assert.equal(inc.merchant.select.payoutAccount, undefined);
      }
    });
  });

  describe('F-004: Anti-Spoofing Staff Attribution in Controllers', () => {
    it('ignores spoofed headers/body for WAREHOUSE_OPERATOR across OrderController, PackingController, and ShippingController', async () => {
      let capturedOrderActor: any = null;
      const orderController = new OrderController({
        updateOrderCourier: async (_id: string, _p: any, actor: any) => {
          capturedOrderActor = actor;
          return {};
        },
      } as any);

      await orderController.updateCourier(
        {
          user: {
            sub: 'op-real-1',
            staffCode: 'STF-010',
            name: 'Real Operator',
            role: UserRole.WAREHOUSE_OPERATOR,
          },
          headers: {
            'x-staff-id': 'victim-admin-99',
            'x-staff-code': 'STF-999',
            'x-staff-name': 'Spoofed Admin',
            'x-actor-role': 'SUPER_ADMIN',
          },
        },
        'ord-1',
        { courierProvider: 'STEADFAST', actorStaffId: 'victim-admin-99' },
      );

      assert.equal(capturedOrderActor.staffId, 'op-real-1');
      assert.equal(capturedOrderActor.staffCode, 'STF-010');
      assert.equal(capturedOrderActor.name, 'Real Operator');
      assert.equal(capturedOrderActor.role, UserRole.WAREHOUSE_OPERATOR);

      let capturedPackingActor: any = null;
      const packingController = new PackingController(
        {
          batchPrintAndMarkPacked: async (_ids: any, _pkg: any, actor: any) => {
            capturedPackingActor = actor;
            return { success: true };
          },
        } as any,
        {} as any,
      );
      await packingController.batchPrint(
        {
          user: {
            sub: 'op-real-1',
            staffCode: 'STF-010',
            name: 'Real Operator',
            role: UserRole.WAREHOUSE_OPERATOR,
          },
          headers: {
            'x-staff-id': 'victim-admin-99',
            'x-staff-code': 'STF-999',
            'x-staff-name': 'Spoofed Packer',
          },
        },
        { orderIds: ['ord-1'], actorStaffId: 'victim-admin-99' },
      );
      assert.equal(capturedPackingActor.staffId, 'op-real-1');
      assert.equal(capturedPackingActor.staffCode, 'STF-010');
      assert.equal(capturedPackingActor.staffName, 'Real Operator');

      let capturedShippingActor: any = null;
      const shippingController = new ShippingController({
        bookConsignment: async (_id: any, _p: any, opts: any) => {
          capturedShippingActor = opts.actor;
          return {};
        },
      } as any);
      await shippingController.book(
        {
          user: {
            sub: 'courier-real-1',
            staffCode: 'CUR-001',
            name: 'Real Courier',
            role: UserRole.COURIER_AGENT,
          },
          headers: {
            'x-staff-id': 'victim-op-2',
            'x-staff-code': 'STF-999',
            'x-staff-name': 'Spoofed Dispatcher',
          },
        },
        { orderId: 'ord-1', provider: 'STEADFAST', actorStaffId: 'victim-op-2' },
      );
      assert.equal(capturedShippingActor.staffId, 'courier-real-1');
      assert.equal(capturedShippingActor.staffCode, 'CUR-001');
      assert.equal(capturedShippingActor.staffName, 'Real Courier');
    });

    it('permits SUPER_ADMIN actorStaffId override ONLY for active verified staff in DB and rejects invalid/inactive/merchant targets', async () => {
      const mockPrisma: any = {
        user: {
          findUnique: async ({ where }: any) => {
            if (where.id === 'stf-active') {
              return {
                id: 'stf-active',
                staffCode: 'STF-007',
                name: 'Verified Packer',
                role: UserRole.WAREHOUSE_OPERATOR,
                isActive: true,
              };
            }
            if (where.id === 'stf-inactive') {
              return {
                id: 'stf-inactive',
                staffCode: 'STF-008',
                name: 'Suspended Packer',
                role: UserRole.WAREHOUSE_OPERATOR,
                isActive: false,
              };
            }
            if (where.id === 'usr-merchant') {
              return {
                id: 'usr-merchant',
                staffCode: null,
                name: 'Merchant User',
                role: UserRole.MERCHANT,
                isActive: true,
              };
            }
            return null;
          },
        },
      };

      let capturedActor: any = null;
      const controller = new OrderController(
        {
          updateOrderNotes: async (_id: string, _payload: any, actor: any) => {
            capturedActor = actor;
            return {};
          },
        } as any,
        mockPrisma,
      );

      const adminReq = {
        user: { sub: 'admin-1', name: 'Super Admin', role: UserRole.SUPER_ADMIN },
        headers: {},
      };

      await controller.updateNotes(adminReq, 'ord-1', {
        courierNote: 'Call before arrival',
        actorStaffId: 'stf-active',
      });
      assert.equal(capturedActor.staffId, 'stf-active');
      assert.equal(capturedActor.staffCode, 'STF-007');
      assert.equal(capturedActor.name, 'Verified Packer');
      assert.equal(capturedActor.role, UserRole.WAREHOUSE_OPERATOR);

      for (const badId of ['stf-inactive', 'usr-merchant', 'nonexistent']) {
        await assert.rejects(
          () =>
            controller.updateNotes(adminReq, 'ord-1', {
              courierNote: 'Test',
              actorStaffId: badId,
            }),
          BadRequestException,
        );
      }
    });
  });

  describe('F-005: Strict DTO Validation on Orders, Fulfillment, Packing, Returns', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    it('emits UpdateOrderStatusDto metadata on OrderController.updateStatus and validates DTO payloads', async () => {
      const paramTypes = Reflect.getMetadata(
        'design:paramtypes',
        OrderController.prototype,
        'updateStatus',
      );
      assert.equal(paramTypes[2], UpdateOrderStatusDto);

      const valid = await pipe.transform(
        { status: OrderStatus.ALLOCATED, isMemoPrinted: false, notes: 'Ready' },
        { type: 'body', metatype: UpdateOrderStatusDto },
      );
      assert.equal(valid.status, OrderStatus.ALLOCATED);

      await assert.rejects(
        () =>
          pipe.transform(
            { status: 'INVALID_STATUS', extraField: true },
            { type: 'body', metatype: UpdateOrderStatusDto },
          ),
        BadRequestException,
      );
    });

    it('validates Fulfillment, Packing, and Returns DTOs under forbidNonWhitelisted=true', async () => {
      await assert.rejects(
        () =>
          pipe.transform(
            { orderId: '', warehouseId: 'wh-1' },
            { type: 'body', metatype: InitiateFulfillmentDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          pipe.transform(
            { status: 'BOGUS' },
            { type: 'body', metatype: TransitionFulfillmentDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          pipe.transform(
            { orderIds: [], packagingType: PackagingType.POLY_SMALL },
            { type: 'body', metatype: PackingBatchPrintDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          pipe.transform(
            { orderId: 'ord-1', barcode: 'SKU-1', rogueProp: 1 },
            { type: 'body', metatype: VerifyPackingBarcodeDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          pipe.transform(
            { orderId: 'ord-1', isUndamaged: 'not-a-bool' },
            { type: 'body', metatype: IntakeReturnDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          pipe.transform(
            { binCode: 'A-01-01', unknown: 'x' },
            { type: 'body', metatype: RestockCancelledOrderDto },
          ),
        BadRequestException,
      );

      // QcInspectDto accepts both canonical and frontend restockQty/damagedQty fields
      const qcValid = await pipe.transform(
        {
          orderId: 'ord-1',
          decisions: [{ variantId: 'var-1', restockQty: 2, damagedQty: 0, notes: 'Good' }],
        },
        { type: 'body', metatype: QcInspectDto },
      );
      assert.equal(qcValid.decisions[0].restockQty, 2);
    });
  });

  describe('F-009: Order State Machine Integrity (PENDING -> ALLOCATED before fulfillment/dispatch)', () => {
    it('blocks PENDING -> PICKING/PACKED/DISPATCHED/DELIVERED/PARTIAL_DELIVERED and reserves stock on PENDING -> ALLOCATED', async () => {
      let currentStatus: OrderStatus = OrderStatus.PENDING;
      let reservedCalls = 0;

      const service = new OrderService(
        {
          findById: async () => ({
            id: 'ord-pending-1',
            merchantId: 'mrc-1',
            status: currentStatus,
            items: [{ variantId: 'var-1', quantity: 2 }],
          }),
          updateStatus: async (_id: string, nextStatus: OrderStatus) => {
            currentStatus = nextStatus;
            return { id: 'ord-pending-1', merchantId: 'mrc-1', status: nextStatus };
          },
        } as any,
        {
          reserveStockForOrder: async () => {
            reservedCalls += 1;
            return true;
          },
        } as any,
        { recordCompletedOrderEarning: async () => ({}), reverseOrderEarning: async () => ({}) } as any,
        {} as any,
      );

      for (const illegal of [
        OrderStatus.PICKING,
        OrderStatus.PACKED,
        OrderStatus.DISPATCHED,
        OrderStatus.DELIVERED,
        OrderStatus.PARTIAL_DELIVERED,
      ]) {
        await assert.rejects(
          () => service.updateOrderStatus('ord-pending-1', illegal),
          BadRequestException,
          `Expected PENDING -> ${illegal} to be rejected`,
        );
      }
      assert.equal(reservedCalls, 0);

      const allocated = await service.updateOrderStatus('ord-pending-1', OrderStatus.ALLOCATED);
      assert.equal(allocated.status, OrderStatus.ALLOCATED);
      assert.equal(reservedCalls, 1);
    });
  });

  describe('F-011: Reverse Logistics Stock Integrity (No Phantom Restock on Unreserved Cancelled Orders)', () => {
    it('does not increment quantityAvailable when quantityReserved === 0 on un-dispatched cancelled orders', async () => {
      const invItem = { id: 'inv-1', variantId: 'var-1', quantityAvailable: 10, quantityReserved: 0 };
      const auditLogs: any[] = [];
      let orderIsRestocked = false;

      const mockPrisma: any = {
        order: {
          findUnique: async () => ({
            id: 'ord-unres-1',
            merchantId: 'mrc-1',
            status: OrderStatus.CANCELLED,
            dispatchedAt: null,
            items: [{ variantId: 'var-1', quantity: 5 }],
          }),
        },
        $transaction: async (fn: (tx: any) => Promise<any>) => fn(mockPrisma),
        $queryRaw: async () => [{ isRestocked: orderIsRestocked, restockedBin: null, dispatchedAt: null }],
        $executeRaw: async () => {
          orderIsRestocked = true;
          return 1;
        },
        inventoryLocation: {
          upsert: async () => ({ id: 'loc-1', binCode: 'A-01-01' }),
        },
        inventoryItem: {
          findMany: async () => [invItem],
          upsert: async () => {
            throw new Error('Must NOT increment quantityAvailable when 0 units were reserved');
          },
        },
        inventoryAuditLog: {
          findFirst: async () => null,
          create: async ({ data }: any) => {
            auditLogs.push(data);
            return data;
          },
        },
      };

      const repo = new ReturnsRepository(mockPrisma);
      const res: any = await repo.restockCancelledOrder('ord-unres-1', 'A-01-01');
      assert.equal(res.isRestocked, true);
      assert.equal(res.totalUnitsRestocked, 0);
      assert.equal(res.restockedBin, 'N/A (No Stock Reserved)');
      assert.equal(invItem.quantityAvailable, 10);
      assert.equal(auditLogs.length, 0);
    });

    it('restores only actual reserved units and prevents double-restock', async () => {
      const invItem = { id: 'inv-1', variantId: 'var-1', quantityAvailable: 4, quantityReserved: 3 };
      const auditLogs: any[] = [
        {
          id: 'res-log-1',
          merchantId: 'mrc-1',
          referenceId: 'ord-res-2',
          variantId: 'var-1',
          reason: StockMovementReason.ORDER_RESERVED,
          quantityDelta: -3,
        },
      ];
      let orderIsRestocked = false;

      const mockPrisma: any = {
        order: {
          findUnique: async () => ({
            id: 'ord-res-2',
            merchantId: 'mrc-1',
            status: OrderStatus.CANCELLED,
            dispatchedAt: null,
            items: [{ variantId: 'var-1', quantity: 3 }],
          }),
        },
        $transaction: async (fn: (tx: any) => Promise<any>) => fn(mockPrisma),
        $queryRaw: async () => [{ isRestocked: orderIsRestocked, restockedBin: 'A-01-01', dispatchedAt: null }],
        $executeRaw: async () => {
          orderIsRestocked = true;
          return 1;
        },
        inventoryLocation: {
          upsert: async () => ({ id: 'loc-1', binCode: 'A-01-01' }),
        },
        inventoryItem: {
          findMany: async () => [invItem],
          update: async ({ data }: any) => {
            if (data.quantityReserved?.decrement) {
              invItem.quantityReserved -= data.quantityReserved.decrement;
            }
            return invItem;
          },
          upsert: async ({ update }: any) => {
            if (update?.quantityAvailable?.increment) {
              invItem.quantityAvailable += update.quantityAvailable.increment;
            }
            return invItem;
          },
        },
        productVariant: { findUnique: async () => null },
        inventoryAuditLog: {
          findFirst: async ({ where }: any) => {
            const reasons: string[] = Array.isArray(where?.reason?.in)
              ? where.reason.in
              : where?.reason
                ? [where.reason]
                : [];
            return (
              auditLogs.find(
                (l) =>
                  l.referenceId === where?.referenceId &&
                  (reasons.length === 0 || reasons.includes(l.reason)) &&
                  (!where?.variantId || l.variantId === where.variantId),
              ) || null
            );
          },
          create: async ({ data }: any) => {
            auditLogs.push(data);
            return data;
          },
        },
      };

      const repo = new ReturnsRepository(mockPrisma);
      const first: any = await repo.restockCancelledOrder('ord-res-2', 'A-01-01');
      assert.equal(first.totalUnitsRestocked, 3);
      assert.equal(invItem.quantityReserved, 0);
      assert.equal(invItem.quantityAvailable, 7);
      assert.equal(auditLogs.length, 2);

      const second: any = await repo.restockCancelledOrder('ord-res-2', 'A-01-01');
      assert.equal(second.alreadyRestocked, true);
      assert.equal(invItem.quantityAvailable, 7);
    });

    it('prevents cross-order reservation theft when unreserved CANCELLED Order A shares variant V1 with reserved Order B', async () => {
      // Order B actively holds quantityReserved = 5 on variant V1 (quantityAvailable = 5)
      const invItem = { id: 'inv-v1', variantId: 'var-v1', quantityAvailable: 5, quantityReserved: 5 };
      const auditLogs: any[] = [
        {
          id: 'log-order-b-res',
          merchantId: 'mrc-1',
          referenceId: 'ord-b-reserved',
          variantId: 'var-v1',
          reason: StockMovementReason.ORDER_RESERVED,
          quantityDelta: -5,
        },
      ];
      let orderAIsRestocked = false;
      let orderARestockedBin: string | null = null;

      const mockPrisma: any = {
        order: {
          findUnique: async ({ where }: any) => {
            if (where.id === 'ord-a-unreserved') {
              return {
                id: 'ord-a-unreserved',
                merchantId: 'mrc-1',
                status: OrderStatus.CANCELLED,
                isRestocked: false,
                dispatchedAt: null,
                items: [{ variantId: 'var-v1', quantity: 2 }],
              };
            }
            return null;
          },
        },
        $transaction: async (fn: (tx: any) => Promise<any>) => fn(mockPrisma),
        $queryRaw: async () => [
          { isRestocked: orderAIsRestocked, restockedBin: orderARestockedBin, dispatchedAt: null },
        ],
        $executeRaw: async (_strings: TemplateStringsArray, ...values: any[]) => {
          orderAIsRestocked = true;
          orderARestockedBin = String(values[0] || '');
          return 1;
        },
        inventoryLocation: {
          upsert: async () => {
            throw new Error('Must NOT upsert bin or restock for unreserved Order A');
          },
        },
        inventoryItem: {
          findMany: async () => [invItem],
          update: async () => {
            throw new Error('Must NOT decrement quantityReserved belonging to Order B');
          },
          upsert: async () => {
            throw new Error('Must NOT increment quantityAvailable for unreserved Order A');
          },
        },
        inventoryAuditLog: {
          findFirst: async ({ where }: any) => {
            const reasons: string[] = Array.isArray(where?.reason?.in)
              ? where.reason.in
              : where?.reason
                ? [where.reason]
                : [];
            return (
              auditLogs.find(
                (l) =>
                  l.referenceId === where?.referenceId &&
                  (reasons.length === 0 || reasons.includes(l.reason)) &&
                  (!where?.variantId || l.variantId === where.variantId),
              ) || null
            );
          },
          create: async ({ data }: any) => {
            auditLogs.push(data);
            return data;
          },
        },
      };

      const repo = new ReturnsRepository(mockPrisma);
      const res: any = await repo.restockCancelledOrder('ord-a-unreserved', 'A-01-01');

      assert.equal(res.isRestocked, true);
      assert.equal(res.totalUnitsRestocked, 0);
      assert.equal(res.restockedBin, 'N/A (No Stock Reserved)');
      assert.equal(invItem.quantityReserved, 5);
      assert.equal(invItem.quantityAvailable, 5);
      assert.equal(auditLogs.length, 1);
    });

    it('marks PENDING and ON_HOLD_STOCK orders cancelled via courier event as already restocked (N/A)', async () => {
      let capturedUpdateData: any = null;
      const shippingRepo = new ShippingRepository({
        order: {
          findUnique: async () => ({
            id: 'ord-pending-wh',
            status: OrderStatus.PENDING,
            timeline: [],
            items: [{ variantId: 'var-1', quantity: 2 }],
          }),
          update: async ({ data }: any) => {
            capturedUpdateData = data;
            return { id: 'ord-pending-wh', ...data, items: [] };
          },
        },
      } as any);

      await shippingRepo.updateOrderFromCourierEvent('ord-pending-wh', {
        courierDeliveryStatus: 'cancelled',
        status: OrderStatus.CANCELLED,
      });

      assert.equal(capturedUpdateData.status, OrderStatus.CANCELLED);
      assert.equal(capturedUpdateData.isRestocked, true);
      assert.equal(capturedUpdateData.restockedBin, 'N/A (No Stock Reserved)');
      assert.ok(capturedUpdateData.restockedAt instanceof Date);
    });
  });

  describe('F-013: Courier Integration SSRF Prevention', () => {
    it('rejects private/loopback/metadata/non-HTTPS baseUrl in ShippingService.upsertIntegration', async () => {
      const mockRepo: any = {
        findIntegrationByProvider: async () => ({
          provider: CourierProvider.STEADFAST,
          encryptedCredentials: null,
        }),
        upsertIntegration: async (_p: any, data: any) => ({
          id: 'int-1',
          provider: CourierProvider.STEADFAST,
          displayName: 'Steadfast',
          status: 'DISCONNECTED',
          isSandbox: false,
          baseUrl: data.baseUrl || 'https://portal.packzy.com/api/v1',
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
        countActiveConsignmentsByProvider: async () => ({}),
      };

      const service = new ShippingService(mockRepo, {} as any, {} as any);

      for (const badUrl of [
        'http://169.254.169.254/latest/meta-data/',
        'https://127.0.0.1:8080/api',
        'https://localhost/api',
        'https://10.0.0.5/api',
        'http://portal.packzy.com/api/v1',
      ]) {
        await assert.rejects(
          () => service.upsertIntegration(CourierProvider.STEADFAST, { baseUrl: badUrl }),
          BadRequestException,
        );
      }

      const ok = await service.upsertIntegration(CourierProvider.STEADFAST, {
        baseUrl: 'https://portal.packzy.com/api/v1/',
      });
      assert.equal(ok.baseUrl, 'https://portal.packzy.com/api/v1');
    });
  });

  describe('F-014: Packing Double-Print Lock Alignment & FK Safety', () => {
    it('validates order existence, packable status, and memoPrintedAt === null consistently in both OrderService and PackingService', async () => {
      const ordersDb: Record<string, any> = {
        'ord-1': {
          id: 'ord-1',
          merchantId: 'mrc-1',
          memoCode: 'MEMO-DEFAULT',
          status: OrderStatus.PICKING,
          isMemoPrinted: false,
          memoPrintedAt: null,
        },
        'ord-pending': {
          id: 'ord-pending',
          merchantId: 'mrc-1',
          memoCode: 'MEMO-DEFAULT',
          status: OrderStatus.PENDING,
          isMemoPrinted: false,
          memoPrintedAt: null,
        },
      };
      const activityLogs: any[] = [];

      const mockPrisma: any = {
        $transaction: async (fn: (tx: any) => Promise<any>) => fn(mockPrisma),
        user: {
          findUnique: async ({ where }: any) =>
            where.id === 'op-valid' ? { id: 'op-valid' } : null,
        },
        order: {
          findMany: async ({ where }: any) =>
            (where.id?.in || []).map((id: string) => ordersDb[id]).filter(Boolean),
          updateMany: async ({ where, data }: any) => {
            let count = 0;
            for (const id of where.id?.in || []) {
              const ord = ordersDb[id];
              if (
                ord &&
                ord.memoPrintedAt === null &&
                where.status?.in?.includes(ord.status)
              ) {
                Object.assign(ord, data);
                count += 1;
              }
            }
            return { count };
          },
        },
        orderStaffActivity: {
          create: async ({ data }: any) => {
            activityLogs.push(data);
            return data;
          },
        },
      };

      const orderService = new OrderService(
        { findStaffByIdOrCode: async () => null } as any,
        {} as any,
        {} as any,
        mockPrisma,
      );
      const packingService = new PackingService(
        mockPrisma,
        { compileInvoice: async () => ({}) } as any,
        { enqueueWebhook: async () => ({}), enqueuePdfGeneration: async () => ({}) } as any,
      );

      // Missing order -> NotFoundException in both
      await assert.rejects(
        () => orderService.lockBatchMemoPrintAndPack(['ord-missing'], PackagingType.POLY_SMALL),
        NotFoundException,
      );
      await assert.rejects(
        () => packingService.batchPrintAndMarkPacked(['ord-missing'], PackagingType.POLY_SMALL),
        NotFoundException,
      );

      // Non-packable status -> BadRequestException in both
      await assert.rejects(
        () => orderService.lockBatchMemoPrintAndPack(['ord-pending'], PackagingType.POLY_SMALL),
        BadRequestException,
      );
      await assert.rejects(
        () => packingService.batchPrintAndMarkPacked(['ord-pending'], PackagingType.POLY_SMALL),
        BadRequestException,
      );

      // First print via OrderService succeeds and locks memoPrintedAt
      const res1 = await orderService.lockBatchMemoPrintAndPack(['ord-1'], PackagingType.BOX_SMALL, {
        name: 'Packer',
      });
      assert.equal(res1.packedCount, 1);
      assert.ok(ordersDb['ord-1'].memoPrintedAt instanceof Date);

      // Second print via PackingService MUST be rejected by double-print lock
      await assert.rejects(
        () => packingService.batchPrintAndMarkPacked(['ord-1'], PackagingType.BOX_SMALL),
        BadRequestException,
      );

      // Reset ord-1 and verify PackingService also enforces double-print lock on repeat
      ordersDb['ord-1'].memoPrintedAt = null;
      ordersDb['ord-1'].isMemoPrinted = false;
      ordersDb['ord-1'].status = OrderStatus.ALLOCATED;

      const res2 = await packingService.batchPrintAndMarkPacked(
        ['ord-1'],
        PackagingType.POLY_LARGE,
        { staffId: 'ghost-staff-id', staffName: 'Ghost Actor' },
      );
      assert.equal(res2.printedCount, 1);
      assert.equal(activityLogs[activityLogs.length - 1].staffId, null);

      await assert.rejects(
        () => packingService.batchPrintAndMarkPacked(['ord-1'], PackagingType.POLY_LARGE),
        BadRequestException,
      );
    });

    it('applies validStaffId FK safety check inside PackingService.verifyItemBarcode', async () => {
      let capturedOrderUpdate: any = null;
      let capturedActivity: any = null;

      const mockPrisma: any = {
        user: {
          findUnique: async () => null, // non-existent staffId in DB
        },
        order: {
          findUnique: async () => ({
            id: 'ord-verify-1',
            merchantId: 'mrc-1',
            memoCode: 'MEMO-DEFAULT',
            status: OrderStatus.PICKING,
            items: [
              {
                id: 'item-1',
                sku: 'SKU-ABC',
                isVerifiedAtPacking: false,
                variant: { sku: 'SKU-ABC', barcode: 'BC-123' },
              },
            ],
          }),
          update: async ({ data }: any) => {
            capturedOrderUpdate = data;
            return {};
          },
        },
        orderItem: {
          update: async () => ({}),
          count: async () => 0,
        },
        orderStaffActivity: {
          create: async ({ data }: any) => {
            capturedActivity = data;
            return data;
          },
        },
      };

      const packingService = new PackingService(
        mockPrisma,
        { compileInvoice: async () => ({ html: '<p>ok</p>' }) } as any,
        { enqueuePdfGeneration: async () => ({}), enqueueWebhook: async () => ({}) } as any,
      );

      const result = await packingService.verifyItemBarcode('ord-verify-1', 'BC-123', {
        staffId: 'nonexistent-staff-fk',
        staffCode: 'STF-X',
        staffName: 'Ghost Packer',
      });

      assert.equal(result.isPackingComplete, true);
      assert.equal(capturedOrderUpdate.packedByStaffId, null);
      assert.equal(capturedOrderUpdate.lastHandledByStaffId, undefined);
      assert.equal(capturedActivity.staffId, null);
    });
  });
});
