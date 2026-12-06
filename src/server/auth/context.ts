import { cache } from "react";
import { redirect } from "next/navigation";
import type {
  CompanyStatus,
  CustomerMatchRule,
  Plan,
  Role,
  UserStatus,
} from "@prisma/client";
import { prisma } from "@/server/db";
import { getTenantDb, type TenantPrismaClient } from "@/server/tenant-db";
import {
  resolveEffectivePermissions,
  type Permission,
} from "@/server/rbac/permissions";
import {
  parseStatusWorkflow,
  type StatusWorkflowMap,
} from "@/server/rbac/workflow";
import { ForbiddenError, UnauthorizedError } from "@/server/errors";
import { getSessionCookieToken, hashToken } from "./session";

export interface CompanyContextDTO {
  id: string;
  name: string;
  slug: string;
  legalName: string | null;
  registrationNo: string | null;
  taxId: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  addressLine: string | null;
  city: string | null;
  country: string;
  status: CompanyStatus;
  plan: Plan;
}

export interface CompanySettingsContextDTO {
  id: string;
  companyId: string;
  currency: string;
  timezone: string;
  dateFormat: string;
  weightUnit: string;
  dimensionUnit: string;
  volumetricDivisor: number;
  trackingPrefix: string;
  trackingFormat: string;
  taxEnabled: boolean;
  taxLabel: string;
  taxRate: number;
  customerMatchRule: CustomerMatchRule;
  blockDuplicateCustomers: boolean;
  statusWorkflow: StatusWorkflowMap;
  brandPrimary: string;
  brandSecondary: string;
  logoFileId: string | null;
  faviconFileId: string | null;
  portalHeadline: string | null;
  portalTagline: string | null;
  receiptFooter: string | null;
}

export interface AuthContext {
  sessionId: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: Role;
  userStatus: UserStatus;
  companyId: string | null;
  branchId: string | null;
  branchName: string | null;
  branchCity: string | null;
  customerId: string | null;
  permissions: Set<Permission>;
  company: CompanyContextDTO | null;
  settings: CompanySettingsContextDTO | null;
  db: TenantPrismaClient | null;
}

export interface TenantAuthContext extends AuthContext {
  companyId: string;
  company: CompanyContextDTO;
  settings: CompanySettingsContextDTO;
  db: TenantPrismaClient;
}

export const getSession = cache(async (): Promise<AuthContext | null> => {
  const token = await getSessionCookieToken();
  if (!token) return null;

  const tokenHash = hashToken(token);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          branch: { select: { id: true, name: true, city: true } },
          company: {
            include: {
              settings: true,
            },
          },
        },
      },
    },
  });

  if (!session) return null;
  if (session.expiresAt <= new Date()) {
    await prisma.session
      .delete({ where: { id: session.id } })
      .catch(() => undefined);
    return null;
  }

  const user = session.user;
  if (user.status !== "ACTIVE") {
    return null;
  }

  if (user.role !== "SUPER_ADMIN") {
    if (!user.company || !user.company.settings) {
      return null;
    }
    if (user.company.status === "SUSPENDED") {
      return null;
    }
  }

  const permissions = resolveEffectivePermissions(
    user.role,
    user.extraPermissions,
    user.revokedPermissions
  );

  const companyDTO: CompanyContextDTO | null = user.company
    ? {
        id: user.company.id,
        name: user.company.name,
        slug: user.company.slug,
        legalName: user.company.legalName,
        registrationNo: user.company.registrationNo,
        taxId: user.company.taxId,
        email: user.company.email,
        phone: user.company.phone,
        website: user.company.website,
        addressLine: user.company.addressLine,
        city: user.company.city,
        country: user.company.country,
        status: user.company.status,
        plan: user.company.plan,
      }
    : null;

  const rawSettings = user.company?.settings;
  const settingsDTO: CompanySettingsContextDTO | null = rawSettings
    ? {
        id: rawSettings.id,
        companyId: rawSettings.companyId,
        currency: rawSettings.currency,
        timezone: rawSettings.timezone,
        dateFormat: rawSettings.dateFormat,
        weightUnit: rawSettings.weightUnit,
        dimensionUnit: rawSettings.dimensionUnit,
        volumetricDivisor: rawSettings.volumetricDivisor,
        trackingPrefix: rawSettings.trackingPrefix,
        trackingFormat: rawSettings.trackingFormat,
        taxEnabled: rawSettings.taxEnabled,
        taxLabel: rawSettings.taxLabel,
        taxRate: Number(rawSettings.taxRate),
        customerMatchRule: rawSettings.customerMatchRule,
        blockDuplicateCustomers: rawSettings.blockDuplicateCustomers,
        statusWorkflow: parseStatusWorkflow(rawSettings.statusWorkflow),
        brandPrimary: rawSettings.brandPrimary,
        brandSecondary: rawSettings.brandSecondary,
        logoFileId: rawSettings.logoFileId,
        faviconFileId: rawSettings.faviconFileId,
        portalHeadline: rawSettings.portalHeadline,
        portalTagline: rawSettings.portalTagline,
        receiptFooter: rawSettings.receiptFooter,
      }
    : null;

  const db = user.companyId ? getTenantDb(user.companyId) : null;

  // Best-effort touch lastSeenAt if older than 5 minutes
  if (Date.now() - session.lastSeenAt.getTime() > 5 * 60 * 1000) {
    prisma.session
      .update({
        where: { id: session.id },
        data: { lastSeenAt: new Date() },
      })
      .catch(() => undefined);
  }

  return {
    sessionId: session.id,
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    role: user.role,
    userStatus: user.status,
    companyId: user.companyId,
    branchId: user.branchId,
    branchName: user.branch?.name ?? null,
    branchCity: user.branch?.city ?? null,
    customerId: user.customerId,
    permissions,
    company: companyDTO,
    settings: settingsDTO,
    db,
  };
});

export async function requireAuth(options?: {
  redirectOnFail?: boolean;
}): Promise<AuthContext> {
  const ctx = await getSession();
  if (!ctx) {
    if (options?.redirectOnFail !== false) {
      redirect("/login");
    }
    throw new UnauthorizedError();
  }
  return ctx;
}

export async function requireTenantAuth(options?: {
  redirectOnFail?: boolean;
}): Promise<TenantAuthContext> {
  const ctx = await requireAuth(options);
  if (!ctx.companyId || !ctx.company || !ctx.settings || !ctx.db) {
    throw new ForbiddenError("Tenant workspace required");
  }
  return ctx as TenantAuthContext;
}

export function assertPermission(ctx: AuthContext, permission: Permission): void {
  if (!ctx.permissions.has(permission)) {
    throw new ForbiddenError(`Missing permission: ${permission}`);
  }
}

export async function requirePermission(
  permission: Permission,
  options?: { redirectOnFail?: boolean }
): Promise<TenantAuthContext> {
  const ctx = await requireTenantAuth(options);
  assertPermission(ctx, permission);
  return ctx;
}

export async function requireStaff(options?: {
  redirectOnFail?: boolean;
}): Promise<TenantAuthContext> {
  const ctx = await requireTenantAuth(options);
  if (ctx.role === "CUSTOMER" || ctx.role === "SUPER_ADMIN") {
    throw new ForbiddenError("Staff access required");
  }
  return ctx;
}

export async function requireSuperAdmin(options?: {
  redirectOnFail?: boolean;
}): Promise<AuthContext> {
  const ctx = await requireAuth(options);
  if (ctx.role !== "SUPER_ADMIN" || !ctx.permissions.has("platform.manage")) {
    throw new ForbiddenError("Platform administrator access required");
  }
  return ctx;
}
