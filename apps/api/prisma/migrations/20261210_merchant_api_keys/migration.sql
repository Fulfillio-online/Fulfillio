-- Idempotent PostgreSQL migration for merchant_api_keys table

CREATE TABLE IF NOT EXISTS "merchant_api_keys" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyPrefix" TEXT NOT NULL,
    "keyLast4" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "encryptedKey" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_api_keys_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "merchant_api_keys_keyHash_key"
    ON "merchant_api_keys"("keyHash");

CREATE INDEX IF NOT EXISTS "merchant_api_keys_merchantId_isActive_idx"
    ON "merchant_api_keys"("merchantId", "isActive");

CREATE INDEX IF NOT EXISTS "merchant_api_keys_merchantId_createdAt_idx"
    ON "merchant_api_keys"("merchantId", "createdAt");

CREATE INDEX IF NOT EXISTS "merchant_api_keys_keyHash_idx"
    ON "merchant_api_keys"("keyHash");

DO $$ BEGIN
    ALTER TABLE "merchant_api_keys"
        ADD CONSTRAINT "merchant_api_keys_merchantId_fkey"
        FOREIGN KEY ("merchantId") REFERENCES "merchants"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
