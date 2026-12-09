import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  BadRequestException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { MemoPaperSize, UserRole } from '@fulfillio/contracts';
import { UpdateMemoDto } from './dto/memo-engine.dto';
import { MemoEngineService } from './memo-engine.service';
import { MemoEngineController } from './memo-engine.controller';

function makePipe() {
  return new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });
}

describe('MemoEngine update flow', () => {
  it('validates UpdateMemoDto partial updates and rejects immutable memoCode', async () => {
    const pipe = makePipe();

    const validPartial = await pipe.transform(
      {
        name: 'Updated Slip',
        layout: {
          paperSize: MemoPaperSize.A5,
          logoUrl: '',
        },
      },
      { type: 'body', metatype: UpdateMemoDto },
    );
    assert.equal(validPartial.name, 'Updated Slip');
    assert.equal(validPartial.layout?.paperSize, MemoPaperSize.A5);
    assert.equal(validPartial.layout?.logoUrl, '');

    await assert.rejects(
      () =>
        pipe.transform(
          { memoCode: 'MEMO-NEW-CODE', name: 'Hack' },
          { type: 'body', metatype: UpdateMemoDto },
        ),
      (err: unknown) => err instanceof BadRequestException,
    );

    await assert.rejects(
      () =>
        pipe.transform(
          { name: '' },
          { type: 'body', metatype: UpdateMemoDto },
        ),
      (err: unknown) => err instanceof BadRequestException,
    );

    await assert.rejects(
      () =>
        pipe.transform(
          { layout: { paperSize: 'INVALID_SIZE' } },
          { type: 'body', metatype: UpdateMemoDto },
        ),
      (err: unknown) => err instanceof BadRequestException,
    );
  });

  it('merges partial layout updates, preserves untouched fields, and clears logo when empty string', async () => {
    let capturedUpdate: any = null;
    const existingTemplate = {
      id: 'memo_1',
      merchantId: 'mrc_1',
      memoCode: 'MEMO-123456',
      name: 'Original Slip',
      isDefault: false,
      layout: {
        resellerName: 'Brand A',
        phone: '01711111111',
        address: 'Dhaka',
        note: 'Original Note',
        logoUrl: 'https://cdn.example.com/logo.png',
        paperSize: MemoPaperSize.THERMAL_4X6,
        header: {
          showLogo: true,
          logoUrl: 'https://cdn.example.com/logo.png',
          storeName: 'Brand A',
          phone: '01711111111',
          address: 'Dhaka',
        },
        fields: {
          showBarcode: true,
          showSKU: true,
          showUnitPrice: true,
        },
        footer: {
          terms: '7 days return',
          thankYouMessage: 'Original Note',
        },
      },
    };

    const fakeRepo = {
      resolveMerchantId: async () => 'mrc_1',
      findByIdForMerchant: async (merchantId: string, id: string) =>
        merchantId === 'mrc_1' && id === 'memo_1' ? existingTemplate : null,
      updateById: async (merchantId: string, id: string, data: any) => {
        capturedUpdate = { merchantId, id, data };
        return {
          ...existingTemplate,
          ...data,
          layout: data.layout ?? existingTemplate.layout,
        };
      },
    } as any;

    const service = new MemoEngineService(fakeRepo);
    const updated = (await service.updateTemplate('MC-101', 'memo_1', {
      name: '  Updated Slip  ',
      isDefault: true,
      layout: {
        paperSize: MemoPaperSize.A5,
        logoUrl: '',
        header: {
          showLogo: false,
          logoUrl: '',
          storeName: 'Brand B',
        },
      } as any,
    })) as any;

    assert.equal(capturedUpdate.merchantId, 'mrc_1');
    assert.equal(capturedUpdate.id, 'memo_1');
    assert.equal(capturedUpdate.data.name, 'Updated Slip');
    assert.equal(capturedUpdate.data.isDefault, true);
    assert.equal(updated.memoCode, 'MEMO-123456');
    assert.equal(updated.layout.paperSize, MemoPaperSize.A5);
    assert.equal(updated.layout.logoUrl, '');
    assert.equal(updated.layout.phone, '01711111111');
    assert.equal(updated.layout.header.storeName, 'Brand B');
    assert.equal(updated.layout.header.showLogo, false);
    assert.equal(updated.layout.header.logoUrl, '');
    assert.equal(updated.layout.header.address, 'Dhaka');
    assert.equal(updated.layout.fields.showSKU, true);
    assert.equal(updated.layout.footer.terms, '7 days return');
  });

  it('rejects unsafe javascript: logo URLs, whitespace names, and non-owned templates', async () => {
    const fakeRepo = {
      resolveMerchantId: async (v: string) => (v === 'mrc_1' ? 'mrc_1' : 'mrc_2'),
      findByIdForMerchant: async (merchantId: string, id: string) =>
        merchantId === 'mrc_1' && id === 'memo_1'
          ? { id: 'memo_1', merchantId: 'mrc_1', memoCode: 'MEMO-1', name: 'Test', layout: {} }
          : null,
      updateById: async () => ({}),
    } as any;

    const service = new MemoEngineService(fakeRepo);

    await assert.rejects(
      () => service.updateTemplate('mrc_2', 'memo_1', { name: 'Hijack' }),
      (err: unknown) => err instanceof NotFoundException,
    );

    await assert.rejects(
      () => service.updateTemplate('mrc_1', 'memo_1', { name: '   ' }),
      (err: unknown) => err instanceof BadRequestException,
    );

    await assert.rejects(
      () =>
        service.updateTemplate('mrc_1', 'memo_1', {
          layout: { logoUrl: 'javascript:alert(1)' } as any,
        }),
      (err: unknown) => err instanceof BadRequestException,
    );

    await assert.rejects(
      () =>
        service.updateTemplate('mrc_1', 'memo_1', {
          layout: { header: { logoUrl: 'javascript:alert(1)' } } as any,
        }),
      (err: unknown) => err instanceof BadRequestException,
    );
  });

  it('enforces authenticated merchant scope in MemoEngineController.updateTemplate', async () => {
    let calledWith: any = null;
    const fakeService = {
      updateTemplate: async (merchantId: string, id: string, body: any) => {
        calledWith = { merchantId, id, body };
        return { id, merchantId, ...body };
      },
    } as any;

    const controller = new MemoEngineController(fakeService);
    const req = {
      user: { role: UserRole.MERCHANT, merchantId: 'mrc_verified' },
      merchant: { id: 'mrc_verified' },
    };

    const body = { merchantId: 'mrc_spoofed', name: 'Legit Edit' } as any;
    await controller.updateTemplate(req, 'memo_1', body, 'mrc_query_spoofed', 'MC-SPOOF');

    assert.equal(calledWith.merchantId, 'mrc_verified');
    assert.equal(calledWith.id, 'memo_1');
    assert.equal(calledWith.body.name, 'Legit Edit');
  });
});
