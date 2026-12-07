-- CreateEnum
CREATE TYPE "BookingConfirmation" AS ENUM ('CONFIRMED', 'PENDING_PAYMENT', 'EXPIRED');

-- AlterTable
ALTER TABLE "shipments" ADD COLUMN     "bookingConfirmation" "BookingConfirmation" NOT NULL DEFAULT 'CONFIRMED';

-- AlterTable
ALTER TABLE "tenant_payment_settings" ADD COLUMN     "pendingPaymentExpiryMinutes" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "requirePaymentBeforeConfirm" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "shipments_companyId_bookingConfirmation_idx" ON "shipments"("companyId", "bookingConfirmation");
