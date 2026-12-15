import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import { BadRequestException, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { CourierProvider, MemoPaperSize, UserRole } from '@fulfillio/contracts';
import { SteadfastAdapter } from '../shipping/adapters/steadfast.adapter';
import { PathaoAdapter } from '../shipping/adapters/pathao.adapter';
import { RedxAdapter } from '../shipping/adapters/redx.adapter';
import { ShippingService } from '../shipping/shipping.service';
import { encryptString } from '../shipping/crypto/credential-cipher';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { AuthService } from './auth.service';
import { StaffService } from '../staff/staff.service';
import { StaffRepository } from '../staff/staff.repository';
import { computeOrderEarningNumbers } from '../billing/billing-helpers';
import { validateOutboundWebhookUrl } from '../../common/utils/webhook-url.util';
import { SubmitStockManageRequestDto } from '../inventory/dto/inventory.dto';
import { CreateOrderDto } from '../orders/dto/order.dto';
import { compileInvoiceHtml } from '../../../../worker/src/templates/invoice.html';

function makeExecutionContext(request: any) {
  return {
    getType: () => 'http',
    getHandler: () => (() => {}),
    getClass: () => class DummyController {},
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
    }),
  } as any;
}

describe('Codebase Audit Fixes — Regression Suite', () => {
  describe('Courier Webhook Fail-Closed Verification & Secret Preservation', () => {
    it('fails closed in Steadfast, Pathao, and RedX adapters when webhookSecret is unset', () => {
      const baseCfg: any = {
        provider: CourierProvider.STEADFAST,
        baseUrl: 'https://portal.packzy.com/api/v1',
        credentials: {},
        webhookSecret: '',
      };

      assert.equal(new SteadfastAdapter().verifyWebhook(baseCfg, '{}', {}).valid, false);
      assert.equal(
        new PathaoAdapter().verifyWebhook({ ...baseCfg, provider: CourierProvider.PATHAO }, '{}', {}).valid,
        false,
      );
      assert.equal(
        new RedxAdapter().verifyWebhook({ ...baseCfg, provider: CourierProvider.REDX }, '{}', {}).valid,
        false,
      );
    });

    it('accepts valid HMAC / token signatures with timing-safe comparison', () => {
      const secret = 'whsec_test_secret_123456';
      const rawBody = JSON.stringify({ consignment_id: 99, status: 'delivered' });
      const hmac = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

      const steadfast = new SteadfastAdapter();
      assert.equal(
        steadfast.verifyWebhook(
          { provider: CourierProvider.STEADFAST, baseUrl: '', credentials: {}, webhookSecret: secret } as any,
          rawBody,
          { 'x-signature': hmac },
        ).valid,
        true,
      );
      assert.equal(
        steadfast.verifyWebhook(
          { provider: CourierProvider.STEADFAST, baseUrl: '', credentials: {}, webhookSecret: secret } as any,
          rawBody,
          { 'x-signature': '0'.repeat(hmac.length) },
        ).valid,
        false,
      );

      const pathao = new PathaoAdapter();
      assert.equal(
        pathao.verifyWebhook(
          { provider: CourierProvider.PATHAO, baseUrl: '', credentials: {}, webhookSecret: secret } as any,
          rawBody,
          { 'x-pathao-signature': secret },
        ).valid,
        true,
      );

      const redx = new RedxAdapter();
      assert.equal(
        redx.verifyWebhook(
          { provider: CourierProvider.REDX, baseUrl: '', credentials: {}, webhookSecret: secret } as any,
          rawBody,
          { 'api-access-token': `Bearer ${secret}` },
        ).valid,
        true,
      );
    });

    it('rejects invalid webhook signatures WITHOUT poisoning idempotencyKey in webhook logs', async () => {
      const loggedEntries: any[] = [];
      const mockRepo: any = {
        findIntegrationByProvider: async () => ({
          provider: CourierProvider.STEADFAST,
          status: 'CONNECTED',
          isSandbox: false,
          baseUrl: 'https://portal.packzy.com/api/v1',
          encryptedCredentials: null,
          webhookSecret: encryptString('real-secret-token'),
        }),
        findWebhookLogByIdempotencyKey: async () => null,
        createWebhookLog: async (data: any) => {
          loggedEntries.push(data);
          return { id: 'log-1', ...data };
        },
      };

      const steadfast = new SteadfastAdapter();
      const service = new ShippingService(
        mockRepo,
        { getAdapter: () => steadfast } as any,
        {} as any,
      );

      const raw = JSON.stringify({ consignment_id: 123, status: 'delivered' });
      await assert.rejects(
        () =>
          service.processCourierWebhook(
            CourierProvider.STEADFAST,
            { consignment_id: 123, status: 'delivered' },
            raw,
            { 'x-signature': 'forged', 'idempotency-key': 'idem-key-1' },
          ),
        UnauthorizedException,
      );

      assert.equal(loggedEntries.length, 1);
      assert.equal(loggedEntries[0].signatureValid, false);
      assert.equal(loggedEntries[0].idempotencyKey, null);
    });

    it('preserves saved webhookSecret when upsertIntegration receives blank webhookSecret', async () => {
      let persistedPayload: any = null;
      const existingEncryptedSecret = encryptString('existing_secret_abc123');
      const mockRepo: any = {
        findIntegrationByProvider: async () => ({
          provider: CourierProvider.STEADFAST,
          displayName: 'Steadfast Courier',
          status: 'CONNECTED',
          isSandbox: false,
          baseUrl: 'https://portal.packzy.com/api/v1',
          encryptedCredentials: null,
          webhookSecret: existingEncryptedSecret,
        }),
        upsertIntegration: async (_provider: any, data: any) => {
          persistedPayload = data;
          return {
            id: 'int-1',
            provider: CourierProvider.STEADFAST,
            displayName: 'Steadfast Courier',
            status: 'CONNECTED',
            isSandbox: false,
            baseUrl: 'https://portal.packzy.com/api/v1',
            webhookSecret: existingEncryptedSecret,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
        },
        countActiveConsignmentsByProvider: async () => ({}),
      };

      const steadfast = new SteadfastAdapter();
      const service = new ShippingService(
        mockRepo,
        { getAdapter: () => steadfast } as any,
        {} as any,
      );

      await service.upsertIntegration(CourierProvider.STEADFAST, {
        webhookSecret: '',
        insideDhakaRate: 60,
      });

      assert.equal(persistedPayload.webhookSecret, undefined);
    });
  });

  describe('JwtAuthGuard Live Subject Verification', () => {
    const mockConfig: any = { get: () => 'dev-secret' };

    it('rejects deactivated staff/users even with a valid unexpired JWT', async () => {
      const mockJwt: any = {
        verifyAsync: async () => ({ sub: 'usr-disabled', role: UserRole.WAREHOUSE_OPERATOR }),
      };
      const mockPrisma: any = {
        user: {
          findUnique: async () => ({ id: 'usr-disabled', isActive: false, role: UserRole.WAREHOUSE_OPERATOR }),
        },
      };
      const guard = new JwtAuthGuard(mockJwt, mockConfig, mockPrisma);
      await assert.rejects(
        () => guard.canActivate(makeExecutionContext({ headers: { authorization: 'Bearer tok' } })),
        UnauthorizedException,
      );
    });

    it('rejects suspended merchant accounts even with a valid unexpired JWT', async () => {
      const mockJwt: any = {
        verifyAsync: async () => ({
          sub: 'usr-m1',
          merchantId: 'mrc-suspended',
          merchantCode: 'MC-999',
          role: UserRole.MERCHANT,
        }),
      };
      const mockPrisma: any = {
        user: {
          findUnique: async () => ({ id: 'usr-m1', isActive: true, role: UserRole.MERCHANT }),
        },
        merchant: {
          findUnique: async () => ({ status: 'SUSPENDED' }),
        },
      };
      const guard = new JwtAuthGuard(mockJwt, mockConfig, mockPrisma);
      await assert.rejects(
        () => guard.canActivate(makeExecutionContext({ headers: { authorization: 'Bearer tok' } })),
        UnauthorizedException,
      );
    });
  });

  describe('Worker PIN bcrypt Verification & Staff Exposure Protection', () => {
    it('verifies bcrypt-hashed workerPin in AuthService.loginWithWorkerPin and rejects wrong PIN', async () => {
      const hashedPin = await bcrypt.hash('4829', 10);
      const mockAuthRepo: any = {
        findOperatorByCodeOrEmail: async (code: string) =>
          code === 'STF-001'
            ? {
                id: 'usr-op-1',
                staffCode: 'STF-001',
                email: 'op@fulfillio.online',
                name: 'Operator One',
                role: UserRole.WAREHOUSE_OPERATOR,
                isActive: true,
                workerPin: hashedPin,
              }
            : null,
        touchLastActive: async () => ({}),
      };
      const mockJwt: any = { signAsync: async () => 'signed-jwt-token' };
      const mockConfig: any = { get: () => 'dev-secret' };

      const authService = new AuthService(mockAuthRepo, mockJwt, mockConfig);
      const ok = await authService.loginWithWorkerPin('STF-001', '4829');
      assert.equal(ok.accessToken, 'signed-jwt-token');
      assert.equal(ok.user.staffCode, 'STF-001');

      await assert.rejects(() => authService.loginWithWorkerPin('STF-001', '9999'), UnauthorizedException);
    });

    it('strips workerPin from StaffService DTO output and scopes StaffRepository.findMany to staff roles', async () => {
      let queryCalls = 0;
      let capturedWhere: any = null;
      const mockPrisma: any = {
        user: {
          findMany: async ({ where }: any) => {
            queryCalls += 1;
            capturedWhere = where;
            return [];
          },
          count: async () => 0,
        },
      };
      const staffRepo = new StaffRepository(mockPrisma);

      // Explicitly requesting SUPER_ADMIN or MERCHANT must immediately return [] without querying Prisma
      const blocked = await staffRepo.findMany({ role: UserRole.SUPER_ADMIN });
      assert.deepEqual(blocked, []);
      assert.equal(queryCalls, 0);

      // Unfiltered staff listing strictly scopes to WAREHOUSE_OPERATOR + COURIER_AGENT
      await staffRepo.findMany({});
      assert.equal(queryCalls, 1);
      assert.deepEqual(capturedWhere.role, {
        in: [UserRole.WAREHOUSE_OPERATOR, UserRole.COURIER_AGENT],
      });

      const staffService = new StaffService(
        {
          findById: async () => ({
            id: 'stf-1',
            staffCode: 'STF-001',
            name: 'Worker',
            email: 'w@fulfillio.online',
            role: UserRole.WAREHOUSE_OPERATOR,
            workerPin: '$2b$10$secretHashValue',
            isActive: true,
            assignedBins: [],
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
          findAssignedOrdersForStaff: async () => [],
          findHandledOrdersForStaff: async () => [],
          findRecentActivitiesForStaff: async () => [],
          getBatchStaffStats: async () => new Map(),
          findStaffOrdersAndActivities: async () => ({
            assignedOrders: [],
            handledOrders: [],
            activities: [],
          }),
          getStaffWorkloadStats: async () => new Map(),
        } as any,
      );

      const detail = await staffService.getStaffProfile('stf-1');
      assert.equal(detail.profile.workerPin, null);
    });
  });

  describe('Multi-Tenant Billing Transaction Reference & Inventory DTO Compatibility', () => {
    it('generates distinct transactionRef values for two merchants sharing externalOrderId #1001', () => {
      const m1 = computeOrderEarningNumbers(
        { id: '11111111-aaaa-bbbb-cccc-000000000001', merchantId: 'm-1', externalOrderId: '#1001', totalAmount: 1500, items: [] },
        { merchantCode: 'MC-101', baseHandlingFee: 50 },
      );
      const m2 = computeOrderEarningNumbers(
        { id: '22222222-dddd-eeee-ffff-000000000002', merchantId: 'm-2', externalOrderId: '#1001', totalAmount: 1500, items: [] },
        { merchantCode: 'MC-202', baseHandlingFee: 50 },
      );

      assert.notEqual(m1.transactionRef, m2.transactionRef);
      assert.ok(m1.transactionRef.includes('MC101'));
      assert.ok(m2.transactionRef.includes('MC202'));
    });

    it('accepts StockAdjustmentItemDto with previousQuantity under strict ValidationPipe', async () => {
      const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
      const payload = {
        operationType: 'ADJUST',
        adjustments: [{ variantId: 'var-1', newQuantity: 25, previousQuantity: 20 }],
      };
      const transformed = await pipe.transform(payload, {
        type: 'body',
        metatype: SubmitStockManageRequestDto,
      });
      assert.equal(transformed.adjustments[0].previousQuantity, 20);
      assert.equal(transformed.adjustments[0].newQuantity, 25);
    });
  });

  describe('SSRF IPv6-Mapped Address Protection & Invoice HTML XSS Escaping', () => {
    it('blocks IPv4-mapped IPv6, NAT64, and cloud metadata IPv6 URLs', async () => {
      const blockedUrls = [
        'https://[::ffff:127.0.0.1]/webhook',
        'https://[::ffff:7f00:1]/webhook',
        'https://[::ffff:169.254.169.254]/latest/meta-data/',
        'https://[::ffff:a9fe:a9fe]/latest/meta-data/',
        'https://[64:ff9b::10.0.0.1]/hook',
        'https://[2002:0a00:0001::1]/hook',
        'https://[fc00::1]/hook',
      ];
      for (const url of blockedUrls) {
        await assert.rejects(
          () => validateOutboundWebhookUrl(url),
          BadRequestException,
          `Expected ${url} to be blocked`,
        );
      }
    });

    it('escapes HTML/script/style injection payloads in compiled invoice HTML', () => {
      const html = compileInvoiceHtml({
        orderId: 'ORD-100<script>alert(1)</script>',
        memoCode: 'MEMO-DEFAULT',
        template: {
          paperSize: MemoPaperSize.THERMAL_4X6,
          header: {
            showLogo: false,
            storeName: '<b>Shop</b>',
            brandColor: '#123456;}</style><script>alert(2)</script>',
            phone: '01700',
            address: 'Dhaka',
          },
          fields: {
            showBarcode: true,
            showCourierSlip: true,
            showCustomerNotes: true,
            showSKU: true,
            showUnitPrice: true,
            showTaxTotal: true,
          },
          footer: {
            terms: '<img src=x onerror=alert(3)>',
            thankYouMessage: 'Thank you <script>x</script>',
          },
        },
        merchant: { name: '<b>Shop</b>', phone: '01700', address: 'Dhaka' },
        customer: {
          name: '<script>fetch("http://169.254.169.254")</script>',
          phone: '01800',
          address: '<iframe src="file:///etc/passwd"></iframe>',
          city: 'Dhaka',
        },
        items: [{ productTitle: '<svg onload=alert(4)>', sku: 'SKU-1', quantity: 1, unitPrice: 500, total: 500 }],
        financials: { totalAmount: 500, codAmount: 500 },
        compiledAt: '2026-12-04',
      });

      assert.equal(html.includes('<script>'), false);
      assert.equal(html.includes('<iframe'), false);
      assert.equal(html.includes('<svg onload'), false);
      assert.equal(html.includes('<img src=x'), false);
      assert.ok(html.includes('&lt;script&gt;'));
      assert.ok(html.includes('&lt;img src=x'));
      assert.ok(html.includes('#1e3a8a')); // Fallback color when brandColor injection attempted
    });
  });

  describe('Split Optional Order Notes (personalNote vs courierNote)', () => {
    it('validates CreateOrderDto with both optional notes omitted and with both notes provided', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      });

      const withoutNotes = await pipe.transform(
        {
          customerName: 'Amina Begum',
          customerPhone: '01711000111',
          customerAddress: 'Dhanmondi, Dhaka',
          memoCode: 'MEMO-DEFAULT',
          items: [{ sku: 'SKU-1', quantity: 1, unitPrice: 800 }],
        },
        { type: 'body', metatype: CreateOrderDto },
      );
      assert.equal(withoutNotes.personalNote, undefined);
      assert.equal(withoutNotes.courierNote, undefined);

      const withSplitNotes = await pipe.transform(
        {
          customerName: 'Amina Begum',
          customerPhone: '01711000111',
          customerAddress: 'Dhanmondi, Dhaka',
          memoCode: 'MEMO-DEFAULT',
          personalNote: 'Happy Birthday Apa! Enjoy the gift.',
          courierNote: 'Call before delivery, deliver after 5 PM',
          items: [{ sku: 'SKU-1', quantity: 1, unitPrice: 800 }],
        },
        { type: 'body', metatype: CreateOrderDto },
      );
      assert.equal(withSplitNotes.personalNote, 'Happy Birthday Apa! Enjoy the gift.');
      assert.equal(withSplitNotes.courierNote, 'Call before delivery, deliver after 5 PM');
    });

    it('sends ONLY courierNote to courier portal and NEVER leaks personalNote', () => {
      const service = new ShippingService({} as any, {} as any, {} as any, {} as any, {} as any);
      const buildBookInput = (service as any).buildBookInputFromOrder.bind(service);

      // Case 1: Both personalNote and courierNote present -> courier receives courierNote ONLY
      const bothInput = buildBookInput({
        id: 'ORD-501',
        externalOrderId: 'ORD-501',
        customerName: 'Tanvir',
        customerPhone: '01700112233',
        customerAddress: 'Mirpur, Dhaka',
        codAmount: 1200,
        personalNote: 'Secret birthday surprise message inside box!',
        courierNote: 'Call 15 mins before arrival',
        items: [{ productTitle: 'Hoodie', quantity: 1 }],
      });
      assert.equal(bothInput.note, 'Call 15 mins before arrival');
      assert.equal(bothInput.note.includes('birthday'), false);

      // Case 2: Only personalNote present (no courierNote) -> courier receives generic ref, NEVER personalNote
      const personalOnlyInput = buildBookInput({
        id: 'ORD-502',
        externalOrderId: 'ORD-502',
        customerName: 'Tanvir',
        customerPhone: '01700112233',
        customerAddress: 'Mirpur, Dhaka',
        codAmount: 1200,
        personalNote: 'Private personal note for gift recipient',
        courierNote: null,
        notes: null,
        items: [{ productTitle: 'Hoodie', quantity: 1 }],
      });
      assert.equal(personalOnlyInput.note, 'Fulfillio Order ORD-502');
      assert.equal(personalOnlyInput.note.includes('Private personal note'), false);
    });

    it('renders escaped courierNote on compiled PDF invoice only when present and omits when empty', () => {
      const baseData = {
        orderId: 'ORD-701',
        memoCode: 'MEMO-DEFAULT',
        template: {
          paperSize: MemoPaperSize.THERMAL_4X6,
          header: { showLogo: false, storeName: 'Fulfillio Store', phone: '01700', address: 'Dhaka' },
          fields: {
            showBarcode: true,
            showCourierSlip: true,
            showCustomerNotes: true,
            showSKU: true,
            showUnitPrice: true,
            showTaxTotal: false,
          },
          footer: { thankYouMessage: 'Thanks!' },
        },
        merchant: { name: 'Fulfillio Store', phone: '01700', address: 'Dhaka' },
        customer: { name: 'Rafi', phone: '01800', address: 'Banani, Dhaka', city: 'Dhaka' },
        items: [{ productTitle: 'Jacket', sku: 'SKU-J1', quantity: 1, unitPrice: 1500, total: 1500 }],
        financials: { totalAmount: 1500, codAmount: 1500 },
        compiledAt: '2026-12-05',
      };

      const htmlWithoutNote = compileInvoiceHtml(baseData);
      assert.equal(htmlWithoutNote.includes('Courier Delivery Note'), false);

      const htmlWithCourierNote = compileInvoiceHtml({
        ...baseData,
        courierNote: 'Call before delivery <script>alert(1)</script>',
      });
      assert.ok(htmlWithCourierNote.includes('Courier Delivery Note'));
      assert.ok(htmlWithCourierNote.includes('Call before delivery &lt;script&gt;alert(1)&lt;/script&gt;'));
      assert.equal(htmlWithCourierNote.includes('<script>alert(1)</script>'), false);
    });

    it('renders escaped template.note and omits hardcoded fallback text when no note or footer is set', () => {
      const baseTemplate = {
        paperSize: MemoPaperSize.A4,
        header: { showLogo: false, storeName: 'Clean Store', phone: '01700', address: 'Dhaka' },
        fields: {
          showBarcode: true,
          showCourierSlip: false,
          showCustomerNotes: false,
          showSKU: true,
          showUnitPrice: true,
          showTaxTotal: false,
        },
        footer: {},
      };

      const htmlEmptyNote = compileInvoiceHtml({
        orderId: 'ORD-801',
        memoCode: 'MEMO-CLEAN',
        template: baseTemplate,
        merchant: { name: 'Clean Store', phone: '01700', address: 'Dhaka' },
        customer: { name: 'Sadia', phone: '01800', address: 'Mirpur, Dhaka' },
        items: [{ productTitle: 'Bag', sku: 'SKU-BAG', quantity: 1, unitPrice: 700, total: 700 }],
        financials: { totalAmount: 700, codAmount: 700 },
        compiledAt: '2026-12-15',
      });
      assert.equal(htmlEmptyNote.includes('Thank you for shopping with us!'), false);

      const htmlWithTemplateNote = compileInvoiceHtml({
        orderId: 'ORD-802',
        memoCode: 'MEMO-CLEAN',
        template: {
          ...baseTemplate,
          note: 'No return after seal broken <script>alert(9)</script>',
        },
        merchant: { name: 'Clean Store', phone: '01700', address: 'Dhaka' },
        customer: { name: 'Sadia', phone: '01800', address: 'Mirpur, Dhaka' },
        items: [{ productTitle: 'Bag', sku: 'SKU-BAG', quantity: 1, unitPrice: 700, total: 700 }],
        financials: { totalAmount: 700, codAmount: 700 },
        compiledAt: '2026-12-15',
      });
      assert.ok(
        htmlWithTemplateNote.includes(
          'No return after seal broken &lt;script&gt;alert(9)&lt;/script&gt;',
        ),
      );
      assert.equal(htmlWithTemplateNote.includes('<script>alert(9)</script>'), false);
      assert.equal(htmlWithTemplateNote.includes('Thank you for shopping with us!'), false);
    });

    it('renders dedicated single-column POS_80MM receipt layout with 80mm auto @page, escaped template.note, and XSS escaping', () => {
      const htmlPos80 = compileInvoiceHtml({
        orderId: 'ORD-POS-80',
        memoCode: 'MEMO-POS',
        template: {
          paperSize: MemoPaperSize.POS_80MM,
          note: 'Exchange within 3 days <script>alert(7)</script>',
          header: {
            showLogo: false,
            storeName: '<b>POS Store</b>',
            brandColor: '#1e3a8a;}</style><script>alert(8)</script>',
            phone: '01711223344',
            email: 'pos@store.test',
            address: 'Banani, Dhaka',
          },
          fields: {
            showBarcode: true,
            showCourierSlip: false,
            showCustomerNotes: true,
            showSKU: true,
            showUnitPrice: true,
            showTaxTotal: false,
          },
          footer: {},
        },
        merchant: { name: 'POS Store', phone: '01711223344', address: 'Banani, Dhaka' },
        customer: {
          name: 'Tariq <script>alert(10)</script>',
          phone: '01811223344',
          address: 'Road 11, Banani',
          city: 'Dhaka',
        },
        items: [
          {
            productTitle: 'Linen Shirt <img src=x onerror=alert(11)>',
            sku: 'SKU-LS-1',
            quantity: 2,
            unitPrice: 850,
            total: 1700,
          },
        ],
        financials: {
          subtotal: 1700,
          deliveryFee: 60,
          totalAmount: 1760,
          codAmount: 1760,
        },
        courierNote: 'Ring bell twice',
        compiledAt: '2026-12-15',
      });

      assert.ok(htmlPos80.includes('size: 80mm auto;'));
      assert.ok(htmlPos80.includes('max-width: 78mm;'));
      assert.ok(htmlPos80.includes('pos-item-row'));
      assert.ok(htmlPos80.includes('pos-deliver-box'));
      assert.ok(htmlPos80.includes('Exchange within 3 days &lt;script&gt;alert(7)&lt;/script&gt;'));
      assert.ok(htmlPos80.includes('Courier Delivery Note'));
      assert.ok(htmlPos80.includes('&lt;b&gt;POS Store&lt;/b&gt;'));
      assert.ok(htmlPos80.includes('#1e3a8a'));
      assert.equal(htmlPos80.includes('<script>'), false);
      assert.equal(htmlPos80.includes('<img src=x'), false);
      assert.equal(htmlPos80.includes('Thank you for shopping with us!'), false);
    });
  });
});
