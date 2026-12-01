-- Staff profile fields on users table
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "staffCode" TEXT,
  ADD COLUMN IF NOT EXISTS "phone" TEXT,
  ADD COLUMN IF NOT EXISTS "designation" TEXT,
  ADD COLUMN IF NOT EXISTS "department" TEXT,
  ADD COLUMN IF NOT EXISTS "shift" TEXT,
  ADD COLUMN IF NOT EXISTS "assignedStation" TEXT,
  ADD COLUMN IF NOT EXISTS "assignedZone" TEXT,
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "notes" TEXT,
  ADD COLUMN IF NOT EXISTS "lastActiveAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "users_staffCode_key" ON "users"("staffCode");
CREATE INDEX IF NOT EXISTS "users_role_isActive_idx" ON "users"("role", "isActive");
CREATE INDEX IF NOT EXISTS "users_staffCode_idx" ON "users"("staffCode");

-- Order staff assignment & stage handling fields on orders table
ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "assignedStaffId" TEXT,
  ADD COLUMN IF NOT EXISTS "assignedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "assignedByName" TEXT,
  ADD COLUMN IF NOT EXISTS "lastHandledByStaffId" TEXT,
  ADD COLUMN IF NOT EXISTS "lastHandledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "pickedByStaffId" TEXT,
  ADD COLUMN IF NOT EXISTS "pickedByStaffName" TEXT,
  ADD COLUMN IF NOT EXISTS "pickedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "packedByStaffId" TEXT,
  ADD COLUMN IF NOT EXISTS "packedByStaffName" TEXT,
  ADD COLUMN IF NOT EXISTS "packedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "dispatchedByStaffId" TEXT,
  ADD COLUMN IF NOT EXISTS "dispatchedByStaffName" TEXT,
  ADD COLUMN IF NOT EXISTS "dispatchedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "orders_assignedStaffId_status_idx" ON "orders"("assignedStaffId", "status");
CREATE INDEX IF NOT EXISTS "orders_lastHandledByStaffId_idx" ON "orders"("lastHandledByStaffId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_assignedStaffId_fkey'
  ) THEN
    ALTER TABLE "orders"
      ADD CONSTRAINT "orders_assignedStaffId_fkey"
      FOREIGN KEY ("assignedStaffId") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_lastHandledByStaffId_fkey'
  ) THEN
    ALTER TABLE "orders"
      ADD CONSTRAINT "orders_lastHandledByStaffId_fkey"
      FOREIGN KEY ("lastHandledByStaffId") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Order staff activity audit log table
CREATE TABLE IF NOT EXISTS "order_staff_activities" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "staffId" TEXT,
  "staffCode" TEXT,
  "staffName" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "fromStage" TEXT,
  "toStage" TEXT,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "order_staff_activities_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "order_staff_activities_orderId_createdAt_idx" ON "order_staff_activities"("orderId", "createdAt");
CREATE INDEX IF NOT EXISTS "order_staff_activities_staffId_createdAt_idx" ON "order_staff_activities"("staffId", "createdAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'order_staff_activities_orderId_fkey'
  ) THEN
    ALTER TABLE "order_staff_activities"
      ADD CONSTRAINT "order_staff_activities_orderId_fkey"
      FOREIGN KEY ("orderId") REFERENCES "orders"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'order_staff_activities_staffId_fkey'
  ) THEN
    ALTER TABLE "order_staff_activities"
      ADD CONSTRAINT "order_staff_activities_staffId_fkey"
      FOREIGN KEY ("staffId") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
