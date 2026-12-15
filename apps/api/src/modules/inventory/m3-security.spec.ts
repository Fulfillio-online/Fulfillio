import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  NotImplementedException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { MemoPaperSize, UserRole } from '@fulfillio/contracts';
import { RolesGuard } from '../../common/guards/roles.guard';
import { MerchantController } from '../merchants/merchant.controller';
import { MerchantService } from '../merchants/merchant.service';
import { UploadMerchantDocumentDto } from '../merchants/dto/merchant.dto';
import { InboundController } from '../inbound/inbound.controller';
import { InboundRepository } from '../inbound/inbound.repository';
import { CreateInboundAsnDto, ReceiveInboundShipmentDto } from '../inbound/dto/inbound.dto';
import { BillingController } from '../billing/billing.controller';
import { BillingPayoutsService } from '../billing/billing-payouts.service';
import {
  CancelPayoutRequestDto,
  ClaimEarningsDto,
  CompletePayoutRequestDto,
  CreateFinanceEntryDto,
  CreatePayoutRequestDto,
  GenerateCycleDto,
  RecordDisbursementDto,
  UpdateFinanceEntryDto,
} from '../billing/dto/billing.dto';
import { InventoryController } from './inventory.controller';
import { ProductRepository } from './product.repository';
import { StockReservationRepository } from './stock-reservation.repository';
import { InventoryLifecycleRepository } from './inventory-lifecycle.repository';
import {
  ApproveSubmissionDto,
  DispatchReturnDto,
  MarkAllNotificationsReadDto,
  ReceiveRestockDto,
  RejectSubmissionDto,
  RequestRestockDto,
  RequestReturnDto,
  ReviewStockManageRequestDto,
  SubmitRevisionDto,
  SuspendProductDto,
} from './dto/inventory.dto';
import { MemoEngineController } from '../memo-engine/memo-engine.controller';
import { MemoEngineService } from '../memo-engine/memo-engine.service';
import { MemoEngineRepository } from '../memo-engine/memo-engine.repository';
import { CreateMemoDto } from '../memo-engine/dto/memo-engine.dto';
import { IntegrationsController } from '../integrations/integrations.controller';
import { IntegrationsService } from '../integrations/integrations.service';
import { IntegrationsRepository } from '../integrations/integrations.repository';
import {
  SyncWooCommerceProductDto,
  WooCommerceOrderWebhookDto,
} from '../integrations/dto/integrations.dto';
import { NotificationsService } from '../notifications/notifications.service';

function makeExecutionContext(
  controllerClass: any,
  methodName: string,
  user: Record<string, any>,
): ExecutionContext {
  const handler = controllerClass.prototype[methodName];
  const req = { user };
  return {
    getClass: () => controllerClass,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => ({}),
      getNext: () => ({}),
    }),
  } as unknown as ExecutionContext;
}

describe('M3 Security & Integrity Regression Suite', () => {
  const guard = new RolesGuard(new Reflector());
  const validationPipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  describe('F-001: RBAC & Tenant Isolation across M3 Controllers', () => {
    it('blocks COURIER_AGENT from Inventory, Billing, Inbound, Merchant, and MemoEngine endpoints', () => {
      const courier = { sub: 'cour-1', role: UserRole.COURIER_AGENT, merchantId: 'm-1' };

      const blockedTargets: Array<[any, string]> = [
        [InventoryController, 'listProducts'],
        [InventoryController, 'getProductById'],
        [InventoryController, 'listAuditLogs'],
        [InventoryController, 'listNotifications'],
        [InventoryController, 'listApprovalRequests'],
        [InventoryController, 'listStockManageRequests'],
        [BillingController, 'getMerchantEarnings'],
        [BillingController, 'listPayoutRequests'],
        [BillingController, 'getSettlements'],
        [BillingController, 'getOverview'],
        [InboundController, 'createAsn'],
        [InboundController, 'listShipments'],
        [MerchantController, 'getProfile'],
        [MerchantController, 'updateProfile'],
        [MerchantController, 'getDashboard'],
        [MemoEngineController, 'createTemplate'],
        [MemoEngineController, 'listTemplates'],
        [MemoEngineController, 'previewInvoice'],
      ];

      for (const [ctrl, method] of blockedTargets) {
        assert.throws(
          () => guard.canActivate(makeExecutionContext(ctrl, method, courier)),
          ForbiddenException,
          `Expected COURIER_AGENT to be blocked on ${ctrl.name}.${method}`,
        );
      }
    });

    it('blocks WAREHOUSE_OPERATOR from Billing merchant financial & admin payout endpoints', () => {
      const operator = { sub: 'wh-1', role: UserRole.WAREHOUSE_OPERATOR };
      const blockedBilling: string[] = [
        'getMerchantEarnings',
        'claimEarnings',
        'listPayoutRequests',
        'createPayoutRequest',
        'cancelPayoutRequest',
        'getSettlements',
        'getOverview',
        'completePayoutRequest',
        'disburse',
      ];

      for (const method of blockedBilling) {
        assert.throws(
          () => guard.canActivate(makeExecutionContext(BillingController, method, operator)),
          ForbiddenException,
          `Expected WAREHOUSE_OPERATOR to be blocked on BillingController.${method}`,
        );
      }
    });

    it('grants RESELLER parity with MERCHANT while enforcing strict own-merchant scoping', async () => {
      const reseller = {
        sub: 'res-1',
        role: UserRole.RESELLER,
        merchantId: 'merch-res-1',
      };

      const resellerAllowed: Array<[any, string]> = [
        [MerchantController, 'getProfile'],
        [MerchantController, 'updateProfile'],
        [MerchantController, 'uploadDocument'],
        [MerchantController, 'configureWebhook'],
        [MerchantController, 'getDashboard'],
        [InboundController, 'createAsn'],
        [InboundController, 'listShipments'],
        [BillingController, 'getMerchantEarnings'],
        [BillingController, 'claimEarnings'],
        [BillingController, 'listPayoutRequests'],
        [BillingController, 'createPayoutRequest'],
        [BillingController, 'cancelPayoutRequest'],
        [BillingController, 'getSettlements'],
        [BillingController, 'getOverview'],
        [InventoryController, 'listProducts'],
        [InventoryController, 'submitRevision'],
        [MemoEngineController, 'createTemplate'],
        [MemoEngineController, 'listTemplates'],
      ];

      for (const [ctrl, method] of resellerAllowed) {
        assert.equal(
          guard.canActivate(makeExecutionContext(ctrl, method, reseller)),
          true,
          `Expected RESELLER to pass guard on ${ctrl.name}.${method}`,
        );
      }

      // Cross-tenant query/body spoofing must be ignored for RESELLER on Inbound & Billing
      let capturedInboundMerchant: string | undefined;
      const inboundCtrl = new InboundController({
        listInboundShipments: async (mId?: string) => {
          capturedInboundMerchant = mId;
          return [];
        },
        createInboundAsn: async (mId: string) => {
          capturedInboundMerchant = mId;
          return {};
        },
      } as any);

      await inboundCtrl.listShipments({ user: reseller }, 'merch-victim', 'MC-VICTIM');
      assert.equal(capturedInboundMerchant, 'merch-res-1');

      await inboundCtrl.createAsn(
        { user: reseller },
        {
          merchantId: 'merch-victim',
          merchantCode: 'MC-VICTIM',
          carrierName: 'Steadfast',
          items: [{ variantId: 'v-1', expectedQuantity: 5 }],
        },
      );
      assert.equal(capturedInboundMerchant, 'merch-res-1');

      // InventoryController.assertMerchantOwnsProduct explicitly blocks COURIER_AGENT
      const invCtrl = new InventoryController({
        getProductById: async () => ({ id: 'p-1' }),
      } as any);
      await assert.rejects(
        () =>
          invCtrl.submitRevision(
            'p-1',
            { user: { sub: 'cour-1', role: UserRole.COURIER_AGENT, merchantId: 'merch-res-1' } },
            { proposedSnapshot: { title: 'Hacked' } },
          ),
        ForbiddenException,
      );
    });
  });

  describe('F-002 & F-016: Backend URL Safety & Merchant Document Upload Contract', () => {
    it('rejects javascript:, data:text/html, and data:image/svg+xml in MerchantService.updateProfile', async () => {
      const mockRepo: any = {
        findByIdOrCode: async () => ({
          id: 'm-1',
          merchantCode: 'MC-101',
          businessName: 'Store',
          payoutAccount: {},
          kycData: {},
        }),
        update: async (_id: string, data: any) => ({ id: 'm-1', ...data }),
      };
      const service = new MerchantService(mockRepo);

      await assert.rejects(
        () => service.updateProfile('m-1', { logoUrl: 'javascript:alert(1)' }),
        BadRequestException,
      );

      await assert.rejects(
        () =>
          service.updateProfile('m-1', {
            socialChannels: [{ id: '1', platform: 'Facebook', url: 'javascript:alert(document.domain)' }],
          }),
        BadRequestException,
      );

      await assert.rejects(
        () =>
          service.updateProfile('m-1', {
            kycData: { nidDocUrl: 'data:image/svg+xml;base64,PHN2Zy8+' },
          }),
        BadRequestException,
      );

      // Allows valid WhatsApp phone numbers and valid https URLs
      const ok = await service.updateProfile('m-1', {
        logoUrl: 'https://cdn.example.com/logo.png',
        socialChannels: [
          { id: '1', platform: 'Facebook', url: 'https://facebook.com/store' },
          { id: '2', platform: 'WhatsApp', url: '+880 1712-345678' },
        ],
      });
      assert.equal(ok.merchant.logoUrl, 'https://cdn.example.com/logo.png');
    });

    it('rejects missing/unsafe base64Data in MerchantService.saveUploadedDocument and returns validated Data URL', async () => {
      const service = new MerchantService({} as any);

      await assert.rejects(
        () => service.saveUploadedDocument('m-1', { fileName: 'nid.png', base64Data: '' }),
        BadRequestException,
      );

      await assert.rejects(
        () =>
          service.saveUploadedDocument('m-1', {
            fileName: 'xss.svg',
            base64Data: 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+',
          }),
        BadRequestException,
      );

      await assert.rejects(
        () =>
          service.saveUploadedDocument('m-1', {
            fileName: 'external.png',
            base64Data: 'https://evil.example/shell.png',
          }),
        BadRequestException,
      );

      const pngUrl = 'data:image/png;base64,iVBORw0KGgo=';
      const saved = await service.saveUploadedDocument('m-1', {
        fileName: 'nid.png',
        fileType: 'image/png',
        base64Data: pngUrl,
      });
      assert.equal(saved.url, pngUrl);
      assert.equal(saved.fileName, 'nid.png');
      assert.ok(saved.uploadedAt);
    });

    it('rejects data:image/svg+xml and javascript: in BillingPayoutsService.completePayoutRequest & recordDisbursement', async () => {
      const payoutsService = new BillingPayoutsService(
        {
          findPayoutRequestByIdOrCode: async () => ({
            id: 'pr-1',
            requestCode: 'PR-1',
            merchantId: 'm-1',
            status: 'ACCEPTED',
          }),
          resolveMerchant: async () => ({
            id: 'm-1',
            merchantCode: 'MC-101',
          }),
        } as any,
        {} as any,
        {} as any,
      );

      await assert.rejects(
        () =>
          payoutsService.completePayoutRequest('pr-1', {
            trxId: 'TRX-1',
            proofDocumentUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
          }),
        BadRequestException,
      );

      await assert.rejects(
        () =>
          payoutsService.recordDisbursement({
            merchantId: 'm-1',
            amount: 500,
            proofDocumentUrl: 'javascript:alert(1)',
          }),
        BadRequestException,
      );
    });

    it('rejects unsafe logoUrl in MemoEngineService.createTemplate', async () => {
      const memoService = new MemoEngineService({
        resolveMerchantId: async () => 'm-1',
        findByCode: async () => null,
        create: async (d: any) => d,
      } as any);

      await assert.rejects(
        () =>
          memoService.createTemplate('m-1', {
            name: 'XSS Memo',
            layout: {
              logoUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
              paperSize: MemoPaperSize.A4,
              header: { showLogo: true, storeName: 'Test' },
              fields: {
                showBarcode: true,
                showCourierSlip: true,
                showCustomerNotes: true,
                showSKU: true,
                showUnitPrice: true,
                showTaxTotal: false,
              },
              footer: {},
            } as any,
          }),
        BadRequestException,
      );

      await assert.rejects(
        () =>
          memoService.createTemplate('m-1', {
            name: 'XSS Header Memo',
            layout: {
              paperSize: MemoPaperSize.A4,
              header: {
                showLogo: true,
                storeName: 'Test',
                logoUrl: 'javascript:alert(1)',
              },
              fields: {
                showBarcode: true,
                showCourierSlip: true,
                showCustomerNotes: true,
                showSKU: true,
                showUnitPrice: true,
                showTaxTotal: false,
              },
              footer: {},
            } as any,
          }),
        BadRequestException,
      );
    });
  });

  describe('F-003: No merchant: true Sensitive Data Exposure in Product & Memo Repositories', () => {
    it('ProductRepository.findProductById uses explicit safe merchant select without secret fields', async () => {
      let capturedInclude: any;
      const repo = new ProductRepository({
        product: {
          findFirst: async ({ include }: any) => {
            capturedInclude = include;
            return null;
          },
        },
      } as any);

      await repo.findProductById('prod-1', 'merch-1');
      assert.notEqual(capturedInclude.merchant, true);
      assert.deepEqual(capturedInclude.merchant, {
        select: {
          id: true,
          merchantCode: true,
          businessName: true,
          phone: true,
          location: true,
          logoUrl: true,
          status: true,
        },
      });
    });

    it('MemoEngineRepository.findOrderWithItemsAndMerchant uses explicit safe merchant select', async () => {
      let capturedInclude: any;
      const repo = new MemoEngineRepository({
        order: {
          findUnique: async ({ include }: any) => {
            capturedInclude = include;
            return null;
          },
        },
      } as any);

      await repo.findOrderWithItemsAndMerchant('ord-1');
      assert.notEqual(capturedInclude.merchant, true);
      assert.deepEqual(capturedInclude.merchant, {
        select: {
          id: true,
          merchantCode: true,
          businessName: true,
          email: true,
          phone: true,
          location: true,
          logoUrl: true,
          status: true,
        },
      });
    });
  });

  describe('F-005: Strict DTO Validation across Inbound, Inventory, Billing, MemoEngine, Merchants, Integrations', () => {
    it('validates MemoLayoutDto with legacy/UI top-level fields and rejects unknown properties', async () => {
      const validMemo = await validationPipe.transform(
        {
          memoCode: 'MEMO-PROMO-1',
          name: 'Branded Thermal Slip',
          isDefault: true,
          layout: {
            resellerName: 'Azad Fashion',
            phone: '01711000000',
            address: 'Banani, Dhaka',
            note: 'No return after wash',
            logoUrl: 'https://cdn.example.com/logo.png',
            accentColor: '#f97316',
            paperSize: MemoPaperSize.THERMAL_4X6,
            header: {
              showLogo: true,
              logoUrl: 'https://cdn.example.com/logo.png',
              storeName: 'Azad Fashion',
              phone: '01711000000',
              address: 'Banani, Dhaka',
            },
            fields: {
              showBarcode: true,
              showCustomerNotes: true,
              showSKU: true,
              showUnitPrice: true,
              showTaxTotal: false,
            },
            footer: {
              thankYouMessage: 'Thank you!',
            },
          },
        },
        { type: 'body', metatype: CreateMemoDto },
      );
      assert.equal(validMemo.name, 'Branded Thermal Slip');

      await assert.rejects(
        () =>
          validationPipe.transform(
            {
              name: 'Bad Memo',
              injectedProp: true,
              layout: { paperSize: MemoPaperSize.A4 },
            },
            { type: 'body', metatype: CreateMemoDto },
          ),
        BadRequestException,
      );
    });

    it('validates Inbound, Billing, Inventory, Merchant Upload, and Integrations DTOs', async () => {
      // Valid Billing DTOs with merchantId / merchantCode
      const claim = await validationPipe.transform(
        { merchantCode: 'MC-101', claimAll: true },
        { type: 'body', metatype: ClaimEarningsDto },
      );
      assert.equal(claim.merchantCode, 'MC-101');

      const cancel = await validationPipe.transform(
        { merchantCode: 'MC-101' },
        { type: 'body', metatype: CancelPayoutRequestDto },
      );
      assert.equal(cancel.merchantCode, 'MC-101');

      // Invalid Billing DTOs
      await assert.rejects(
        () =>
          validationPipe.transform(
            { amount: -50, method: 'BKASH', provider: 'bKash', accountNumber: '017' },
            { type: 'body', metatype: CreatePayoutRequestDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          validationPipe.transform(
            { trxId: '', proofDocumentUrl: '' },
            { type: 'body', metatype: CompletePayoutRequestDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          validationPipe.transform(
            { merchantId: '' },
            { type: 'body', metatype: GenerateCycleDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          validationPipe.transform(
            { merchantId: 'm-1', amount: 0 },
            { type: 'body', metatype: RecordDisbursementDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          validationPipe.transform(
            { type: 'EXPENSE', category: 'RENT', title: 'Rent', amount: -10 },
            { type: 'body', metatype: CreateFinanceEntryDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          validationPipe.transform(
            { unknownField: 'hack' },
            { type: 'body', metatype: UpdateFinanceEntryDto },
          ),
        BadRequestException,
      );

      // Inbound DTOs
      await assert.rejects(
        () =>
          validationPipe.transform(
            { carrierName: 'Steadfast', items: [{ variantId: 'v-1', expectedQuantity: 0 }] },
            { type: 'body', metatype: CreateInboundAsnDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          validationPipe.transform(
            {
              items: [
                {
                  variantId: 'v-1',
                  receivedGoodQuantity: 1.5,
                  receivedDamagedQuantity: 0,
                },
              ],
            },
            { type: 'body', metatype: ReceiveInboundShipmentDto },
          ),
        BadRequestException,
      );

      // Inventory DTOs
      await assert.rejects(
        () => validationPipe.transform({ reason: '' }, { type: 'body', metatype: RejectSubmissionDto }),
        BadRequestException,
      );
      await assert.rejects(
        () => validationPipe.transform({ unknown: 1 }, { type: 'body', metatype: ApproveSubmissionDto }),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          validationPipe.transform(
            { proposedSnapshot: 'not-an-object' },
            { type: 'body', metatype: SubmitRevisionDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          validationPipe.transform(
            { requestedQuantity: 0 },
            { type: 'body', metatype: RequestRestockDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          validationPipe.transform(
            { actualQuantity: -1, acceptedQuantity: 0, damagedQuantity: 0, binCode: 'A-1' },
            { type: 'body', metatype: ReceiveRestockDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          validationPipe.transform(
            { requestedQuantity: 1, returnReason: '' },
            { type: 'body', metatype: RequestReturnDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          validationPipe.transform(
            { dispatchedQuantity: 0 },
            { type: 'body', metatype: DispatchReturnDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () => validationPipe.transform({ reason: '' }, { type: 'body', metatype: SuspendProductDto }),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          validationPipe.transform(
            { action: 'INVALID' },
            { type: 'body', metatype: ReviewStockManageRequestDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          validationPipe.transform(
            { badKey: true },
            { type: 'body', metatype: MarkAllNotificationsReadDto },
          ),
        BadRequestException,
      );

      // Merchant Upload DTO requires base64Data
      await assert.rejects(
        () =>
          validationPipe.transform(
            { fileName: 'nid.png', fileType: 'image/png' },
            { type: 'body', metatype: UploadMerchantDocumentDto },
          ),
        BadRequestException,
      );

      // Integrations DTOs
      await assert.rejects(
        () =>
          validationPipe.transform(
            { externalId: 'wc-1', title: 'Shirt', sku: 'TEE', price: -5 },
            { type: 'body', metatype: SyncWooCommerceProductDto },
          ),
        BadRequestException,
      );
      await assert.rejects(
        () =>
          validationPipe.transform(
            { injectedUnexpectedField: true },
            { type: 'body', metatype: WooCommerceOrderWebhookDto },
          ),
        BadRequestException,
      );
    });
  });

  describe('F-008: Inbound Inventory Integrity & Variant Ownership', () => {
    it('rejects non-integer quantities, foreign variants, and variants not in shipment.items', async () => {
      const shipment = {
        id: 'asn-1',
        merchantId: 'merch-1',
        status: 'IN_TRANSIT',
        items: [{ id: 'item-1', variantId: 'var-own-1', expectedQuantity: 10 }],
      };

      const tx: any = {
        $queryRaw: async () => [{ id: 'asn-1' }],
        inboundShipment: {
          findUnique: async () => shipment,
          update: async ({ data }: any) => ({ ...shipment, ...data }),
        },
        productVariant: {
          findFirst: async ({ where }: any) =>
            where.id === 'var-own-1' && where.product?.merchantId === 'merch-1'
              ? { id: 'var-own-1' }
              : null,
        },
        inventoryLocation: {
          upsert: async () => ({ id: 'loc-1', binCode: 'A-01-01' }),
        },
        inboundShipmentItem: { updateMany: async () => ({ count: 1 }) },
        inventoryItem: { upsert: async () => ({}) },
        inventoryAuditLog: { create: async () => ({}) },
      };

      const repo = new InboundRepository({
        $transaction: async (cb: any) => cb(tx),
      } as any);

      // Non-integer quantity rejected
      await assert.rejects(
        () =>
          repo.receiveAndPutawayShipment('asn-1', 'merch-1', 'worker-1', [
            { variantId: 'var-own-1', receivedGoodQuantity: 2.5, receivedDamagedQuantity: 0 },
          ]),
        BadRequestException,
      );

      // Negative quantity rejected
      await assert.rejects(
        () =>
          repo.receiveAndPutawayShipment('asn-1', 'merch-1', 'worker-1', [
            { variantId: 'var-own-1', receivedGoodQuantity: -1, receivedDamagedQuantity: 0 },
          ]),
        BadRequestException,
      );

      // Variant not in shipment items rejected
      await assert.rejects(
        () =>
          repo.receiveAndPutawayShipment('asn-1', 'merch-1', 'worker-1', [
            { variantId: 'var-foreign-999', receivedGoodQuantity: 5, receivedDamagedQuantity: 0 },
          ]),
        BadRequestException,
      );

      // Valid integer quantities for own shipment item succeed
      const ok = await repo.receiveAndPutawayShipment('asn-1', 'merch-1', 'worker-1', [
        { variantId: 'var-own-1', receivedGoodQuantity: 8, receivedDamagedQuantity: 2 },
      ]);
      assert.equal(ok.status, 'COMPLETED');
    });
  });

  describe('F-010: Deterministic Deadlock-Safe Locking Order in StockReservationRepository', () => {
    it('locks variants in ascending variantId order and inventory_items in ascending id order', async () => {
      const lockedOrder: string[] = [];
      const sqlStatements: string[] = [];

      const tx: any = {
        $queryRaw: async (strings: TemplateStringsArray, ...values: any[]) => {
          const sql = strings.join('?');
          sqlStatements.push(sql);
          const vid = String(values[0]);
          lockedOrder.push(vid);
          return [{ id: `inv-${vid}`, quantity_available: 10 }];
        },
        $executeRaw: async () => 1,
        inventoryAuditLog: { create: async () => ({}) },
      };

      const repo = new StockReservationRepository({
        $transaction: async (cb: any) => cb(tx),
      } as any);

      // Caller supplies Z before A
      await repo.reserveStockAtomically(
        [
          { variantId: 'var-Z', quantity: 2 },
          { variantId: 'var-A', quantity: 1 },
        ],
        'merch-1',
        'ord-1',
      );

      assert.deepEqual(lockedOrder, ['var-A', 'var-Z']);
      assert.ok(sqlStatements.every((s) => /ORDER BY id ASC/i.test(s) && /FOR UPDATE/i.test(s)));
    });
  });

  describe('F-012: Integrations Multi-Tenant SKU Scoping & 501 Webhook Contract', () => {
    it('prefixes synced WooCommerce SKUs with [MERCHANT_CODE]- and filters lookups by product.merchantId', async () => {
      const merchants = new Map<string, { id: string; merchantCode: string }>([
        ['m-1', { id: 'm-1', merchantCode: 'MC-101' }],
        ['m-2', { id: 'm-2', merchantCode: 'MC-102' }],
      ]);
      const createdUpserts: any[] = [];
      const variantLookups: any[] = [];

      const repo = new IntegrationsRepository({
        merchant: {
          findUnique: async ({ where }: any) => merchants.get(where.id) || null,
        },
        productVariant: {
          findFirst: async (args: any) => {
            variantLookups.push(args.where);
            return null;
          },
        },
        product: {
          upsert: async (args: any) => {
            createdUpserts.push(args);
            return args.create;
          },
        },
      } as any);

      await repo.upsertWooCommerceProduct('m-1', {
        externalId: 'wc-10',
        title: 'Classic Tee',
        sku: 'TEE-01',
        price: 500,
      });
      await repo.upsertWooCommerceProduct('m-2', {
        externalId: 'wc-10',
        title: 'Classic Tee',
        sku: 'TEE-01',
        price: 550,
      });

      assert.equal(variantLookups[0].sku, 'MC-101-TEE-01');
      assert.deepEqual(variantLookups[0].product, { merchantId: 'm-1' });
      assert.equal(variantLookups[1].sku, 'MC-102-TEE-01');
      assert.deepEqual(variantLookups[1].product, { merchantId: 'm-2' });

      assert.equal(createdUpserts[0].create.variants.create.sku, 'MC-101-TEE-01');
      assert.equal(createdUpserts[1].create.variants.create.sku, 'MC-102-TEE-01');
    });

    it('IntegrationsService.processWooCommerceOrder retains documented 501 NotImplementedException', async () => {
      const service = new IntegrationsService({} as any);
      const controller = new IntegrationsController(service);
      await assert.rejects(
        () => controller.receiveOrderWebhook({ merchant: { id: 'm-1' } }, { externalId: 'WC-1' }),
        NotImplementedException,
      );
    });
  });

  describe('F-015: InventoryLifecycleRepository.submitRevision State & Tenant Enforcement', () => {
    it('rejects submitRevision when editState is EDIT_REQUESTED, product is REJECTED, or merchantId mismatches', async () => {
      const makeRepo = (productOverride: Record<string, any>) => {
        const product = {
          id: 'prod-1',
          merchantId: 'merch-1',
          baseSku: 'SKU-1',
          title: 'Product 1',
          status: 'APPROVED',
          lifecycleStatus: 'ACTIVE',
          editState: 'NONE',
          isSuspended: false,
          variants: [],
          ...productOverride,
        };
        const tx: any = {
          product: {
            findUnique: async () => product,
            findFirst: async () => product,
          },
        };
        return new InventoryLifecycleRepository(
          { $transaction: async (cb: any) => cb(tx) } as any,
          { findProductById: async () => product } as any,
        );
      };

      await assert.rejects(
        () => makeRepo({ editState: 'EDIT_REQUESTED' }).submitRevision('prod-1', 'merch-1', { title: 'X' }),
        BadRequestException,
      );
      await assert.rejects(
        () => makeRepo({ status: 'REJECTED' }).submitRevision('prod-1', 'merch-1', { title: 'X' }),
        BadRequestException,
      );
      await assert.rejects(
        () => makeRepo({}).submitRevision('prod-1', 'merch-other', { title: 'X' }),
        ForbiddenException,
      );
    });
  });

  describe('F-021: NotificationsService Webhook Queue Dispatch & In-App Persistence', () => {
    it('enqueues BullMQ webhook job when merchant has webhookUrl and persists inAppNotification', async () => {
      const enqueued: any[] = [];
      const persistedNotifs: any[] = [];

      const queueService: any = {
        enqueueWebhook: async (merchantId: string, event: string, payload: any) => {
          enqueued.push({ merchantId, event, payload });
        },
      };
      const prisma: any = {
        merchant: {
          findUnique: async ({ where }: any) =>
            where.id === 'm-with-hook'
              ? { id: 'm-with-hook', webhookUrl: 'https://merchant.example.com/hook' }
              : { id: 'm-no-hook', webhookUrl: null },
        },
        inAppNotification: {
          create: async ({ data }: any) => {
            persistedNotifs.push(data);
            return data;
          },
        },
      };

      const svc = new NotificationsService(queueService, prisma);

      await svc.dispatch({
        merchantId: 'm-with-hook',
        event: 'order.created',
        data: { orderId: 'ord-1' },
      });
      await svc.dispatch({
        merchantId: 'm-no-hook',
        event: 'order.created',
        data: { orderId: 'ord-2' },
      });
      await svc.sendInApp('m-with-hook', 'Order Created', 'Order #1 was created');

      assert.equal(enqueued.length, 1);
      assert.deepEqual(enqueued[0], {
        merchantId: 'm-with-hook',
        event: 'order.created',
        payload: { orderId: 'ord-1' },
      });

      assert.equal(persistedNotifs.length, 1);
      assert.equal(persistedNotifs[0].merchantId, 'm-with-hook');
      assert.equal(persistedNotifs[0].title, 'Order Created');
      assert.equal(persistedNotifs[0].recipientRole, UserRole.MERCHANT);
    });
  });
});
