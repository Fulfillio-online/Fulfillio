-- Split optional order notes into personalNote (printed separately inside parcel)
-- and courierNote (printed on 4x6 thermal invoice & sent to courier APIs).
-- Kept legacy "notes" column intact for backward compatibility & zero-data-loss deploy.
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "personalNote" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "courierNote" TEXT;
