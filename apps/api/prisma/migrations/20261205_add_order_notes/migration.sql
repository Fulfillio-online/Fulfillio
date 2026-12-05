-- Add optional order note column for customer personal notes, courier instructions, gift notes, and delivery time preferences
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "notes" TEXT;
