import type { TenantAuthContext } from "@/server/auth/context";
import { assertPermission } from "@/server/auth/context";
import { ConflictError, NotFoundError, ValidationError } from "@/server/errors";
import { branchSchema } from "@/lib/validators/branch";
import type { z } from "zod";
import { writeAuditLog } from "./audit";

export type BranchInput = z.infer<typeof branchSchema>;

export async function listBranches(ctx: TenantAuthContext) {
  assertPermission(ctx, "branch.view");

  const branches = await ctx.db.branch.findMany({
    orderBy: [{ isHub: "desc" }, { name: "asc" }],
    include: {
      manager: { select: { id: true, name: true } },
      _count: {
        select: {
          employees: true,
          originShipments: {
            where: { bookingConfirmation: "CONFIRMED" },
          },
          currentShipments: {
            where: { bookingConfirmation: "CONFIRMED" },
          },
        },
      },
    },
  });

  return branches.map((b) => ({
    id: b.id,
    name: b.name,
    code: b.code,
    isHub: b.isHub,
    addressLine: b.addressLine,
    city: b.city,
    state: b.state,
    postalCode: b.postalCode,
    country: b.country,
    phone: b.phone,
    email: b.email,
    managerId: b.managerId,
    managerName: b.manager?.name ?? null,
    isActive: b.isActive,
    employeeCount: b._count.employees,
    outgoingCount: b._count.originShipments,
    holdingCount: b._count.currentShipments,
  }));
}

export async function getBranchById(
  ctx: TenantAuthContext,
  branchId: string,
  days: number = 30
) {
  assertPermission(ctx, "branch.view");

  const branch = await ctx.db.branch.findUnique({
    where: { id: branchId },
    include: {
      manager: { select: { id: true, name: true, email: true } },
      employees: {
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          status: true,
          phone: true,
        },
      },
    },
  });

  if (!branch) throw new NotFoundError("Branch not found");

  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [
    outgoingShipments,
    incomingShipments,
    outgoingManifests,
    incomingManifests,
    perfShipments,
  ] = await Promise.all([
    ctx.db.shipment.findMany({
      where: { originBranchId: branchId, bookingConfirmation: "CONFIRMED" },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        trackingNumber: true,
        receiverName: true,
        destinationCity: true,
        currentStatus: true,
        totalAmount: true,
        currency: true,
        createdAt: true,
      },
    }),
    ctx.db.shipment.findMany({
      where: { destinationBranchId: branchId, bookingConfirmation: "CONFIRMED" },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        trackingNumber: true,
        senderName: true,
        originCity: true,
        currentStatus: true,
        totalAmount: true,
        currency: true,
        createdAt: true,
      },
    }),
    ctx.db.dispatchManifest.findMany({
      where: { originBranchId: branchId },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        destinationBranch: { select: { name: true } },
        courierPartner: { select: { name: true } },
        _count: { select: { items: true } },
      },
    }),
    ctx.db.dispatchManifest.findMany({
      where: { destinationBranchId: branchId },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        originBranch: { select: { name: true } },
        _count: { select: { items: true } },
      },
    }),
    ctx.db.shipment.findMany({
      where: {
        originBranchId: branchId,
        bookingConfirmation: "CONFIRMED",
        createdAt: { gte: since },
      },
      select: {
        currentStatus: true,
        totalAmount: true,
        createdAt: true,
        deliveredAt: true,
      },
    }),
  ]);

  const bookings = perfShipments.length;
  const delivered = perfShipments.filter(
    (s) => s.currentStatus === "DELIVERED"
  );
  const failed = perfShipments.filter(
    (s) => s.currentStatus === "DELIVERY_FAILED"
  ).length;
  const revenue = perfShipments
    .filter((s) => s.currentStatus !== "CANCELLED")
    .reduce((sum, s) => sum + Number(s.totalAmount), 0);

  const avgDeliveryHours =
    delivered.length > 0
      ? Number(
          (
            delivered.reduce((sum, s) => {
              const end = s.deliveredAt ?? s.createdAt;
              return sum + (end.getTime() - s.createdAt.getTime()) / 3600000;
            }, 0) / delivered.length
          ).toFixed(1)
        )
      : null;

  return {
    id: branch.id,
    name: branch.name,
    code: branch.code,
    isHub: branch.isHub,
    addressLine: branch.addressLine,
    city: branch.city,
    state: branch.state,
    postalCode: branch.postalCode,
    country: branch.country,
    phone: branch.phone,
    email: branch.email,
    managerId: branch.managerId,
    managerName: branch.manager?.name ?? null,
    isActive: branch.isActive,
    employees: branch.employees,
    performance: {
      days,
      bookings,
      delivered: delivered.length,
      failed,
      revenue: Number(revenue.toFixed(2)),
      avgDeliveryHours,
    },
    outgoingShipments: outgoingShipments.map((s) => ({
      ...s,
      totalAmount: Number(s.totalAmount),
      createdAt: s.createdAt.toISOString(),
    })),
    incomingShipments: incomingShipments.map((s) => ({
      ...s,
      totalAmount: Number(s.totalAmount),
      createdAt: s.createdAt.toISOString(),
    })),
    outgoingManifests: outgoingManifests.map((m) => ({
      id: m.id,
      manifestNumber: m.manifestNumber,
      type: m.type,
      status: m.status,
      destinationName:
        m.destinationBranch?.name ?? m.courierPartner?.name ?? "—",
      itemCount: m._count.items,
      createdAt: m.createdAt.toISOString(),
    })),
    incomingManifests: incomingManifests.map((m) => ({
      id: m.id,
      manifestNumber: m.manifestNumber,
      type: m.type,
      status: m.status,
      originName: m.originBranch.name,
      itemCount: m._count.items,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function createBranch(
  ctx: TenantAuthContext,
  rawInput: BranchInput
) {
  assertPermission(ctx, "branch.manage");
  const input = branchSchema.parse(rawInput);

  const dup = await ctx.db.branch.findUnique({
    where: { companyId_code: { companyId: ctx.companyId, code: input.code } },
  });
  if (dup) {
    throw new ConflictError(`Branch code "${input.code}" already exists`);
  }

  if (input.managerId) {
    const mgr = await ctx.db.user.findUnique({
      where: { id: input.managerId },
    });
    if (!mgr) throw new ValidationError("Selected manager not found");
  }

  const branch = await ctx.db.branch.create({
    data: {
      companyId: ctx.companyId,
      name: input.name,
      code: input.code,
      isHub: input.isHub,
      addressLine: input.addressLine,
      city: input.city,
      state: input.state?.trim() || null,
      postalCode: input.postalCode?.trim() || null,
      country: input.country.toUpperCase(),
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      managerId: input.managerId || null,
      isActive: input.isActive,
    },
  });

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "branch.created",
    entityType: "Branch",
    entityId: branch.id,
    metadata: { code: branch.code, name: branch.name },
  });

  return { id: branch.id };
}

export async function updateBranch(
  ctx: TenantAuthContext,
  branchId: string,
  rawInput: BranchInput
) {
  assertPermission(ctx, "branch.manage");
  const input = branchSchema.parse(rawInput);

  const existing = await ctx.db.branch.findUnique({
    where: { id: branchId },
  });
  if (!existing) throw new NotFoundError("Branch not found");

  if (input.code !== existing.code) {
    const dup = await ctx.db.branch.findUnique({
      where: { companyId_code: { companyId: ctx.companyId, code: input.code } },
    });
    if (dup) throw new ConflictError(`Branch code "${input.code}" already exists`);
  }

  if (input.managerId) {
    const mgr = await ctx.db.user.findUnique({
      where: { id: input.managerId },
    });
    if (!mgr) throw new ValidationError("Selected manager not found");
  }

  await ctx.db.branch.update({
    where: { id: branchId },
    data: {
      name: input.name,
      code: input.code,
      isHub: input.isHub,
      addressLine: input.addressLine,
      city: input.city,
      state: input.state?.trim() || null,
      postalCode: input.postalCode?.trim() || null,
      country: input.country.toUpperCase(),
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      managerId: input.managerId || null,
      isActive: input.isActive,
    },
  });

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "branch.updated",
    entityType: "Branch",
    entityId: branchId,
  });

  return { id: branchId };
}
