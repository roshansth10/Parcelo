import type { PickupStatus, Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import type { TenantAuthContext } from "@/server/auth/context";
import { assertPermission } from "@/server/auth/context";
import { NotFoundError, ValidationError } from "@/server/errors";
import {
  publicPickupSchema,
  updatePickupSchema,
} from "@/lib/validators/pickup";
import type { z } from "zod";
import { generatePickupNumber } from "./sequences";
import { writeAuditLog } from "./audit";

export async function listPickupRequests(
  ctx: TenantAuthContext,
  filters: { q?: string; status?: PickupStatus } = {}
) {
  assertPermission(ctx, "pickup.view");

  const where: Prisma.PickupRequestWhereInput = {};
  if (filters.status) where.status = filters.status;
  if (filters.q?.trim()) {
    const q = filters.q.trim();
    where.OR = [
      { requestNumber: { contains: q, mode: "insensitive" } },
      { name: { contains: q, mode: "insensitive" } },
      { phone: { contains: q, mode: "insensitive" } },
      { city: { contains: q, mode: "insensitive" } },
    ];
  }

  const rows = await ctx.db.pickupRequest.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      assignedTo: { select: { id: true, name: true } },
      shipment: {
        select: {
          id: true,
          trackingNumber: true,
          paymentStatus: true,
          onlinePaymentStatus: true,
        },
      },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    requestNumber: r.requestNumber,
    name: r.name,
    phone: r.phone,
    email: r.email,
    pickupAddress: r.pickupAddress,
    city: r.city,
    preferredDate: r.preferredDate?.toISOString() ?? null,
    timeWindow: r.timeWindow,
    parcelDescription: r.parcelDescription,
    approxWeight: r.approxWeight ? Number(r.approxWeight) : null,
    destinationCity: r.destinationCity,
    destinationCountry: r.destinationCountry,
    status: r.status,
    assignedToId: r.assignedToId,
    assignedToName: r.assignedTo?.name ?? null,
    shipmentId: r.shipmentId,
    shipmentTrackingNumber: r.shipment?.trackingNumber ?? null,
    shipmentPaymentStatus: r.shipment?.paymentStatus ?? null,
    shipmentOnlinePaymentStatus: r.shipment?.onlinePaymentStatus ?? null,
    notes: r.notes,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function getPickupRequestById(
  ctx: TenantAuthContext,
  id: string
) {
  assertPermission(ctx, "pickup.view");

  const r = await ctx.db.pickupRequest.findUnique({ where: { id } });
  if (!r) throw new NotFoundError("Pickup request not found");

  return {
    id: r.id,
    requestNumber: r.requestNumber,
    name: r.name,
    phone: r.phone,
    email: r.email,
    pickupAddress: r.pickupAddress,
    city: r.city,
    destinationCity: r.destinationCity,
    destinationCountry: r.destinationCountry,
    parcelDescription: r.parcelDescription,
    approxWeight: r.approxWeight ? Number(r.approxWeight) : null,
    notes: r.notes,
  };
}

export async function createPublicPickupRequest(
  rawInput: z.infer<typeof publicPickupSchema>
) {
  const input = publicPickupSchema.parse(rawInput);

  const company = await prisma.company.findUnique({
    where: { slug: input.companySlug },
  });
  if (!company || company.status === "SUSPENDED") {
    throw new NotFoundError("Courier portal not found");
  }

  let preferredDate: Date | null = null;
  if (input.preferredDate) {
    const d = new Date(input.preferredDate);
    if (!Number.isNaN(d.getTime())) preferredDate = d;
  }

  return prisma.$transaction(async (tx) => {
    const requestNumber = await generatePickupNumber(tx, company.id);
    const created = await tx.pickupRequest.create({
      data: {
        companyId: company.id,
        requestNumber,
        name: input.name,
        phone: input.phone,
        email: input.email?.trim() || null,
        pickupAddress: input.pickupAddress,
        city: input.city,
        preferredDate,
        timeWindow: input.timeWindow?.trim() || null,
        parcelDescription: input.parcelDescription,
        approxWeight: input.approxWeight ?? null,
        destinationCity: input.destinationCity,
        destinationCountry: input.destinationCountry.toUpperCase(),
        status: "NEW",
        notes: input.notes?.trim() || null,
      },
    });
    return {
      id: created.id,
      requestNumber: created.requestNumber,
    };
  });
}

export async function updatePickupRequest(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof updatePickupSchema>
) {
  assertPermission(ctx, "pickup.manage");
  const input = updatePickupSchema.parse(rawInput);

  const existing = await ctx.db.pickupRequest.findUnique({
    where: { id: input.id },
  });
  if (!existing) throw new NotFoundError("Pickup request not found");

  if (input.assignedToId) {
    const user = await ctx.db.user.findUnique({
      where: { id: input.assignedToId },
    });
    if (!user) throw new ValidationError("Assigned staff member not found");
  }

  await ctx.db.pickupRequest.update({
    where: { id: existing.id },
    data: {
      status: input.status,
      assignedToId: input.assignedToId || null,
      notes: input.notes?.trim() || null,
    },
  });

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "pickup.updated",
    entityType: "PickupRequest",
    entityId: existing.id,
    metadata: { status: input.status },
  });
}
