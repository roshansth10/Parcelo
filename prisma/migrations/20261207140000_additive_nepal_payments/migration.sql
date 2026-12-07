-- CreateEnum
CREATE TYPE "GatewayPaymentMethod" AS ENUM ('ESEWA', 'KHALTI', 'BANK_TRANSFER');

-- CreateEnum
CREATE TYPE "GatewayPaymentStatus" AS ENUM ('PENDING', 'AWAITING_VERIFICATION', 'PAID', 'FAILED', 'CANCELLED', 'EXPIRED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentGatewayMode" AS ENUM ('SANDBOX', 'LIVE');

-- CreateEnum
CREATE TYPE "SupportedNepalBank" AS ENUM ('NABIL_BANK', 'GLOBAL_IME_BANK');

-- CreateEnum
CREATE TYPE "BankTransferProofStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ShipmentOnlinePaymentStatus" AS ENUM ('UNPAID', 'PENDING', 'PAID', 'FAILED', 'REFUNDED');

-- AlterTable
ALTER TABLE "shipments" ADD COLUMN     "onlinePaymentStatus" "ShipmentOnlinePaymentStatus" NOT NULL DEFAULT 'UNPAID';

-- CreateTable
CREATE TABLE "gateway_payments" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "method" "GatewayPaymentMethod" NOT NULL,
    "status" "GatewayPaymentStatus" NOT NULL DEFAULT 'PENDING',
    "amountPaisa" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'NPR',
    "transactionUuid" TEXT NOT NULL,
    "providerRef" TEXT,
    "pidx" TEXT,
    "paymentUrl" TEXT,
    "expiresAt" TIMESTAMP(3),
    "idempotencyKey" TEXT NOT NULL,
    "paidShipmentLock" TEXT,
    "receiptNumber" TEXT,
    "paidAt" TIMESTAMP(3),
    "initiatedByUserId" TEXT,
    "verifiedByUserId" TEXT,
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gateway_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gateway_payment_events" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "fromStatus" "GatewayPaymentStatus",
    "toStatus" "GatewayPaymentStatus",
    "actorId" TEXT,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gateway_payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_payment_settings" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "mode" "PaymentGatewayMode" NOT NULL DEFAULT 'SANDBOX',
    "khaltiEnabled" BOOLEAN NOT NULL DEFAULT false,
    "esewaEnabled" BOOLEAN NOT NULL DEFAULT false,
    "bankTransferEnabled" BOOLEAN NOT NULL DEFAULT false,
    "khaltiSecretEncrypted" TEXT,
    "esewaProductCode" TEXT,
    "esewaSecretEncrypted" TEXT,
    "paymentLinkTtlHours" INTEGER NOT NULL DEFAULT 168,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenant_payment_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_accounts" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "bank" "SupportedNepalBank" NOT NULL,
    "accountName" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "branch" TEXT NOT NULL,
    "qrFileId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bank_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_transfer_proofs" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "bankAccountId" TEXT NOT NULL,
    "depositorName" TEXT NOT NULL,
    "bankReferenceNo" TEXT NOT NULL,
    "amountPaisa" INTEGER NOT NULL,
    "depositDate" TIMESTAMP(3) NOT NULL,
    "slipStorageKey" TEXT NOT NULL,
    "slipOriginalName" TEXT NOT NULL,
    "slipMimeType" TEXT NOT NULL,
    "slipSize" INTEGER NOT NULL,
    "status" "BankTransferProofStatus" NOT NULL DEFAULT 'SUBMITTED',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bank_transfer_proofs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "gateway_payments_transactionUuid_key" ON "gateway_payments"("transactionUuid");

-- CreateIndex
CREATE UNIQUE INDEX "gateway_payments_pidx_key" ON "gateway_payments"("pidx");

-- CreateIndex
CREATE UNIQUE INDEX "gateway_payments_idempotencyKey_key" ON "gateway_payments"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "gateway_payments_paidShipmentLock_key" ON "gateway_payments"("paidShipmentLock");

-- CreateIndex
CREATE INDEX "gateway_payments_companyId_status_createdAt_idx" ON "gateway_payments"("companyId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "gateway_payments_companyId_createdAt_idx" ON "gateway_payments"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "gateway_payments_companyId_shipmentId_idx" ON "gateway_payments"("companyId", "shipmentId");

-- CreateIndex
CREATE INDEX "gateway_payments_status_createdAt_idx" ON "gateway_payments"("status", "createdAt");

-- CreateIndex
CREATE INDEX "gateway_payments_initiatedByUserId_idx" ON "gateway_payments"("initiatedByUserId");

-- CreateIndex
CREATE INDEX "gateway_payments_verifiedByUserId_idx" ON "gateway_payments"("verifiedByUserId");

-- CreateIndex
CREATE INDEX "gateway_payment_events_companyId_createdAt_idx" ON "gateway_payment_events"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "gateway_payment_events_paymentId_createdAt_idx" ON "gateway_payment_events"("paymentId", "createdAt");

-- CreateIndex
CREATE INDEX "gateway_payment_events_actorId_idx" ON "gateway_payment_events"("actorId");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_payment_settings_companyId_key" ON "tenant_payment_settings"("companyId");

-- CreateIndex
CREATE INDEX "bank_accounts_companyId_isActive_idx" ON "bank_accounts"("companyId", "isActive");

-- CreateIndex
CREATE INDEX "bank_accounts_qrFileId_idx" ON "bank_accounts"("qrFileId");

-- CreateIndex
CREATE UNIQUE INDEX "bank_transfer_proofs_paymentId_key" ON "bank_transfer_proofs"("paymentId");

-- CreateIndex
CREATE INDEX "bank_transfer_proofs_companyId_status_createdAt_idx" ON "bank_transfer_proofs"("companyId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "bank_transfer_proofs_bankAccountId_idx" ON "bank_transfer_proofs"("bankAccountId");

-- CreateIndex
CREATE INDEX "bank_transfer_proofs_reviewedById_idx" ON "bank_transfer_proofs"("reviewedById");

-- CreateIndex
CREATE INDEX "customers_companyId_createdAt_idx" ON "customers"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "pickup_requests_companyId_createdAt_idx" ON "pickup_requests"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "shipments_companyId_paymentStatus_idx" ON "shipments"("companyId", "paymentStatus");

-- CreateIndex
CREATE INDEX "shipments_companyId_onlinePaymentStatus_idx" ON "shipments"("companyId", "onlinePaymentStatus");

-- AddForeignKey
ALTER TABLE "gateway_payments" ADD CONSTRAINT "gateway_payments_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gateway_payments" ADD CONSTRAINT "gateway_payments_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "shipments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gateway_payments" ADD CONSTRAINT "gateway_payments_initiatedByUserId_fkey" FOREIGN KEY ("initiatedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gateway_payments" ADD CONSTRAINT "gateway_payments_verifiedByUserId_fkey" FOREIGN KEY ("verifiedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gateway_payment_events" ADD CONSTRAINT "gateway_payment_events_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gateway_payment_events" ADD CONSTRAINT "gateway_payment_events_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "gateway_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gateway_payment_events" ADD CONSTRAINT "gateway_payment_events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_payment_settings" ADD CONSTRAINT "tenant_payment_settings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_qrFileId_fkey" FOREIGN KEY ("qrFileId") REFERENCES "stored_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transfer_proofs" ADD CONSTRAINT "bank_transfer_proofs_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transfer_proofs" ADD CONSTRAINT "bank_transfer_proofs_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "gateway_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transfer_proofs" ADD CONSTRAINT "bank_transfer_proofs_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transfer_proofs" ADD CONSTRAINT "bank_transfer_proofs_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
