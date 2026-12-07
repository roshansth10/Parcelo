import crypto from "node:crypto";
import { cache } from "react";
import { Prisma } from "@prisma/client";
import type { AuthContext } from "@/server/auth/context";
import { hashPassword } from "@/server/auth/password";
import { revokeCompanySessions } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { ConflictError, ForbiddenError, NotFoundError } from "@/server/errors";
import { DEFAULT_STATUS_WORKFLOW } from "@/server/rbac/workflow";
import { companySignupSchema } from "@/lib/validators/auth";
import {
  createTenantSchema,
  updateTenantSchema,
} from "@/lib/validators/platform";
import { slugify } from "@/lib/format";
import type { z } from "zod";
import { writeAuditLog } from "./audit";

type CreateTenantInput = z.infer<typeof createTenantSchema>;

const COUNTRY_DEFAULTS: Record<string, { currency: string; timezone: string }> = {
  NP: { currency: "NPR", timezone: "Asia/Kathmandu" },
  AU: { currency: "AUD", timezone: "Australia/Sydney" },
  US: { currency: "USD", timezone: "America/New_York" },
  GB: { currency: "GBP", timezone: "Europe/London" },
  IN: { currency: "INR", timezone: "Asia/Kolkata" },
  AE: { currency: "AED", timezone: "Asia/Dubai" },
  SG: { currency: "SGD", timezone: "Asia/Singapore" },
  JP: { currency: "JPY", timezone: "Asia/Tokyo" },
  CN: { currency: "CNY", timezone: "Asia/Shanghai" },
  CA: { currency: "CAD", timezone: "America/Toronto" },
  DE: { currency: "EUR", timezone: "Europe/Berlin" },
  FR: { currency: "EUR", timezone: "Europe/Paris" },
  NZ: { currency: "NZD", timezone: "Pacific/Auckland" },
  MY: { currency: "MYR", timezone: "Asia/Kuala_Lumpur" },
  TH: { currency: "THB", timezone: "Asia/Bangkok" },
  NL: { currency: "EUR", timezone: "Europe/Amsterdam" },
};

async function provisionTenant(
  tx: Prisma.TransactionClient,
  input: CreateTenantInput,
  passwordHash: string,
  audit: { actorId?: string; action: string; ip?: string | null }
) {
  const company = await tx.company.create({
    data: {
      name: input.name,
      slug: input.slug,
      country: input.country.toUpperCase(),
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      city: input.headOfficeCity,
      addressLine: input.headOfficeAddress,
      status: "ACTIVE",
      plan: input.plan,
    },
  });

  const prefix =
    input.slug.replace(/[^a-zA-Z0-9]/g, "").slice(0, 3).toUpperCase() ||
    "PRC";

  await tx.companySettings.create({
    data: {
      companyId: company.id,
      currency: input.currency.toUpperCase(),
      timezone: input.timezone,
      trackingPrefix: prefix,
      statusWorkflow: DEFAULT_STATUS_WORKFLOW as unknown as Prisma.InputJsonValue,
      portalHeadline: `Track & Ship with ${company.name}`,
      portalTagline: "Fast, transparent domestic and international parcel delivery.",
    },
  });

  const hqBranch = await tx.branch.create({
    data: {
      companyId: company.id,
      name: `${input.headOfficeCity} HQ`,
      code: "HQ",
      isHub: true,
      addressLine: input.headOfficeAddress,
      city: input.headOfficeCity,
      country: input.country.toUpperCase(),
      isActive: true,
    },
  });

  const serviceDefs = [
    {
      name: "Domestic Standard",
      code: "DOM-STD",
      scope: "DOMESTIC" as const,
      estimatedDaysMin: 2,
      estimatedDaysMax: 4,
      handlingFee: 0,
      baseCharge: 10,
      perKgCharge: 3,
    },
    {
      name: "Domestic Express",
      code: "DOM-EXP",
      scope: "DOMESTIC" as const,
      estimatedDaysMin: 1,
      estimatedDaysMax: 2,
      handlingFee: 2,
      baseCharge: 18,
      perKgCharge: 5,
    },
    {
      name: "International Economy",
      code: "INT-ECO",
      scope: "INTERNATIONAL" as const,
      estimatedDaysMin: 5,
      estimatedDaysMax: 10,
      handlingFee: 5,
      baseCharge: 35,
      perKgCharge: 12,
    },
    {
      name: "International Express",
      code: "INT-EXP",
      scope: "INTERNATIONAL" as const,
      estimatedDaysMin: 2,
      estimatedDaysMax: 5,
      handlingFee: 10,
      baseCharge: 55,
      perKgCharge: 18,
    },
  ];

  for (const svc of serviceDefs) {
    const createdSvc = await tx.serviceType.create({
      data: {
        companyId: company.id,
        name: svc.name,
        code: svc.code,
        scope: svc.scope,
        estimatedDaysMin: svc.estimatedDaysMin,
        estimatedDaysMax: svc.estimatedDaysMax,
        handlingFee: svc.handlingFee,
        isActive: true,
      },
    });
    await tx.shippingRate.create({
      data: {
        companyId: company.id,
        name: `${svc.name} Default`,
        scope: svc.scope,
        serviceTypeId: createdSvc.id,
        minWeight: 0,
        maxWeight: 1000,
        baseCharge: svc.baseCharge,
        perKgCharge: svc.perKgCharge,
        minCharge: svc.baseCharge,
        isActive: true,
      },
    });
  }

  const adminUser = await tx.user.create({
    data: {
      companyId: company.id,
      branchId: hqBranch.id,
      role: "COMPANY_ADMIN",
      name: input.adminName,
      email: input.adminEmail,
      passwordHash,
      status: "ACTIVE",
    },
  });

  await tx.branch.update({
    where: { id: hqBranch.id },
    data: { managerId: adminUser.id },
  });

  await writeAuditLog(tx, {
    companyId: company.id,
    actorId: audit.actorId ?? adminUser.id,
    action: audit.action,
    entityType: "Company",
    entityId: company.id,
    metadata: { slug: company.slug, plan: company.plan },
    ip: audit.ip,
  });

  return { id: company.id, slug: company.slug };
}

export async function getPlatformMetrics(ctx: AuthContext) {
  if (ctx.role !== "SUPER_ADMIN") throw new ForbiddenError();

  const [totalCompanies, activeCompanies, totalUsers, totalShipments] =
    await Promise.all([
      prisma.company.count(),
      prisma.company.count({ where: { status: "ACTIVE" } }),
      prisma.user.count({ where: { role: { not: "SUPER_ADMIN" } } }),
      prisma.shipment.count({ where: { bookingConfirmation: "CONFIRMED" } }),
    ]);

  return {
    totalCompanies,
    activeCompanies,
    totalUsers,
    totalShipments,
  };
}

export async function listCompanies(ctx: AuthContext) {
  if (ctx.role !== "SUPER_ADMIN") throw new ForbiddenError();

  const companies = await prisma.company.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      settings: { select: { currency: true, timezone: true } },
      _count: {
        select: {
          users: true,
          branches: true,
          shipments: {
            where: { bookingConfirmation: "CONFIRMED" },
          },
        },
      },
    },
  });

  return companies.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    country: c.country,
    email: c.email,
    phone: c.phone,
    status: c.status,
    plan: c.plan,
    currency: c.settings?.currency ?? "USD",
    timezone: c.settings?.timezone ?? "UTC",
    userCount: c._count.users,
    branchCount: c._count.branches,
    shipmentCount: c._count.shipments,
    createdAt: c.createdAt.toISOString(),
  }));
}

export async function createTenant(
  ctx: AuthContext,
  rawInput: z.infer<typeof createTenantSchema>
) {
  if (ctx.role !== "SUPER_ADMIN") throw new ForbiddenError();
  const input = createTenantSchema.parse(rawInput);

  const [existingSlug, existingEmail] = await Promise.all([
    prisma.company.findUnique({ where: { slug: input.slug } }),
    prisma.user.findUnique({ where: { email: input.adminEmail } }),
  ]);

  if (existingSlug) {
    throw new ConflictError(`Company slug "${input.slug}" is already taken`);
  }
  if (existingEmail) {
    throw new ConflictError(`Email "${input.adminEmail}" is already registered`);
  }

  const passwordHash = await hashPassword(input.adminPassword);

  return prisma.$transaction((tx) =>
    provisionTenant(tx, input, passwordHash, {
      actorId: ctx.userId,
      action: "platform.tenant.created",
    })
  );
}

export async function registerCompany(
  input: z.infer<typeof companySignupSchema>,
  meta: { ip: string | null }
) {
  const existingUser = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (existingUser) {
    throw new ConflictError(
      "This email is already registered. Sign in or use a different email."
    );
  }

  const slugCandidate = slugify(input.companyName).slice(0, 42);
  const baseSlug =
    slugCandidate.length >= 2 ? slugCandidate : "courier-workspace";
  const existingCompany = await prisma.company.findUnique({
    where: { slug: baseSlug },
    select: { id: true },
  });
  const slug = existingCompany
    ? `${baseSlug}-${crypto.randomBytes(3).toString("hex")}`
    : baseSlug;
  const passwordHash = await hashPassword(input.password);
  const country = input.country.toUpperCase();
  const locale =
    COUNTRY_DEFAULTS[country] ?? { currency: "USD", timezone: "UTC" };
  const tenantInput: CreateTenantInput = {
    name: input.companyName,
    slug,
    country,
    currency: locale.currency,
    timezone: locale.timezone,
    plan: "STARTER",
    email: input.email,
    phone: "",
    headOfficeCity: input.city,
    headOfficeAddress: input.address,
    adminName: input.adminName,
    adminEmail: input.email,
    adminPassword: input.password,
  };

  try {
    return await prisma.$transaction((tx) =>
      provisionTenant(tx, tenantInput, passwordHash, {
        action: "auth.signup",
        ip: meta.ip,
      })
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const target = Array.isArray(error.meta?.target)
        ? error.meta.target.join(",")
        : String(error.meta?.target ?? "");
      if (target.includes("email")) {
        throw new ConflictError(
          "This email is already registered. Sign in or use a different email."
        );
      }
      if (target.includes("slug")) {
        const duplicateEmail = await prisma.user.findUnique({
          where: { email: input.email },
          select: { id: true },
        });
        if (duplicateEmail) {
          throw new ConflictError(
            "This email is already registered. Sign in or use a different email."
          );
        }
        throw new ConflictError(
          "This workspace name is already in use. Please try again."
        );
      }
    }
    throw error;
  }
}

export async function updateTenant(
  ctx: AuthContext,
  rawInput: z.infer<typeof updateTenantSchema>
) {
  if (ctx.role !== "SUPER_ADMIN") throw new ForbiddenError();
  const input = updateTenantSchema.parse(rawInput);

  const existing = await prisma.company.findUnique({
    where: { id: input.companyId },
  });
  if (!existing) throw new NotFoundError("Company not found");

  await prisma.company.update({
    where: { id: existing.id },
    data: {
      status: input.status,
      plan: input.plan,
    },
  });

  if (input.status === "SUSPENDED") {
    await revokeCompanySessions(existing.id);
  }

  await writeAuditLog(prisma, {
    companyId: existing.id,
    actorId: ctx.userId,
    action: "platform.tenant.updated",
    entityType: "Company",
    entityId: existing.id,
    metadata: { status: input.status, plan: input.plan },
  });
}

export const getPublicCompanyBySlug = cache(async function getPublicCompanyBySlug(
  slug: string
) {
  const company = await prisma.company.findUnique({
    where: { slug },
    include: {
      settings: true,
      serviceTypes: {
        where: { isActive: true },
        orderBy: [{ scope: "asc" }, { name: "asc" }],
      },
      branches: {
        where: { isActive: true },
        orderBy: [{ isHub: "desc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          city: true,
          country: true,
          addressLine: true,
          phone: true,
          isHub: true,
        },
      },
    },
  });

  if (!company || company.status === "SUSPENDED" || !company.settings) {
    return null;
  }

  return {
    id: company.id,
    name: company.name,
    slug: company.slug,
    email: company.email,
    phone: company.phone,
    website: company.website,
    addressLine: company.addressLine,
    city: company.city,
    country: company.country,
    brandPrimary: company.settings.brandPrimary,
    brandSecondary: company.settings.brandSecondary,
    logoFileId: company.settings.logoFileId,
    faviconFileId: company.settings.faviconFileId,
    portalHeadline: company.settings.portalHeadline,
    portalTagline: company.settings.portalTagline,
    timezone: company.settings.timezone,
    dateFormat: company.settings.dateFormat,
    services: company.serviceTypes.map((s) => ({
      id: s.id,
      name: s.name,
      scope: s.scope,
      description: s.description,
      estimatedDaysMin: s.estimatedDaysMin,
      estimatedDaysMax: s.estimatedDaysMax,
    })),
    branches: company.branches,
  };
});
