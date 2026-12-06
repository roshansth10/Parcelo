import type { Prisma, Role, UserStatus } from "@prisma/client";
import type { TenantAuthContext } from "@/server/auth/context";
import { assertPermission } from "@/server/auth/context";
import { hashPassword } from "@/server/auth/password";
import { revokeAllUserSessions } from "@/server/auth/session";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/server/errors";
import {
  employeeCreateSchema,
  employeePermissionsSchema,
  employeeResetPasswordSchema,
  employeeUpdateSchema,
} from "@/lib/validators/employee";
import { TENANT_ASSIGNABLE_PERMISSIONS } from "@/server/rbac/permissions";
import type { z } from "zod";
import { writeAuditLog } from "./audit";

export async function listEmployees(
  ctx: TenantAuthContext,
  filters: {
    q?: string;
    role?: Role;
    branchId?: string;
    status?: UserStatus;
  } = {}
) {
  assertPermission(ctx, "employee.view");

  const where: Prisma.UserWhereInput = {
    role: { notIn: ["SUPER_ADMIN", "CUSTOMER"] },
  };
  if (filters.role) where.role = filters.role;
  if (filters.branchId) where.branchId = filters.branchId;
  if (filters.status) where.status = filters.status;
  if (filters.q?.trim()) {
    const q = filters.q.trim();
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
      { phone: { contains: q, mode: "insensitive" } },
    ];
  }

  const users = await ctx.db.user.findMany({
    where,
    orderBy: [{ role: "asc" }, { name: "asc" }],
    include: {
      branch: { select: { id: true, name: true, code: true } },
    },
  });

  return users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    jobTitle: u.jobTitle,
    role: u.role,
    branchId: u.branchId,
    branchName: u.branch?.name ?? null,
    status: u.status,
    extraPermissions: u.extraPermissions,
    revokedPermissions: u.revokedPermissions,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
  }));
}

export async function createEmployee(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof employeeCreateSchema>
) {
  assertPermission(ctx, "employee.manage");
  const input = employeeCreateSchema.parse(rawInput);

  if (input.branchId) {
    const branch = await ctx.db.branch.findUnique({
      where: { id: input.branchId },
    });
    if (!branch) throw new ValidationError("Selected branch not found");
  }

  const passwordHash = await hashPassword(input.password);

  try {
    const user = await ctx.db.user.create({
      data: {
        companyId: ctx.companyId,
        branchId: input.branchId || null,
        role: input.role,
        name: input.name,
        email: input.email,
        phone: input.phone?.trim() || null,
        jobTitle: input.jobTitle?.trim() || null,
        passwordHash,
        status: "ACTIVE",
        mustChangePassword: input.mustChangePassword,
      },
    });

    await writeAuditLog(ctx.db, {
      companyId: ctx.companyId,
      actorId: ctx.userId,
      action: "employee.created",
      entityType: "User",
      entityId: user.id,
      metadata: { role: user.role, email: user.email },
    });

    return { id: user.id };
  } catch (err) {
    if (err instanceof Error && "code" in err && err.code === "P2002") {
      throw new ConflictError("A user with this email already exists");
    }
    throw err;
  }
}

export async function updateEmployee(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof employeeUpdateSchema>
) {
  assertPermission(ctx, "employee.manage");
  const input = employeeUpdateSchema.parse(rawInput);

  const target = await ctx.db.user.findUnique({ where: { id: input.id } });
  if (!target || target.role === "SUPER_ADMIN" || target.role === "CUSTOMER") {
    throw new NotFoundError("Employee not found");
  }

  if (target.id === ctx.userId) {
    if (input.role !== target.role) {
      throw new ForbiddenError("You cannot change your own role");
    }
    if (input.status !== "ACTIVE") {
      throw new ForbiddenError("You cannot deactivate your own account");
    }
  }

  if (input.branchId) {
    const branch = await ctx.db.branch.findUnique({
      where: { id: input.branchId },
    });
    if (!branch) throw new ValidationError("Selected branch not found");
  }

  await ctx.db.user.update({
    where: { id: target.id },
    data: {
      name: input.name,
      phone: input.phone?.trim() || null,
      jobTitle: input.jobTitle?.trim() || null,
      role: input.role,
      branchId: input.branchId || null,
      status: input.status,
    },
  });

  if (input.status === "INACTIVE") {
    await revokeAllUserSessions(target.id);
  }

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "employee.updated",
    entityType: "User",
    entityId: target.id,
    metadata: { role: input.role, status: input.status },
  });

  return { id: target.id };
}

export async function resetEmployeePassword(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof employeeResetPasswordSchema>
) {
  assertPermission(ctx, "employee.manage");
  const input = employeeResetPasswordSchema.parse(rawInput);

  const target = await ctx.db.user.findUnique({ where: { id: input.id } });
  if (!target || target.role === "SUPER_ADMIN") {
    throw new NotFoundError("Employee not found");
  }

  const passwordHash = await hashPassword(input.newPassword);
  await ctx.db.user.update({
    where: { id: target.id },
    data: {
      passwordHash,
      mustChangePassword: input.mustChangePassword,
    },
  });

  await revokeAllUserSessions(target.id);

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "employee.password_reset",
    entityType: "User",
    entityId: target.id,
  });
}

export async function updateEmployeePermissions(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof employeePermissionsSchema>
) {
  assertPermission(ctx, "employee.manage");
  const input = employeePermissionsSchema.parse(rawInput);

  const target = await ctx.db.user.findUnique({ where: { id: input.id } });
  if (!target || target.role === "SUPER_ADMIN" || target.role === "CUSTOMER") {
    throw new NotFoundError("Employee not found");
  }
  if (target.id === ctx.userId) {
    throw new ForbiddenError("You cannot alter your own permissions");
  }

  const allowedSet = new Set<string>(TENANT_ASSIGNABLE_PERMISSIONS);
  const extraPermissions = input.extraPermissions.filter((p) =>
    allowedSet.has(p)
  );
  const revokedPermissions = input.revokedPermissions.filter((p) =>
    allowedSet.has(p)
  );

  await ctx.db.user.update({
    where: { id: target.id },
    data: {
      extraPermissions,
      revokedPermissions,
    },
  });

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "employee.permissions_updated",
    entityType: "User",
    entityId: target.id,
    metadata: { extraPermissions, revokedPermissions },
  });
}
