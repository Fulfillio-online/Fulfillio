import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { UserRole, MerchantStatus } from '@fulfillio/contracts';
import * as bcrypt from 'bcrypt';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    try {
      await this.$connect();
      const dbUrl = process.env.DATABASE_URL || '';
      const isCloud =
        dbUrl.includes('neon.tech') ||
        (!dbUrl.includes('localhost') && !dbUrl.includes('127.0.0.1'));
      console.log(
        isCloud
          ? '[Prisma] Successfully connected to Cloud PostgreSQL database (Neon).'
          : '[Prisma] Successfully connected to PostgreSQL database.',
      );
      // Schema changes are managed strictly via versioned Prisma migrations
      // (`pnpm --filter=@fulfillio/api exec prisma migrate deploy`) — never via
      // multi-statement runtime `$executeRawUnsafe` DDL in onModuleInit().
      await this.ensureCoreSeedData();
    } catch (err: any) {
      console.error(
        '[Prisma] FATAL: Failed to connect to PostgreSQL database:',
        err?.message || err,
      );
      throw err;
    }
  }

  async ensureCoreSeedData() {
    const isProd = process.env.NODE_ENV === 'production';
    const isDev = process.env.NODE_ENV === 'development';
    const allowDemoSeed = process.env.ALLOW_DEMO_SEED === 'true';

    if (!isDev && !allowDemoSeed) {
      console.log('[Prisma] Non-development mode: skipping demo/default auto-seeding.');
      return;
    }

    try {
      // Only seed default receiving bin & demo accounts in development or explicit ALLOW_DEMO_SEED=true
      await this.inventoryLocation.upsert({
        where: { binCode: 'A-01-01' },
        update: {},
        create: {
          zone: 'Z1',
          aisle: 'A01',
          rack: 'R01',
          shelf: 'S01',
          binCode: 'A-01-01',
          isDamaged: false,
        },
      });

      const seedPassword = (process.env.SEED_ADMIN_PASSWORD || '').trim();
      if (isProd && (!seedPassword || seedPassword === 'admin123' || seedPassword.length < 12)) {
        console.warn(
          '[Prisma] Skipping demo seed in production: SEED_ADMIN_PASSWORD must be >= 12 chars and not default.',
        );
        return;
      }

      const effectivePassword = seedPassword || 'admin123';
      const passwordHash = await bcrypt.hash(effectivePassword, 10);

      await this.user.upsert({
        where: { email: 'admin@fulfillio.online' },
        update: {},
        create: {
          name: 'Super Admin',
          email: 'admin@fulfillio.online',
          passwordHash,
          role: UserRole.SUPER_ADMIN,
        },
      });

      const demoMerchant = await this.merchant.upsert({
        where: { merchantCode: 'MC-101' },
        update: {},
        create: {
          merchantCode: 'MC-101',
          businessName: "Sabbir's Store",
          email: 'sabbir@sabbirstore.com',
          phone: '01711-223344',
          location: 'Dhanmondi, Dhaka',
          status: MerchantStatus.APPROVED,
        },
      });

      await this.user.upsert({
        where: { email: 'sabbir@sabbirstore.com' },
        update: {},
        create: {
          name: "Sabbir's Store",
          email: 'sabbir@sabbirstore.com',
          passwordHash,
          merchantId: demoMerchant.id,
          role: UserRole.MERCHANT,
        },
      });

      console.log('[Prisma] Core development demo accounts verified in PostgreSQL.');
    } catch (err: any) {
      console.warn('[Prisma] Core seed check notice:', err?.message || err);
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
