-- Additive Khalti ePayment (KPG-2) transaction audit fields & status tracking
CREATE TYPE "KhaltiTransactionStatus" AS ENUM (
  'INITIATED',
  'PENDING',
  'COMPLETED',
  'FAILED',
  'EXPIRED',
  'CANCELED',
  'REFUNDED',
  'REVIEW'
);

ALTER TYPE "GatewayPaymentStatus" ADD VALUE IF NOT EXISTS 'REVIEW';

ALTER TABLE "gateway_payments"
  ADD COLUMN IF NOT EXISTS "txStatus" "KhaltiTransactionStatus",
  ADD COLUMN IF NOT EXISTS "purchaseOrderId" TEXT,
  ADD COLUMN IF NOT EXISTS "khaltiTransactionId" TEXT,
  ADD COLUMN IF NOT EXISTS "payerMobile" TEXT,
  ADD COLUMN IF NOT EXISTS "fee" INTEGER,
  ADD COLUMN IF NOT EXISTS "rawInitJson" JSONB,
  ADD COLUMN IF NOT EXISTS "rawLookupJson" JSONB;

CREATE UNIQUE INDEX IF NOT EXISTS "gateway_payments_purchaseOrderId_key"
  ON "gateway_payments"("purchaseOrderId");

CREATE UNIQUE INDEX IF NOT EXISTS "gateway_payments_khaltiTransactionId_key"
  ON "gateway_payments"("khaltiTransactionId");

CREATE INDEX IF NOT EXISTS "gateway_payments_companyId_txStatus_createdAt_idx"
  ON "gateway_payments"("companyId", "txStatus", "createdAt");
