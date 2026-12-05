import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { UserRole } from '@fulfillio/contracts';
import { HttpExceptionFilter } from './http-exception.filter';
import { OrderController } from '../../modules/orders/order.controller';
import { BulkCreateOrdersDto, CreateOrderDto } from '../../modules/orders/dto/order.dto';
import { CreateProductDto } from '../../modules/inventory/dto/inventory.dto';
import { ConfigureWebhookDto } from '../../modules/merchants/dto/merchant.dto';
import { BookConsignmentDto } from '../../modules/shipping/dto/shipping.dto';

function makeHttpHost(method = 'POST', url = '/api/orders') {
  let capturedStatus = 0;
  let capturedBody: any = null;

  const response = {
    status(code: number) {
      capturedStatus = code;
      return this;
    },
    json(payload: any) {
      capturedBody = payload;
      return this;
    },
  };

  const request = { method, url };

  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as any;

  return {
    host,
    getStatus: () => capturedStatus,
    getBody: () => capturedBody,
  };
}

describe('Phase 2: Global HttpExceptionFilter & Prisma Error Mapping', () => {
  const filter = new HttpExceptionFilter();

  it('preserves real HttpException status codes (401, 403, 404, 409) with structured payload', () => {
    const cases: Array<[Error, number, string]> = [
      [new UnauthorizedException('Invalid token'), 401, 'UNAUTHORIZED'],
      [new ForbiddenException('Tenant mismatch'), 403, 'FORBIDDEN'],
      [new NotFoundException('Order not found'), 404, 'NOT_FOUND'],
      [new ConflictException('Insufficient stock'), 409, 'CONFLICT'],
    ];

    for (const [err, expectedStatus, expectedCode] of cases) {
      const { host, getStatus, getBody } = makeHttpHost('POST', '/api/orders');
      filter.catch(err, host);

      assert.equal(getStatus(), expectedStatus);
      const body = getBody();
      assert.equal(body.statusCode, expectedStatus);
      assert.equal(body.errorCode, expectedCode);
      assert.equal(body.path, '/api/orders');
      assert.ok(typeof body.timestamp === 'string' && body.timestamp.length > 0);
      assert.ok(body.message);
    }
  });

  it('marks class-validator 400 array responses as VALIDATION_ERROR', () => {
    const { host, getStatus, getBody } = makeHttpHost('POST', '/api/orders');
    filter.catch(
      new BadRequestException(['customerName is required', 'items must contain at least 1 elements']),
      host,
    );

    assert.equal(getStatus(), 400);
    const body = getBody();
    assert.equal(body.statusCode, 400);
    assert.equal(body.errorCode, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(body.message));
  });

  it('maps Prisma P2002 -> 409, P2025 -> 404, P2003 -> 400', () => {
    const p2002 = Object.assign(new Error('Unique constraint failed'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2002',
      meta: { target: ['merchantId', 'baseSku'] },
    });
    const h1 = makeHttpHost('POST', '/api/inventory/products');
    filter.catch(p2002, h1.host);
    assert.equal(h1.getStatus(), 409);
    assert.equal(h1.getBody().errorCode, 'UNIQUE_CONSTRAINT_VIOLATION');
    assert.match(String(h1.getBody().message), /merchantId, baseSku/);

    const p2025 = Object.assign(new Error('Record to update not found'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2025',
      meta: { cause: 'Record to update not found.' },
    });
    const h2 = makeHttpHost('PATCH', '/api/orders/missing');
    filter.catch(p2025, h2.host);
    assert.equal(h2.getStatus(), 404);
    assert.equal(h2.getBody().errorCode, 'RECORD_NOT_FOUND');

    const p2003 = Object.assign(new Error('Foreign key constraint failed'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2003',
      meta: { field_name: 'variantId' },
    });
    const h3 = makeHttpHost('POST', '/api/orders');
    filter.catch(p2003, h3.host);
    assert.equal(h3.getStatus(), 400);
    assert.equal(h3.getBody().errorCode, 'FOREIGN_KEY_CONSTRAINT_FAILED');
    assert.match(String(h3.getBody().message), /variantId/);
  });

  it('maps unexpected errors to 500 INTERNAL_SERVER_ERROR', () => {
    const { host, getStatus, getBody } = makeHttpHost('POST', '/api/orders');
    filter.catch(new Error('Unexpected database socket reset'), host);

    assert.equal(getStatus(), 500);
    assert.equal(getBody().statusCode, 500);
    assert.equal(getBody().errorCode, 'INTERNAL_SERVER_ERROR');
  });
});

describe('Phase 2: OrderController.ingestOrder() Exception Preservation', () => {
  const merchantReq = {
    user: { merchantId: 'mrc-1', role: UserRole.MERCHANT },
    headers: {},
  };

  it('rethrows NotFoundException, ConflictException, UnauthorizedException, and raw Error without wrapping into 400', async () => {
    const errors = [
      new UnauthorizedException('Expired API key'),
      new ForbiddenException('Merchant suspended'),
      new NotFoundException('Merchant not found'),
      new ConflictException('Insufficient stock for SKU'),
      new Error('Unexpected DB failure'),
    ];

    for (const err of errors) {
      const mockService: any = {
        createOrder: async () => {
          throw err;
        },
      };
      const controller = new OrderController(mockService);
      await assert.rejects(
        () =>
          controller.ingestOrder(merchantReq, {
            customerName: 'Nafis',
            customerPhone: '01711000000',
            customerAddress: 'Dhaka',
            memoCode: 'MEMO-DEFAULT',
            items: [{ sku: 'SKU-1', quantity: 1 }],
          }),
        (thrown: any) => thrown === err,
      );
    }
  });
});

describe('Phase 2: Strict DTO Validation via NestJS ValidationPipe', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  it('rejects CreateOrderDto when required fields are missing or items is empty', async () => {
    await assert.rejects(
      () =>
        pipe.transform(
          {
            customerName: '',
            customerPhone: '01711000000',
            customerAddress: 'Dhaka',
            memoCode: 'MEMO-DEFAULT',
            items: [],
          },
          { type: 'body', metatype: CreateOrderDto },
        ),
      BadRequestException,
    );
  });

  it('rejects CreateOrderDto when quantity < 1, unitPrice < 0, or unknown properties are present', async () => {
    await assert.rejects(
      () =>
        pipe.transform(
          {
            customerName: 'Nafis',
            customerPhone: '01711000000',
            customerAddress: 'Dhanmondi, Dhaka',
            memoCode: 'MEMO-DEFAULT',
            items: [{ sku: 'SKU-1', quantity: 0, unitPrice: -50 }],
          },
          { type: 'body', metatype: CreateOrderDto },
        ),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        pipe.transform(
          {
            customerName: 'Nafis',
            customerPhone: '01711000000',
            customerAddress: 'Dhanmondi, Dhaka',
            memoCode: 'MEMO-DEFAULT',
            injectedAdminFlag: true,
            items: [{ sku: 'SKU-1', quantity: 1, unitPrice: 500 }],
          },
          { type: 'body', metatype: CreateOrderDto },
        ),
      BadRequestException,
    );
  });

  it('accepts valid Merchant Portal CreateOrderDto payloads without breaking existing fields', async () => {
    const valid = await pipe.transform(
      {
        merchantCode: 'MC-101',
        idempotencyKey: 'MC-101:ORD-1001',
        externalOrderId: 'ORD-1001',
        customerName: 'Nafis Chowdhury',
        customerPhone: '01711223344',
        customerAddress: 'House 12, Dhanmondi, Dhaka',
        city: 'Dhaka',
        memoCode: 'MEMO-DEFAULT',
        courierProvider: 'STEADFAST',
        totalAmount: 1560,
        codAmount: 1560,
        subtotal: 1500,
        deliveryFee: 60,
        discount: 0,
        advancePayment: 0,
        paymentMethod: 'Cash on Delivery',
        paymentStatus: 'Unpaid',
        allowBackorder: false,
        items: [
          {
            variantId: 'var-1',
            productId: 'prod-1',
            sku: 'MC-101-HOOD-BLK-XL',
            title: 'Heavyweight Fleece Hoodie',
            productTitle: 'Heavyweight Fleece Hoodie',
            variantLabel: 'Black / XL',
            color: 'Black',
            size: 'XL',
            quantity: 1,
            unitPrice: 1500,
          },
        ],
      },
      { type: 'body', metatype: CreateOrderDto },
    );

    assert.equal(valid.customerName, 'Nafis Chowdhury');
    assert.equal(valid.items.length, 1);
    assert.equal(valid.items[0].quantity, 1);
  });

  it('rejects BulkCreateOrdersDto with empty orders or invalid nested order', async () => {
    await assert.rejects(
      () =>
        pipe.transform(
          { orders: [] },
          { type: 'body', metatype: BulkCreateOrdersDto },
        ),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        pipe.transform(
          {
            orders: [
              {
                customerName: 'Bad Row',
                customerPhone: '01700000000',
                customerAddress: 'Dhaka',
                memoCode: 'MEMO-DEFAULT',
                items: [{ sku: 'SKU-1', quantity: -2 }],
              },
            ],
          },
          { type: 'body', metatype: BulkCreateOrdersDto },
        ),
      BadRequestException,
    );
  });

  it('validates critical inventory, merchant, and shipping DTOs', async () => {
    await assert.rejects(
      () =>
        pipe.transform(
          { title: 'Hoodie', baseSku: 'HOOD', variants: [] },
          { type: 'body', metatype: CreateProductDto },
        ),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        pipe.transform(
          { webhookUrl: 'not-a-valid-url' },
          { type: 'body', metatype: ConfigureWebhookDto },
        ),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        pipe.transform(
          { orderId: '' },
          { type: 'body', metatype: BookConsignmentDto },
        ),
      BadRequestException,
    );
  });
});
