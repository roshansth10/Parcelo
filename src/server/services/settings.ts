import type { Prisma } from "@prisma/client";
import type { AuthContext, TenantAuthContext } from "@/server/auth/context";
import { assertPermission } from "@/server/auth/context";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { revokeSessionById } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { ConflictError, NotFoundError, ValidationError } from "@/server/errors";
import {
  DEFAULT_STATUS_WORKFLOW,
  parseStatusWorkflow,
  validateStatusWorkflow,
  type StatusWorkflowMap,
} from "@/server/rbac/workflow";
import { changePasswordSchema } from "@/lib/validators/auth";
import {
  brandingSettingsSchema,
  companySettingsSchema,
  operationsSettingsSchema,
  profileSettingsSchema,
  serviceTypeSchema,
} from "@/lib/validators/settings";
import type { z } from "zod";
import { writeAuditLog } from "./audit";

export async function updateCompanyInfo(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof companySettingsSchema>
) {
  assertPermission(ctx, "settings.manage");
  const input = companySettingsSchema.parse(rawInput);

  await prisma.company.update({
    where: { id: ctx.companyId },
    data: {
      name: input.name,
      legalName: input.legalName?.trim() || null,
      registrationNo: input.registrationNo?.trim() || null,
      taxId: input.taxId?.trim() || null,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      website: input.website?.trim() || null,
      addressLine: input.addressLine?.trim() || null,
      city: input.city?.trim() || null,
      country: input.country.toUpperCase(),
    },
  });

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "settings.company.updated",
    entityType: "Company",
    entityId: ctx.companyId,
  });
}

export async function updateBranding(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof brandingSettingsSchema>
) {
  assertPermission(ctx, "settings.manage");
  const input = brandingSettingsSchema.parse(rawInput);

  for (const [field, fileId] of [
    ["logoFileId", input.logoFileId],
    ["faviconFileId", input.faviconFileId],
  ] as const) {
    if (fileId) {
      const file = await ctx.db.storedFile.findUnique({ where: { id: fileId } });
      if (!file || file.visibility !== "PUBLIC") {
        throw new ValidationError(`Invalid ${field} branding asset`);
      }
      await ctx.db.storedFile.update({
        where: { id: file.id },
        data: { attachedAt: new Date() },
      });
    }
  }

  await ctx.db.companySettings.update({
    where: { companyId: ctx.companyId },
    data: {
      brandPrimary: input.brandPrimary,
      brandSecondary: input.brandSecondary,
      logoFileId: input.logoFileId || null,
      faviconFileId: input.faviconFileId || null,
      portalHeadline: input.portalHeadline?.trim() || null,
      portalTagline: input.portalTagline?.trim() || null,
      receiptFooter: input.receiptFooter?.trim() || null,
    },
  });

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "settings.branding.updated",
    entityType: "CompanySettings",
    entityId: ctx.settings.id,
  });
}

export async function updateOperationsSettings(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof operationsSettingsSchema>
) {
  assertPermission(ctx, "settings.manage");
  const input = operationsSettingsSchema.parse(rawInput);

  try {
    Intl.DateTimeFormat(undefined, { timeZone: input.timezone });
  } catch {
    throw new ValidationError("Invalid timezone selected", {
      timezone: ["Choose a valid IANA timezone"],
    });
  }

  await ctx.db.companySettings.update({
    where: { companyId: ctx.companyId },
    data: {
      currency: input.currency.toUpperCase(),
      timezone: input.timezone,
      dateFormat: input.dateFormat,
      weightUnit: input.weightUnit,
      dimensionUnit: input.dimensionUnit,
      volumetricDivisor: input.volumetricDivisor,
      trackingPrefix: input.trackingPrefix,
      trackingFormat: input.trackingFormat,
      taxEnabled: input.taxEnabled,
      taxLabel: input.taxLabel,
      taxRate: input.taxRate,
      customerMatchRule: input.customerMatchRule,
      blockDuplicateCustomers: input.blockDuplicateCustomers,
    },
  });

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "settings.operations.updated",
    entityType: "CompanySettings",
    entityId: ctx.settings.id,
  });
}

export async function listServiceTypes(ctx: TenantAuthContext) {
  assertPermission(ctx, "settings.view");
  const rows = await ctx.db.serviceType.findMany({
    orderBy: [{ scope: "asc" }, { name: "asc" }],
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    code: r.code,
    scope: r.scope,
    description: r.description,
    estimatedDaysMin: r.estimatedDaysMin,
    estimatedDaysMax: r.estimatedDaysMax,
    handlingFee: Number(r.handlingFee),
    isActive: r.isActive,
  }));
}

export async function upsertServiceType(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof serviceTypeSchema>
) {
  assertPermission(ctx, "settings.manage");
  const input = serviceTypeSchema.parse(rawInput);

  if (input.estimatedDaysMax < input.estimatedDaysMin) {
    throw new ValidationError("Max delivery days cannot be less than min days", {
      estimatedDaysMax: ["Must be >= minimum days"],
    });
  }

  if (input.id) {
    const existing = await ctx.db.serviceType.findUnique({
      where: { id: input.id },
    });
    if (!existing) throw new NotFoundError("Service type not found");

    if (input.code !== existing.code) {
      const dup = await ctx.db.serviceType.findUnique({
        where: { companyId_code: { companyId: ctx.companyId, code: input.code } },
      });
      if (dup) throw new ConflictError(`Service code "${input.code}" already exists`);
    }

    await ctx.db.serviceType.update({
      where: { id: existing.id },
      data: {
        name: input.name,
        code: input.code,
        scope: input.scope,
        description: input.description?.trim() || null,
        estimatedDaysMin: input.estimatedDaysMin,
        estimatedDaysMax: input.estimatedDaysMax,
        handlingFee: input.handlingFee,
        isActive: input.isActive,
      },
    });
  } else {
    const dup = await ctx.db.serviceType.findUnique({
      where: { companyId_code: { companyId: ctx.companyId, code: input.code } },
    });
    if (dup) throw new ConflictError(`Service code "${input.code}" already exists`);

    await ctx.db.serviceType.create({
      data: {
        companyId: ctx.companyId,
        name: input.name,
        code: input.code,
        scope: input.scope,
        description: input.description?.trim() || null,
        estimatedDaysMin: input.estimatedDaysMin,
        estimatedDaysMax: input.estimatedDaysMax,
        handlingFee: input.handlingFee,
        isActive: input.isActive,
      },
    });
  }

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "settings.service_type.upserted",
    entityType: "ServiceType",
    metadata: { code: input.code },
  });
}

export async function updateWorkflow(
  ctx: TenantAuthContext,
  rawWorkflow: StatusWorkflowMap
) {
  assertPermission(ctx, "settings.manage");
  const parsed = parseStatusWorkflow(rawWorkflow);
  const errors = validateStatusWorkflow(parsed);
  if (errors.length > 0) {
    throw new ValidationError(errors[0], { workflow: errors });
  }

  await ctx.db.companySettings.update({
    where: { companyId: ctx.companyId },
    data: {
      statusWorkflow: parsed as unknown as Prisma.InputJsonValue,
    },
  });

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "settings.workflow.updated",
    entityType: "CompanySettings",
    entityId: ctx.settings.id,
  });
}

export async function resetWorkflowToDefault(ctx: TenantAuthContext) {
  assertPermission(ctx, "settings.manage");
  await ctx.db.companySettings.update({
    where: { companyId: ctx.companyId },
    data: {
      statusWorkflow: DEFAULT_STATUS_WORKFLOW as unknown as Prisma.InputJsonValue,
    },
  });
}

export async function updateProfile(
  ctx: AuthContext,
  rawInput: z.infer<typeof profileSettingsSchema>
) {
  const input = profileSettingsSchema.parse(rawInput);
  await prisma.user.update({
    where: { id: ctx.userId },
    data: {
      name: input.name,
      phone: input.phone?.trim() || null,
    },
  });
}

export async function changeOwnPassword(
  ctx: AuthContext,
  rawInput: z.infer<typeof changePasswordSchema>
) {
  const input = changePasswordSchema.parse(rawInput);

  const user = await prisma.user.findUnique({ where: { id: ctx.userId } });
  if (!user) throw new NotFoundError("User not found");

  const valid = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!valid) {
    throw new ValidationError("Current password is incorrect", {
      currentPassword: ["Incorrect current password"],
    });
  }

  const passwordHash = await hashPassword(input.newPassword);
  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash,
      mustChangePassword: false,
    },
  });

  // Revoke all other active sessions
  await prisma.session.deleteMany({
    where: {
      userId: user.id,
      id: { not: ctx.sessionId },
    },
  });
}

export async function listOwnSessions(ctx: AuthContext) {
  const sessions = await prisma.session.findMany({
    where: { userId: ctx.userId, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
  });

  return sessions.map((s) => ({
    id: s.id,
    isCurrent: s.id === ctx.sessionId,
    ip: s.ip,
    userAgent: s.userAgent,
    lastSeenAt: s.lastSeenAt.toISOString(),
    createdAt: s.createdAt.toISOString(),
    expiresAt: s.expiresAt.toISOString(),
  }));
}

export async function revokeOwnSession(ctx: AuthContext, sessionId: string) {
  await revokeSessionById(sessionId, ctx.userId);
}
