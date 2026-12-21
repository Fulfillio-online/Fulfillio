-- Add per-item picking tracking fields to order_items
-- Idempotent PostgreSQL migration (safe metadata-only column additions in Postgres 11+)
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "isPicked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "pickedAt" TIMESTAMP(3);
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "pickedByStaffId" TEXT;
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "pickedByStaffName" TEXT;
