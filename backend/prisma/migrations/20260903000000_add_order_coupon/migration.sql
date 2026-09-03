-- AlterTable
ALTER TABLE "CardOrder" ADD COLUMN     "couponCode" TEXT,
ADD COLUMN     "discountPaise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "subtotalPaise" INTEGER NOT NULL DEFAULT 0;

-- Backfill: existing orders had no discount, so subtotal == amount charged.
UPDATE "CardOrder" SET "subtotalPaise" = "amountPaise" WHERE "subtotalPaise" = 0;
