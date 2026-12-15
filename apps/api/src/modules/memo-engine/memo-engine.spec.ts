import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  BadRequestException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { MemoPaperSize, UserRole } from '@fulfillio/contracts';
import { CreateMemoDto, UpdateMemoDto, UploadMemoLogoDto } from './dto/memo-engine.dto';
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

  it('validates CreateMemoDto, UpdateMemoDto, and UploadMemoLogoDto with top-level logoUrl and 2MB base64 payload', async () => {
    const pipe = makePipe();
    const valid2MbBase64 = `data:image/png;base64,${'A'.repeat(2_750_000)}`;

    const created = await pipe.transform(
      {
        name: 'Logo Slip',
        logoUrl: valid2MbBase64,
        layout: {
          paperSize: MemoPaperSize.THERMAL_4X6,
          header: { storeName: 'Brand Store' },
        },
      },
      { type: 'body', metatype: CreateMemoDto },
    );
    assert.equal(created.logoUrl, valid2MbBase64);

    const updated = await pipe.transform(
      {
        logoUrl: 'https://cdn.example.com/updated-logo.png',
      },
      { type: 'body', metatype: UpdateMemoDto },
    );
    assert.equal(updated.logoUrl, 'https://cdn.example.com/updated-logo.png');

    const uploadDto = await pipe.transform(
      {
        merchantCode: 'MC-101',
        logoUrl: 'https://cdn.example.com/brand.png',
        base64Data: 'data:image/png;base64,iVBORw0KGgo=',
      },
      { type: 'body', metatype: UploadMemoLogoDto },
    );
    assert.equal(uploadDto.merchantCode, 'MC-101');
    assert.equal(uploadDto.logoUrl, 'https://cdn.example.com/brand.png');
  });

  it('syncs logoUrl across layout.logoUrl, layout.header.logoUrl, and header.showLogo on create and update', async () => {
    let createdPayload: any = null;
    let updatedPayload: any = null;
    const storedTemplate: any = {
      id: 'memo_1',
      merchantId: 'mrc_1',
      memoCode: 'MEMO-LOGO-1',
      name: 'Logo Slip',
      isDefault: false,
      layout: {
        paperSize: MemoPaperSize.THERMAL_4X6,
        logoUrl: 'https://cdn.example.com/v1.png',
        header: {
          showLogo: true,
          logoUrl: 'https://cdn.example.com/v1.png',
          storeName: 'Brand Store',
        },
        fields: { showBarcode: true },
      },
    };

    const fakeRepo = {
      resolveMerchantId: async () => 'mrc_1',
      findByCode: async () => null,
      unsetDefault: async () => ({}),
      create: async (data: any) => {
        createdPayload = data;
        return { id: 'memo_1', ...data };
      },
      findByIdForMerchant: async (merchantId: string, id: string) =>
        merchantId === 'mrc_1' && id === 'memo_1' ? storedTemplate : null,
      updateById: async (_merchantId: string, _id: string, data: any) => {
        updatedPayload = data;
        if (data.layout) storedTemplate.layout = data.layout;
        return { ...storedTemplate, ...data };
      },
    } as any;

    const service = new MemoEngineService(fakeRepo);

    // Create with top-level logoUrl syncs both layout.logoUrl and layout.header.logoUrl
    await service.createTemplate('MC-101', {
      memoCode: 'MEMO-LOGO-1',
      name: 'Logo Slip',
      logoUrl: 'https://cdn.example.com/v1.png',
      layout: {
        paperSize: MemoPaperSize.THERMAL_4X6,
        header: { storeName: 'Brand Store' },
      } as any,
    });
    assert.equal(createdPayload.layout.logoUrl, 'https://cdn.example.com/v1.png');
    assert.equal(createdPayload.layout.header.logoUrl, 'https://cdn.example.com/v1.png');
    assert.equal(createdPayload.layout.header.showLogo, true);

    // Reject SVG and private metadata IPs on create
    await assert.rejects(
      () =>
        service.createTemplate('MC-101', {
          name: 'Bad SVG',
          logoUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
          layout: { paperSize: MemoPaperSize.A4 } as any,
        }),
      (err: unknown) => err instanceof BadRequestException,
    );
    await assert.rejects(
      () =>
        service.createTemplate('MC-101', {
          name: 'SSRF Logo',
          layout: {
            paperSize: MemoPaperSize.A4,
            header: { logoUrl: 'https://169.254.169.254/latest/meta-data/' },
          } as any,
        }),
      (err: unknown) => err instanceof BadRequestException,
    );

    // Update via layout.header.logoUrl syncs layout.logoUrl and sets showLogo = true
    const afterHeaderUpdate = (await service.updateTemplate('MC-101', 'memo_1', {
      layout: {
        header: { logoUrl: 'https://cdn.example.com/v2.png' },
      } as any,
    })) as any;
    assert.equal(afterHeaderUpdate.layout.logoUrl, 'https://cdn.example.com/v2.png');
    assert.equal(afterHeaderUpdate.layout.header.logoUrl, 'https://cdn.example.com/v2.png');
    assert.equal(afterHeaderUpdate.layout.header.showLogo, true);
    assert.equal(afterHeaderUpdate.layout.fields.showBarcode, true);

    // Update via top-level logoUrl merges cleanly without clobbering existing fields
    const afterTopUpdate = (await service.updateTemplate('MC-101', 'memo_1', {
      logoUrl: 'https://cdn.example.com/top.png',
    })) as any;
    assert.equal(afterTopUpdate.layout.logoUrl, 'https://cdn.example.com/top.png');
    assert.equal(afterTopUpdate.layout.header.logoUrl, 'https://cdn.example.com/top.png');
    assert.equal(afterTopUpdate.layout.header.storeName, 'Brand Store');

    // Clearing via layout.logoUrl: '' clears BOTH layout.logoUrl and layout.header.logoUrl and sets showLogo = false
    const afterClear = (await service.updateTemplate('MC-101', 'memo_1', {
      layout: { logoUrl: '' } as any,
    })) as any;
    assert.equal(updatedPayload.layout.logoUrl, '');
    assert.equal(afterClear.layout.logoUrl, '');
    assert.equal(afterClear.layout.header.logoUrl, '');
    assert.equal(afterClear.layout.header.showLogo, false);
  });

  it('handles multipart binary uploadTemplateLogo, rejects spoofed SVG or >2MB files, and supports removeTemplateLogo', async () => {
    const templateRecord: any = {
      id: 'memo_99',
      merchantId: 'mrc_1',
      memoCode: 'MEMO-99',
      name: 'Thermal Slip',
      isDefault: true,
      layout: {
        paperSize: MemoPaperSize.THERMAL_4X6,
        header: {
          showLogo: false,
          storeName: 'Merchant Store',
        },
      },
    };

    const fakeRepo = {
      resolveMerchantId: async (v: string) => (v === 'mrc_1' ? 'mrc_1' : 'mrc_other'),
      findByIdForMerchant: async (merchantId: string, id: string) =>
        merchantId === 'mrc_1' && id === 'memo_99' ? templateRecord : null,
      updateById: async (_merchantId: string, _id: string, data: any) => {
        if (data.layout) templateRecord.layout = data.layout;
        return { ...templateRecord, ...data };
      },
    } as any;

    const service = new MemoEngineService(fakeRepo);

    // Valid PNG magic bytes
    const validPngBuffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const uploaded = (await service.uploadTemplateLogo('mrc_1', 'memo_99', {
      file: {
        buffer: validPngBuffer,
        mimetype: 'image/png',
        originalname: 'brand.png',
        size: validPngBuffer.length,
      },
    })) as any;
    assert.ok(uploaded.logoUrl.startsWith('data:image/png;base64,'));
    assert.equal(uploaded.layout.logoUrl, uploaded.logoUrl);
    assert.equal(uploaded.layout.header.logoUrl, uploaded.logoUrl);
    assert.equal(uploaded.layout.header.showLogo, true);

    // Spoofed SVG bytes claiming image/png
    const spoofedSvgBuffer = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    await assert.rejects(
      () =>
        service.uploadTemplateLogo('mrc_1', 'memo_99', {
          file: { buffer: spoofedSvgBuffer, mimetype: 'image/png', originalname: 'evil.png' },
        }),
      (err: unknown) => err instanceof BadRequestException,
    );

    // Oversized > 2MB buffer
    const oversizedBuffer = Buffer.alloc(2 * 1024 * 1024 + 1, 0);
    await assert.rejects(
      () =>
        service.uploadTemplateLogo('mrc_1', 'memo_99', {
          file: { buffer: oversizedBuffer, mimetype: 'image/png', originalname: 'huge.png' },
        }),
      (err: unknown) => err instanceof BadRequestException,
    );

    // JSON logoUrl fallback
    const jsonUploaded = (await service.uploadTemplateLogo('mrc_1', 'memo_99', {
      logoUrl: 'https://cdn.example.com/json-logo.webp',
    })) as any;
    assert.equal(jsonUploaded.logoUrl, 'https://cdn.example.com/json-logo.webp');
    assert.equal(jsonUploaded.layout.header.logoUrl, 'https://cdn.example.com/json-logo.webp');
    assert.equal(jsonUploaded.layout.header.showLogo, true);

    // removeTemplateLogo clears logo and turns off showLogo
    const removed = (await service.removeTemplateLogo('mrc_1', 'memo_99')) as any;
    assert.equal(removed.logoUrl, '');
    assert.equal(removed.layout.logoUrl, '');
    assert.equal(removed.layout.header.logoUrl, '');
    assert.equal(removed.layout.header.showLogo, false);

    // Non-owned template throws NotFoundException
    await assert.rejects(
      () =>
        service.uploadTemplateLogo('mrc_other', 'memo_99', {
          logoUrl: 'https://cdn.example.com/hijack.png',
        }),
      (err: unknown) => err instanceof NotFoundException,
    );
  });

  it('enforces authenticated merchant scope in MemoEngineController uploadTemplateLogo and removeTemplateLogo', async () => {
    const calls: any[] = [];
    const fakeService = {
      uploadTemplateLogo: async (merchantId: string, id: string, input: any) => {
        calls.push({ op: 'upload', merchantId, id, input });
        return { id, merchantId, logoUrl: input.logoUrl || '' };
      },
      removeTemplateLogo: async (merchantId: string, id: string) => {
        calls.push({ op: 'remove', merchantId, id });
        return { id, merchantId, logoUrl: '' };
      },
    } as any;

    const controller = new MemoEngineController(fakeService);
    const req = {
      user: { role: UserRole.MERCHANT, merchantId: 'mrc_verified' },
      merchant: { id: 'mrc_verified' },
    };

    await controller.uploadTemplateLogo(
      req,
      'memo_99',
      undefined,
      { merchantId: 'mrc_spoofed', logoUrl: 'https://cdn.example.com/ok.png' } as any,
      'mrc_query_spoofed',
      'MC-SPOOF',
    );
    await controller.removeTemplateLogo(req, 'memo_99', 'mrc_query_spoofed', 'MC-SPOOF');

    assert.equal(calls.length, 2);
    assert.equal(calls[0].op, 'upload');
    assert.equal(calls[0].merchantId, 'mrc_verified');
    assert.equal(calls[0].input.logoUrl, 'https://cdn.example.com/ok.png');
    assert.equal(calls[1].op, 'remove');
    assert.equal(calls[1].merchantId, 'mrc_verified');
  });

  it('validates template-level email in CreateMemoDto/UpdateMemoDto and includes merchant.email + merchant.logoUrl in compileInvoice', async () => {
    const pipe = makePipe();

    const createPayload = await pipe.transform(
      {
        name: 'Branded Slip',
        layout: {
          email: 'support@brand.test',
          paperSize: MemoPaperSize.THERMAL_4X6,
          header: {
            storeName: 'Brand Store',
            email: 'orders@brand.test',
          },
        },
      },
      { type: 'body', metatype: CreateMemoDto },
    );
    assert.equal(createPayload.layout.email, 'support@brand.test');
    assert.equal(createPayload.layout.header?.email, 'orders@brand.test');

    const updatePayload = await pipe.transform(
      {
        layout: {
          email: 'billing@brand.test',
          header: { email: 'desk@brand.test' },
        },
      },
      { type: 'body', metatype: UpdateMemoDto },
    );
    assert.equal(updatePayload.layout?.email, 'billing@brand.test');
    assert.equal(updatePayload.layout?.header?.email, 'desk@brand.test');

    const fakeRepo = {
      findOrderWithItemsAndMerchant: async (orderId: string) => ({
        id: orderId,
        merchantId: 'mrc_1',
        memoCode: 'MEMO-EMAIL',
        customerName: 'Ayesha',
        customerPhone: '01700000000',
        customerAddress: 'Dhanmondi, Dhaka',
        city: 'Dhaka',
        courierNote: 'Call before arrival',
        subtotal: 1200,
        deliveryFee: 60,
        discount: 0,
        totalAmount: 1260,
        advancePayment: 0,
        codAmount: 1260,
        paymentMethod: 'COD',
        paymentStatus: 'Unpaid',
        merchant: {
          id: 'mrc_1',
          merchantCode: 'MC-101',
          businessName: 'Brand Store',
          email: 'merchant@brand.test',
          phone: '01711111111',
          location: 'Dhaka',
          logoUrl: 'https://cdn.example.com/merchant-logo.png',
        },
        items: [
          {
            productTitle: 'Premium Hoodie',
            variantLabel: 'Black / L',
            sku: 'SKU-HD-1',
            quantity: 1,
            unitPrice: 1200,
          },
        ],
      }),
      findByCode: async () => ({
        memoCode: 'MEMO-EMAIL',
        name: 'Branded Slip',
        layout: {
          email: 'support@brand.test',
          paperSize: MemoPaperSize.THERMAL_4X6,
          header: {
            showLogo: true,
            logoUrl: 'https://cdn.example.com/memo-logo.png',
            storeName: 'Brand Store',
            email: 'orders@brand.test',
          },
        },
      }),
      findDefault: async () => null,
    } as any;

    const service = new MemoEngineService(fakeRepo);
    const compiled: any = await service.compileInvoice('ord_1', 'mrc_1');

    assert.equal(compiled.merchant.name, 'Brand Store');
    assert.equal(compiled.merchant.email, 'merchant@brand.test');
    assert.equal(compiled.merchant.phone, '01711111111');
    assert.equal(compiled.merchant.logoUrl, 'https://cdn.example.com/merchant-logo.png');
    assert.equal(compiled.template.email, 'support@brand.test');
    assert.equal(compiled.template.header.email, 'orders@brand.test');
    assert.equal(compiled.footerNote, undefined);
  });

  it('validates CreateMemoDto/UpdateMemoDto note & footerNote (minimal create without layout and >1000 char rejection)', async () => {
    const pipe = makePipe();

    const minimalCreated = await pipe.transform(
      {
        name: 'Minimal Note Slip',
        note: '7-day exchange with unboxing video.',
      },
      { type: 'body', metatype: CreateMemoDto },
    );
    assert.equal(minimalCreated.name, 'Minimal Note Slip');
    assert.equal(minimalCreated.note, '7-day exchange with unboxing video.');
    assert.equal(minimalCreated.layout, undefined);

    const withFooterNote = await pipe.transform(
      {
        name: 'FooterNote Slip',
        footerNote: 'Thank you for shopping!',
        layout: {
          note: 'Layout note',
          footerNote: 'Layout footerNote',
          footer: {
            note: 'Footer note',
            thankYouMessage: 'A'.repeat(1000),
          },
        },
      },
      { type: 'body', metatype: CreateMemoDto },
    );
    assert.equal(withFooterNote.footerNote, 'Thank you for shopping!');
    assert.equal(withFooterNote.layout?.footerNote, 'Layout footerNote');
    assert.equal(withFooterNote.layout?.footer?.note, 'Footer note');

    const updatedWithNote = await pipe.transform(
      {
        note: '',
        footerNote: 'Updated footer note',
      },
      { type: 'body', metatype: UpdateMemoDto },
    );
    assert.equal(updatedWithNote.note, '');
    assert.equal(updatedWithNote.footerNote, 'Updated footer note');

    await assert.rejects(
      () =>
        pipe.transform(
          { name: 'Too Long', note: 'x'.repeat(1001) },
          { type: 'body', metatype: CreateMemoDto },
        ),
      (err: unknown) => err instanceof BadRequestException,
    );

    await assert.rejects(
      () =>
        pipe.transform(
          { footerNote: 'x'.repeat(1001) },
          { type: 'body', metatype: UpdateMemoDto },
        ),
      (err: unknown) => err instanceof BadRequestException,
    );

    await assert.rejects(
      () =>
        pipe.transform(
          { layout: { footer: { thankYouMessage: 'x'.repeat(1001) } } },
          { type: 'body', metatype: UpdateMemoDto },
        ),
      (err: unknown) => err instanceof BadRequestException,
    );
  });

  it('syncs memo bottom note on create/update, preserves on unrelated PATCH, clears on note: "", and resolves footerNote in compileInvoice', async () => {
    const stored: any = {
      id: 'memo_note_1',
      merchantId: 'mrc_1',
      memoCode: 'MEMO-NOTE-1',
      name: 'Note Slip',
      isDefault: false,
      layout: null,
    };

    const fakeRepo = {
      resolveMerchantId: async () => 'mrc_1',
      findByCode: async (_mId: string, code: string) =>
        code === 'MEMO-NOTE-1' ? stored : null,
      findDefault: async () => null,
      unsetDefault: async () => ({}),
      create: async (data: any) => {
        stored.memoCode = data.memoCode;
        stored.name = data.name;
        stored.layout = data.layout;
        return { id: 'memo_note_1', ...data };
      },
      findByIdForMerchant: async (merchantId: string, id: string) =>
        merchantId === 'mrc_1' && id === 'memo_note_1' ? stored : null,
      updateById: async (_merchantId: string, _id: string, data: any) => {
        if (data.name !== undefined) stored.name = data.name;
        if (data.layout !== undefined) stored.layout = data.layout;
        return { ...stored, ...data };
      },
      findOrderWithItemsAndMerchant: async (orderId: string) => ({
        id: orderId,
        merchantId: 'mrc_1',
        memoCode: 'MEMO-NOTE-1',
        customerName: 'Nadia',
        customerPhone: '01700000001',
        customerAddress: 'Uttara, Dhaka',
        city: 'Dhaka',
        subtotal: 900,
        deliveryFee: 60,
        discount: 0,
        totalAmount: 960,
        advancePayment: 0,
        codAmount: 960,
        merchant: {
          id: 'mrc_1',
          businessName: 'Note Brand',
          email: 'brand@test.com',
          phone: '01711111111',
          logoUrl: null,
        },
        items: [
          {
            productTitle: 'Cotton Tee',
            sku: 'SKU-TEE-1',
            quantity: 1,
            unitPrice: 900,
          },
        ],
      }),
    } as any;

    const service = new MemoEngineService(fakeRepo);

    // 1. Create with top-level note (and layout.footerNote stripped)
    const created = (await service.createTemplate('mrc_1', {
      memoCode: 'MEMO-NOTE-CREATE',
      name: 'Note Slip',
      note: '  Check parcel before payment.  ',
    })) as any;
    assert.equal(created.layout.note, 'Check parcel before payment.');
    assert.equal(created.layout.footer.note, 'Check parcel before payment.');
    assert.equal(created.layout.footer.thankYouMessage, 'Check parcel before payment.');
    assert.equal('footerNote' in created.layout, false);

    // compileInvoice returns resolved footerNote
    const compiled1: any = await service.compileInvoice('ord_note_1', 'mrc_1');
    assert.equal(compiled1.footerNote, 'Check parcel before payment.');

    // 2. Unrelated partial PATCH preserves existing note and footer fields
    const afterUnrelatedPatch = (await service.updateTemplate('mrc_1', 'memo_note_1', {
      layout: {
        paperSize: MemoPaperSize.A5,
        header: { storeName: 'Note Brand Updated' },
      } as any,
    })) as any;
    assert.equal(afterUnrelatedPatch.layout.note, 'Check parcel before payment.');
    assert.equal(afterUnrelatedPatch.layout.footer.note, 'Check parcel before payment.');
    assert.equal(
      afterUnrelatedPatch.layout.footer.thankYouMessage,
      'Check parcel before payment.',
    );

    // 3. Update via top-level footerNote updates note and footer.note
    const afterFooterNotePatch = (await service.updateTemplate('mrc_1', 'memo_note_1', {
      footerNote: '  New bottom policy note  ',
    })) as any;
    assert.equal(afterFooterNotePatch.layout.note, 'New bottom policy note');
    assert.equal(afterFooterNotePatch.layout.footer.note, 'New bottom policy note');

    // 4. Explicit clear via note: '' clears note, footer.note, and empty/matching footer fields
    stored.layout.footer.thankYouMessage = '';
    const afterClear = (await service.updateTemplate('mrc_1', 'memo_note_1', {
      note: '',
    })) as any;
    assert.equal(afterClear.layout.note, '');
    assert.equal(afterClear.layout.footer.note, '');
    assert.equal(afterClear.layout.footer.thankYouMessage, '');
    assert.equal(afterClear.layout.footer.terms, '');

    const compiledCleared: any = await service.compileInvoice('ord_note_1', 'mrc_1');
    assert.equal(compiledCleared.footerNote, undefined);
  });
});
