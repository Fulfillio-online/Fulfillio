import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { UserRole } from '@fulfillio/contracts';
import { MerchantRepository } from './merchant.repository';
import { MerchantService } from './merchant.service';
import { MerchantController } from './merchant.controller';

function matchesEmail(value: string, cond: any): boolean {
  if (!cond) return true;
  if (typeof cond === 'string') return value === cond;
  if (typeof cond === 'object' && cond.equals !== undefined) {
    return cond.mode === 'insensitive'
      ? value.toLowerCase() === String(cond.equals).toLowerCase()
      : value === String(cond.equals);
  }
  return false;
}

function createEmailHarness() {
  const merchants: Array<Record<string, any>> = [
    {
      id: 'm-1',
      merchantCode: 'MC-101',
      businessName: 'Store One',
      ownerName: 'Owner One',
      email: 'one@example.com',
      phone: '01700000001',
      location: 'Dhaka',
      status: 'APPROVED',
      payoutAccount: null,
      kycData: null,
      socialChannels: null,
      baseHandlingFee: 50,
      monthlyStorageFee: 2500,
      webhookUrl: null,
      memoTemplates: [],
    },
    {
      id: 'm-2',
      merchantCode: 'MC-102',
      businessName: 'Store Two',
      ownerName: 'Owner Two',
      email: 'two@example.com',
      phone: '01700000002',
      location: 'Chattogram',
      status: 'APPROVED',
      payoutAccount: null,
      kycData: null,
      socialChannels: null,
      baseHandlingFee: 50,
      monthlyStorageFee: 2500,
      webhookUrl: null,
      memoTemplates: [],
    },
  ];

  const users: Array<Record<string, any>> = [
    {
      id: 'u-admin',
      merchantId: null,
      name: 'Super Admin',
      email: 'admin@fulfillio.online',
      role: UserRole.SUPER_ADMIN,
      createdAt: new Date('2026-01-01T00:00:00Z'),
    },
    {
      id: 'u-m1',
      merchantId: 'm-1',
      name: 'Owner One',
      email: 'one@example.com',
      role: UserRole.MERCHANT,
      createdAt: new Date('2026-01-02T00:00:00Z'),
    },
    {
      id: 'u-m2',
      merchantId: 'm-2',
      name: 'Owner Two',
      email: 'two@example.com',
      role: UserRole.MERCHANT,
      createdAt: new Date('2026-01-03T00:00:00Z'),
    },
  ];

  const txClient = {
    merchant: {
      findFirst: async ({ where }: any) =>
        merchants.find((m) => {
          if (where?.id?.not && m.id === where.id.not) return false;
          if (where?.email && !matchesEmail(m.email, where.email)) return false;
          return true;
        }) || null,
      update: async ({ where, data }: any) => {
        const idx = merchants.findIndex((m) => m.id === where.id);
        if (idx < 0) throw new Error('Merchant not found');
        merchants[idx] = { ...merchants[idx], ...data };
        return merchants[idx];
      },
    },
    user: {
      findFirst: async ({ where, orderBy }: any) => {
        const matches = users.filter((u) => {
          if (where?.id) {
            if (typeof where.id === 'string' && u.id !== where.id) return false;
            if (typeof where.id === 'object' && where.id.not && u.id === where.id.not) return false;
          }
          if (where?.merchantId !== undefined && u.merchantId !== where.merchantId) return false;
          if (where?.role?.in && !where.role.in.includes(u.role)) return false;
          if (where?.email && !matchesEmail(u.email, where.email)) return false;
          return true;
        });
        if (orderBy?.createdAt === 'asc') {
          matches.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        }
        return matches[0] || null;
      },
      update: async ({ where, data }: any) => {
        const idx = users.findIndex((u) => u.id === where.id);
        if (idx < 0) throw new Error('User not found');
        users[idx] = { ...users[idx], ...data };
        return users[idx];
      },
    },
  };

  const mockPrisma = {
    merchant: {
      findFirst: async ({ where }: any) => {
        const ors = where?.OR || [];
        for (const cond of ors) {
          if (cond.id) {
            const hit = merchants.find((m) => m.id === cond.id);
            if (hit) return { ...hit, users: users.filter((u) => u.merchantId === hit.id) };
          }
          if (cond.merchantCode?.equals) {
            const target = String(cond.merchantCode.equals).toUpperCase();
            const hit = merchants.find((m) => m.merchantCode.toUpperCase() === target);
            if (hit) return { ...hit, users: users.filter((u) => u.merchantId === hit.id) };
          }
          if (cond.email) {
            const hit = merchants.find((m) => m.email.toLowerCase() === cond.email.toLowerCase());
            if (hit) return { ...hit, users: users.filter((u) => u.merchantId === hit.id) };
          }
        }
        return null;
      },
      update: txClient.merchant.update,
    },
    $transaction: async (fn: (tx: typeof txClient) => Promise<any>) => fn(txClient),
  } as any;

  const repository = new MerchantRepository(mockPrisma);
  const service = new MerchantService(repository);
  const controller = new MerchantController(service);

  return { merchants, users, repository, service, controller };
}

describe('Merchant email editing and login sync', () => {
  it('updates both Merchant.email and linked User.email (lowercased/trimmed) so login works with new email', async () => {
    const { controller, merchants, users } = createEmailHarness();

    const res = await controller.updateProfile(
      { user: { sub: 'u-m1', merchantId: 'm-1', role: UserRole.MERCHANT }, authMethod: 'JWT' },
      undefined,
      { email: '  NewOwner@Gmail.COM  ' },
    );

    assert.equal(res.merchant.email, 'newowner@gmail.com');
    assert.equal(merchants[0].email, 'newowner@gmail.com');
    assert.equal(users.find((u) => u.id === 'u-m1')?.email, 'newowner@gmail.com');
    assert.equal(users.find((u) => u.email === 'one@example.com'), undefined);
    assert.equal(users.find((u) => u.email === 'newowner@gmail.com')?.id, 'u-m1');
  });

  it('rejects invalid email addresses with BadRequestException', async () => {
    const { controller } = createEmailHarness();

    await assert.rejects(
      () =>
        controller.updateProfile(
          { user: { sub: 'u-m1', merchantId: 'm-1', role: UserRole.MERCHANT }, authMethod: 'JWT' },
          undefined,
          { email: 'not-an-email' },
        ),
      BadRequestException,
    );
  });

  it('rejects emails already used by another merchant or user with ConflictException without mutating state', async () => {
    const { controller, merchants, users } = createEmailHarness();

    await assert.rejects(
      () =>
        controller.updateProfile(
          { user: { sub: 'u-m1', merchantId: 'm-1', role: UserRole.MERCHANT }, authMethod: 'JWT' },
          undefined,
          { email: 'TWO@example.com' },
        ),
      ConflictException,
    );

    await assert.rejects(
      () =>
        controller.updateProfile(
          { user: { sub: 'u-m1', merchantId: 'm-1', role: UserRole.MERCHANT }, authMethod: 'JWT' },
          undefined,
          { email: 'admin@fulfillio.online' },
        ),
      ConflictException,
    );

    assert.equal(merchants[0].email, 'one@example.com');
    assert.equal(users.find((u) => u.id === 'u-m1')?.email, 'one@example.com');
  });

  it('allows submitting the same email with different casing or whitespace', async () => {
    const { controller, merchants, users } = createEmailHarness();

    const res = await controller.updateProfile(
      { user: { sub: 'u-m1', merchantId: 'm-1', role: UserRole.MERCHANT }, authMethod: 'JWT' },
      undefined,
      { email: '  ONE@Example.COM ', storeName: 'Store One Renamed' },
    );

    assert.equal(res.merchant.businessName, 'Store One Renamed');
    assert.equal(merchants[0].email, 'one@example.com');
    assert.equal(users.find((u) => u.id === 'u-m1')?.email, 'one@example.com');
  });

  it('updates merchant user email and never touches SUPER_ADMIN email when admin edits a merchant', async () => {
    const { controller, merchants, users } = createEmailHarness();

    await controller.updateProfile(
      { user: { sub: 'u-admin', role: UserRole.SUPER_ADMIN }, authMethod: 'JWT' },
      'MC-101',
      { email: 'merchant-updated@gmail.com' },
    );

    assert.equal(merchants[0].email, 'merchant-updated@gmail.com');
    assert.equal(users.find((u) => u.id === 'u-m1')?.email, 'merchant-updated@gmail.com');
    assert.equal(users.find((u) => u.id === 'u-admin')?.email, 'admin@fulfillio.online');
  });
});
