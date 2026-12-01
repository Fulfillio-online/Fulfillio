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
      const isCloud = dbUrl.includes('neon.tech') || (!dbUrl.includes('localhost') && !dbUrl.includes('127.0.0.1'));
      console.log(
        isCloud
          ? '[Prisma] Successfully connected to Cloud PostgreSQL database (Neon).'
          : '[Prisma] Successfully connected to PostgreSQL database.'
      );
      await this.runSelfHealingMigrations();
      await this.ensureOrderSchemaCompatibility();
      await this.ensureCoreSeedData();
    } catch (err: any) {
      console.error('[Prisma] FATAL: Failed to connect to PostgreSQL database:', err?.message || err);
      throw err;
    }
  }

  async runSelfHealingMigrations() {
    try {
      // Ensure products table has images, status, and QC inspection columns if created on an older schema
      await this.$executeRawUnsafe(`
        ALTER TABLE IF EXISTS "products" 
        ADD COLUMN IF NOT EXISTS "images" text[] DEFAULT ARRAY[]::text[];
        ALTER TABLE IF EXISTS "products" 
        ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'PUBLISHED';
        ALTER TABLE IF EXISTS "products"
        ADD COLUMN IF NOT EXISTS "qcInspectionNotes" text;
        ALTER TABLE IF EXISTS "products"
        ADD COLUMN IF NOT EXISTS "declaredStock" integer;
        ALTER TABLE IF EXISTS "products"
        ADD COLUMN IF NOT EXISTS "acceptedStock" integer;
      `);
    } catch (err: any) {
      console.warn('[Prisma] Self-healing migration notice:', err?.message || err);
    }
  }

  async ensureOrderSchemaCompatibility() {
    try {
      await this.$executeRawUnsafe(`
        -- 1. Ensure Enums
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'OrderStatus') THEN
            CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'ON_HOLD_STOCK', 'ON_HOLD_FRAUD', 'ALLOCATED', 'PICKING', 'PACKED', 'DISPATCHED', 'DELIVERED', 'PARTIAL_DELIVERED', 'RETURNED', 'CANCELLED');
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CourierProvider') THEN
            CREATE TYPE "CourierProvider" AS ENUM ('STEADFAST', 'PATHAO', 'REDX', 'PAPERFLY', 'CUSTOM');
          END IF;
        END $$;

        -- 2. Ensure orders table columns
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "subtotal" DECIMAL(10,2) DEFAULT 0;
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryFee" DECIMAL(10,2) DEFAULT 0;
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "discount" DECIMAL(10,2) DEFAULT 0;
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "advancePayment" DECIMAL(10,2) DEFAULT 0;
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT;
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "paymentStatus" TEXT DEFAULT 'Unpaid';
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "advancePaymentMethod" TEXT;
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "advanceTrxId" TEXT;
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "timeline" JSONB;
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "isMemoPrinted" BOOLEAN DEFAULT false;
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "memoPrintedAt" TIMESTAMP(3);
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "packagingType" TEXT DEFAULT 'POLY_SMALL';
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "packagingCost" DECIMAL(10,2) DEFAULT 5.00;
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "customerRiskScore" INTEGER DEFAULT 92;
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "customerRiskLevel" TEXT DEFAULT 'SAFE';
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "cancelReason" TEXT;
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3);
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "isRestocked" BOOLEAN DEFAULT false;
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "restockedAt" TIMESTAMP(3);
        ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "restockedBin" TEXT;

        -- 3. Ensure order_items table columns
        ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "productTitle" TEXT;
        ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "variantLabel" TEXT;
        ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "sku" TEXT;
        ALTER TABLE "order_items" ALTER COLUMN "variantId" DROP NOT NULL;
      `);
      console.log('[Prisma] Orders and order_items database tables synchronized.');
    } catch (err: any) {
      console.warn('[Prisma] Schema auto-sync notice:', err.message);
    }
  }

  async ensureCoreSeedData() {
    const isProd = process.env.NODE_ENV === 'production';
    const allowDemoSeed = process.env.ALLOW_DEMO_SEED === 'true';

    try {
      // Always ensure the default warehouse receiving bin exists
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

      if (isProd && !allowDemoSeed) {
        console.log('[Prisma] Production mode: skipping demo account auto-seeding.');
        return;
      }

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
