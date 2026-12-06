import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import type { TenantDbOrTx } from "@/server/tenant-db";
import type { CompanySettingsContextDTO } from "@/server/auth/context";
import { deriveSequencePeriod, formatSequenceString } from "@/lib/format";

export { deriveSequencePeriod, formatSequenceString };

type RawQueryable = Pick<PrismaClient, "$queryRaw">;

export async function nextSequence(
  tx: RawQueryable | TenantDbOrTx,
  companyId: string,
  key: string,
  period: string
): Promise<number> {
  const id = crypto.randomUUID();
  const rows = await (tx as RawQueryable).$queryRaw<{ value: number }[]>`
    INSERT INTO "sequences" ("id", "companyId", "key", "period", "value")
    VALUES (${id}, ${companyId}, ${key}, ${period}, 1)
    ON CONFLICT ("companyId", "key", "period")
    DO UPDATE SET "value" = "sequences"."value" + 1
    RETURNING "value"
  `;
  return rows[0].value;
}

export async function generateTrackingNumber(
  tx: RawQueryable | TenantDbOrTx,
  companyId: string,
  settings: Pick<
    CompanySettingsContextDTO,
    "trackingPrefix" | "trackingFormat"
  >,
  branchCode: string,
  date: Date = new Date()
): Promise<string> {
  const period = deriveSequencePeriod(settings.trackingFormat, date);
  const seq = await nextSequence(tx, companyId, "TRACKING", period);
  return formatSequenceString(settings.trackingFormat, {
    prefix: settings.trackingPrefix,
    branchCode,
    seq,
    date,
  });
}

export async function generateManifestNumber(
  tx: RawQueryable | TenantDbOrTx,
  companyId: string,
  date: Date = new Date()
): Promise<string> {
  const format = "MF-{YY}{MM}-{SEQ:5}";
  const period = deriveSequencePeriod(format, date);
  const seq = await nextSequence(tx, companyId, "MANIFEST", period);
  return formatSequenceString(format, { seq, date });
}

export async function generatePickupNumber(
  tx: RawQueryable | TenantDbOrTx,
  companyId: string
): Promise<string> {
  const seq = await nextSequence(tx, companyId, "PICKUP", "ALL");
  return formatSequenceString("PU-{SEQ:5}", { seq });
}
