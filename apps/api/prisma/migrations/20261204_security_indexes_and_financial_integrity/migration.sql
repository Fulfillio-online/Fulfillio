-- Security, performance indexes, decimal precision alignment, and financial delete protection
-- Idempotent migration safe for existing Fulfillio PostgreSQL databases.

-- 1. Remove hardcoded unique default on merchants.merchantCode
ALTER TABLE "merchants" ALTER COLUMN "merchantCode" DROP DEFAULT;

-- 2. Add missing high-frequency lookup & reporting indexes
CREATE INDEX IF NOT EXISTS "merchants_apiKeyHash_idx" ON "merchants"("apiKeyHash");
CREATE INDEX IF NOT EXISTS "orders_merchantId_createdAt_idx" ON "orders"("merchantId", "createdAt");
CREATE INDEX IF NOT EXISTS "orders_pickedByStaffId_idx" ON "orders"("pickedByStaffId");
CREATE INDEX IF NOT EXISTS "orders_packedByStaffId_idx" ON "orders"("packedByStaffId");
CREATE INDEX IF NOT EXISTS "orders_dispatchedByStaffId_idx" ON "orders"("dispatchedByStaffId");
CREATE INDEX IF NOT EXISTS "orders_consignmentId_idx" ON "orders"("consignmentId");
CREATE INDEX IF NOT EXISTS "orders_externalOrderId_idx" ON "orders"("externalOrderId");
CREATE INDEX IF NOT EXISTS "orders_deliveredAt_idx" ON "orders"("deliveredAt");
CREATE INDEX IF NOT EXISTS "orders_returnedAt_idx" ON "orders"("returnedAt");
CREATE INDEX IF NOT EXISTS "activity_logs_userId_idx" ON "activity_logs"("userId");
CREATE INDEX IF NOT EXISTS "in_app_notifications_recipientUserId_isRead_idx" ON "in_app_notifications"("recipientUserId", "isRead");

-- 3. Drop redundant indexes already backed by UNIQUE constraints
DROP INDEX IF EXISTS "merchants_merchantCode_idx";
DROP INDEX IF EXISTS "users_staffCode_idx";
DROP INDEX IF EXISTS "product_variants_sku_idx";
DROP INDEX IF EXISTS "inbound_shipments_asnCode_idx";

-- 4. Align Settlement decimal precision with PayoutRequest & OrderEarning (Decimal(12, 2))
ALTER TABLE "settlements"
  ALTER COLUMN "totalCodCollected" TYPE DECIMAL(12, 2),
  ALTER COLUMN "netPayout" TYPE DECIMAL(12, 2);

-- 5. Protect financial & inventory audit tables from accidental cascading deletes
ALTER TABLE "inventory_audit_logs" DROP CONSTRAINT IF EXISTS "inventory_audit_logs_merchantId_fkey";
ALTER TABLE "inventory_audit_logs"
  ADD CONSTRAINT "inventory_audit_logs_merchantId_fkey"
  FOREIGN KEY ("merchantId") REFERENCES "merchants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "order_earnings" DROP CONSTRAINT IF EXISTS "order_earnings_merchantId_fkey";
ALTER TABLE "order_earnings"
  ADD CONSTRAINT "order_earnings_merchantId_fkey"
  FOREIGN KEY ("merchantId") REFERENCES "merchants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "order_earnings" DROP CONSTRAINT IF EXISTS "order_earnings_orderId_fkey";
ALTER TABLE "order_earnings"
  ADD CONSTRAINT "order_earnings_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payout_requests" DROP CONSTRAINT IF EXISTS "payout_requests_merchantId_fkey";
ALTER TABLE "payout_requests"
  ADD CONSTRAINT "payout_requests_merchantId_fkey"
  FOREIGN KEY ("merchantId") REFERENCES "merchants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "settlements" DROP CONSTRAINT IF EXISTS "settlements_merchantId_fkey";
ALTER TABLE "settlements"
  ADD CONSTRAINT "settlements_merchantId_fkey"
  FOREIGN KEY ("merchantId") REFERENCES "merchants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
