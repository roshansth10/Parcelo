import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import type { TenantDbOrTx } from "@/server/tenant-db";

export interface AuditEntryInput {
  companyId?: string | null;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  ip?: string | null;
}

type AuditCapableDb =
  | TenantDbOrTx
  | typeof prisma
  | Prisma.TransactionClient;

export async function writeAuditLog(
  db: AuditCapableDb,
  entry: AuditEntryInput
): Promise<void> {
  await (db as typeof prisma).auditLog.create({
    data: {
      companyId: entry.companyId ?? null,
      actorId: entry.actorId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      metadata: (entry.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
      ip: entry.ip ?? null,
    },
  });
}
