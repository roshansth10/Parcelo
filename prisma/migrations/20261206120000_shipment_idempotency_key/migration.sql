-- AlterTable
ALTER TABLE "shipments" ADD COLUMN     "idempotencyKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "shipments_companyId_idempotencyKey_key" ON "shipments"("companyId", "idempotencyKey");
