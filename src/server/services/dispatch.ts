import type { ManifestStatus, ManifestType, Prisma } from "@prisma/client";
import type { TenantAuthContext } from "@/server/auth/context";
import { assertPermission } from "@/server/auth/context";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { isBranchScopedRole } from "@/server/rbac/permissions";
import {
  addManifestItemsSchema,
  createManifestSchema,
  dispatchManifestSchema,
  receiveManifestSchema,
} from "@/lib/validators/dispatch";
import type { z } from "zod";
import { generateManifestNumber } from "./sequences";
import { updateShipmentStatus } from "./shipment-status";
import { writeAuditLog } from "./audit";

export async function listDispatchBoard(ctx: TenantAuthContext) {
  assertPermission(ctx, "dispatch.view");

  const branchFilter: Prisma.ShipmentWhereInput =
    isBranchScopedRole(ctx.role) && ctx.branchId
      ? {
          OR: [
            { currentBranchId: ctx.branchId },
            {
              AND: [{ currentBranchId: null }, { originBranchId: ctx.branchId }],
            },
          ],
        }
      : {};

  const manifestBranchFilter: Prisma.DispatchManifestWhereInput =
    isBranchScopedRole(ctx.role) && ctx.branchId
      ? {
          OR: [
            { originBranchId: ctx.branchId },
            { destinationBranchId: ctx.branchId },
          ],
        }
      : {};

  const incomingFilter: Prisma.DispatchManifestWhereInput =
    isBranchScopedRole(ctx.role) && ctx.branchId
      ? {
          destinationBranchId: ctx.branchId,
          status: { in: ["DISPATCHED", "IN_TRANSIT"] },
        }
      : {
          type: "BRANCH_TRANSFER",
          status: { in: ["DISPATCHED", "IN_TRANSIT"] },
        };

  const [readyShipments, manifests, incomingManifests] = await Promise.all([
    ctx.db.shipment.findMany({
      where: {
        currentStatus: "READY_FOR_DISPATCH",
        bookingConfirmation: "CONFIRMED",
        ...branchFilter,
        manifestItems: {
          none: {
            manifest: { status: { in: ["DRAFT", "DISPATCHED", "IN_TRANSIT"] } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
      include: {
        originBranch: { select: { id: true, name: true, code: true } },
        destinationBranch: { select: { id: true, name: true, code: true } },
        currentBranch: { select: { id: true, name: true, code: true } },
        serviceType: { select: { name: true } },
      },
    }),
    ctx.db.dispatchManifest.findMany({
      where: manifestBranchFilter,
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        originBranch: { select: { name: true, code: true } },
        destinationBranch: { select: { name: true, code: true } },
        courierPartner: { select: { name: true } },
        createdBy: { select: { name: true } },
        _count: { select: { items: true } },
      },
    }),
    ctx.db.dispatchManifest.findMany({
      where: incomingFilter,
      orderBy: { dispatchedAt: "desc" },
      include: {
        originBranch: { select: { name: true, code: true } },
        destinationBranch: { select: { name: true, code: true } },
        _count: { select: { items: true } },
      },
    }),
  ]);

  return {
    readyShipments: readyShipments.map((s) => ({
      id: s.id,
      trackingNumber: s.trackingNumber,
      scope: s.scope,
      serviceTypeName: s.serviceType.name,
      originBranchId: s.originBranchId,
      originBranchName: s.originBranch.name,
      destinationBranchId: s.destinationBranchId,
      destinationBranchName: s.destinationBranch?.name ?? null,
      currentBranchId: s.currentBranchId,
      currentBranchName: s.currentBranch?.name ?? s.originBranch.name,
      destinationCity: s.destinationCity,
      destinationCountry: s.destinationCountry,
      receiverName: s.receiverName,
      weight: Number(s.weight),
      pieces: s.pieces,
      createdAt: s.createdAt.toISOString(),
    })),
    manifests: manifests.map((m) => ({
      id: m.id,
      manifestNumber: m.manifestNumber,
      type: m.type,
      status: m.status,
      originBranchId: m.originBranchId,
      originBranchName: m.originBranch.name,
      destinationBranchId: m.destinationBranchId,
      destinationBranchName: m.destinationBranch?.name ?? null,
      courierPartnerName: m.courierPartner?.name ?? null,
      vehicleNumber: m.vehicleNumber,
      driverName: m.driverName,
      itemCount: m._count.items,
      createdByName: m.createdBy.name,
      dispatchedAt: m.dispatchedAt?.toISOString() ?? null,
      receivedAt: m.receivedAt?.toISOString() ?? null,
      createdAt: m.createdAt.toISOString(),
    })),
    incomingManifests: incomingManifests.map((m) => ({
      id: m.id,
      manifestNumber: m.manifestNumber,
      status: m.status,
      originBranchName: m.originBranch.name,
      destinationBranchName: m.destinationBranch?.name ?? "—",
      vehicleNumber: m.vehicleNumber,
      driverName: m.driverName,
      itemCount: m._count.items,
      dispatchedAt: m.dispatchedAt?.toISOString() ?? null,
    })),
  };
}

export async function getManifestById(
  ctx: TenantAuthContext,
  manifestId: string
) {
  assertPermission(ctx, "dispatch.view");

  const manifest = await ctx.db.dispatchManifest.findUnique({
    where: { id: manifestId },
    include: {
      originBranch: true,
      destinationBranch: true,
      courierPartner: true,
      createdBy: { select: { id: true, name: true } },
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          shipment: {
            include: {
              serviceType: { select: { name: true } },
              partnerReferences: {
                orderBy: { createdAt: "desc" },
                take: 1,
                select: { awbNumber: true },
              },
            },
          },
        },
      },
      handovers: {
        orderBy: { createdAt: "desc" },
        include: { handedBy: { select: { name: true } } },
      },
    },
  });

  if (!manifest) throw new NotFoundError("Manifest not found");

  if (
    isBranchScopedRole(ctx.role) &&
    ctx.branchId &&
    manifest.originBranchId !== ctx.branchId &&
    manifest.destinationBranchId !== ctx.branchId
  ) {
    throw new ForbiddenError("Branch access denied");
  }

  return {
    id: manifest.id,
    manifestNumber: manifest.manifestNumber,
    type: manifest.type as ManifestType,
    status: manifest.status as ManifestStatus,
    originBranchId: manifest.originBranchId,
    originBranchName: manifest.originBranch.name,
    originBranchCity: manifest.originBranch.city,
    destinationBranchId: manifest.destinationBranchId,
    destinationBranchName: manifest.destinationBranch?.name ?? null,
    destinationBranchCity: manifest.destinationBranch?.city ?? null,
    courierPartnerId: manifest.courierPartnerId,
    courierPartnerName: manifest.courierPartner?.name ?? null,
    vehicleNumber: manifest.vehicleNumber,
    driverName: manifest.driverName,
    driverPhone: manifest.driverPhone,
    notes: manifest.notes,
    createdByName: manifest.createdBy.name,
    dispatchedAt: manifest.dispatchedAt?.toISOString() ?? null,
    receivedAt: manifest.receivedAt?.toISOString() ?? null,
    createdAt: manifest.createdAt.toISOString(),
    items: manifest.items.map((it) => ({
      id: it.id,
      shipmentId: it.shipmentId,
      trackingNumber: it.shipment.trackingNumber,
      senderName: it.shipment.senderName,
      receiverName: it.shipment.receiverName,
      destinationCity: it.shipment.destinationCity,
      destinationCountry: it.shipment.destinationCountry,
      serviceTypeName: it.shipment.serviceType.name,
      weight: Number(it.shipment.weight),
      pieces: it.shipment.pieces,
      currentStatus: it.shipment.currentStatus,
      awbNumber: it.shipment.partnerReferences[0]?.awbNumber ?? null,
      received: it.received,
      receivedAt: it.receivedAt?.toISOString() ?? null,
      remarks: it.remarks,
    })),
    handovers: manifest.handovers.map((h) => ({
      id: h.id,
      type: h.type,
      handedByName: h.handedBy.name,
      receivedByName: h.receivedByName,
      remarks: h.remarks,
      createdAt: h.createdAt.toISOString(),
    })),
  };
}

export async function createManifest(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof createManifestSchema>
) {
  assertPermission(ctx, "dispatch.manage");
  const input = createManifestSchema.parse(rawInput);

  if (
    isBranchScopedRole(ctx.role) &&
    ctx.branchId &&
    input.originBranchId !== ctx.branchId
  ) {
    throw new ForbiddenError("You can only create manifests from your branch");
  }

  if (input.type === "BRANCH_TRANSFER") {
    if (!input.destinationBranchId) {
      throw new ValidationError("Select a destination branch for branch transfer", {
        destinationBranchId: ["Destination branch is required"],
      });
    }
    if (input.destinationBranchId === input.originBranchId) {
      throw new ValidationError("Destination branch must differ from origin branch", {
        destinationBranchId: ["Choose a different branch"],
      });
    }
  } else if (!input.courierPartnerId) {
    throw new ValidationError("Select a courier partner for partner handover", {
      courierPartnerId: ["Courier partner is required"],
    });
  }

  return ctx.db.$transaction(async (tx) => {
    const originBranch = await tx.branch.findUnique({
      where: { id: input.originBranchId },
    });
    if (!originBranch) throw new ValidationError("Origin branch not found");

    if (input.destinationBranchId) {
      const destBranch = await tx.branch.findUnique({
        where: { id: input.destinationBranchId },
      });
      if (!destBranch) throw new ValidationError("Destination branch not found");
    }
    if (input.courierPartnerId) {
      const partner = await tx.courierPartner.findUnique({
        where: { id: input.courierPartnerId },
      });
      if (!partner) throw new ValidationError("Courier partner not found");
    }

    const manifestNumber = await generateManifestNumber(tx, ctx.companyId);

    const manifest = await tx.dispatchManifest.create({
      data: {
        companyId: ctx.companyId,
        manifestNumber,
        type: input.type,
        status: "DRAFT",
        originBranchId: input.originBranchId,
        destinationBranchId:
          input.type === "BRANCH_TRANSFER" ? input.destinationBranchId! : null,
        courierPartnerId:
          input.type === "PARTNER_HANDOVER" ? input.courierPartnerId! : null,
        vehicleNumber: input.vehicleNumber?.trim() || null,
        driverName: input.driverName?.trim() || null,
        driverPhone: input.driverPhone?.trim() || null,
        notes: input.notes?.trim() || null,
        createdById: ctx.userId,
      },
    });

    if (input.shipmentIds.length > 0) {
      const shipments = await tx.shipment.findMany({
        where: {
          id: { in: input.shipmentIds },
          currentStatus: "READY_FOR_DISPATCH",
        },
      });
      if (shipments.length !== new Set(input.shipmentIds).size) {
        throw new ValidationError(
          "Some selected shipments are not ready for dispatch"
        );
      }
      await tx.manifestItem.createMany({
        data: shipments.map((s) => ({
          companyId: ctx.companyId,
          manifestId: manifest.id,
          shipmentId: s.id,
        })),
      });
    }

    await writeAuditLog(tx, {
      companyId: ctx.companyId,
      actorId: ctx.userId,
      action: "manifest.created",
      entityType: "DispatchManifest",
      entityId: manifest.id,
      metadata: { manifestNumber: manifest.manifestNumber, type: manifest.type },
    });

    return { id: manifest.id, manifestNumber: manifest.manifestNumber };
  });
}

export async function addManifestItems(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof addManifestItemsSchema>
) {
  assertPermission(ctx, "dispatch.manage");
  const input = addManifestItemsSchema.parse(rawInput);

  return ctx.db.$transaction(async (tx) => {
    const manifest = await tx.dispatchManifest.findUnique({
      where: { id: input.manifestId },
    });
    if (!manifest) throw new NotFoundError("Manifest not found");
    if (manifest.status !== "DRAFT") {
      throw new ValidationError("Items can only be added to DRAFT manifests");
    }

    const shipments = await tx.shipment.findMany({
      where: {
        id: { in: input.shipmentIds },
        currentStatus: "READY_FOR_DISPATCH",
      },
    });
    if (shipments.length !== new Set(input.shipmentIds).size) {
      throw new ValidationError("Some shipments are not ready for dispatch");
    }

    await tx.manifestItem.createMany({
      data: shipments.map((s) => ({
        companyId: ctx.companyId,
        manifestId: manifest.id,
        shipmentId: s.id,
      })),
      skipDuplicates: true,
    });
  });
}

export async function removeManifestItem(
  ctx: TenantAuthContext,
  manifestId: string,
  shipmentId: string
) {
  assertPermission(ctx, "dispatch.manage");

  const manifest = await ctx.db.dispatchManifest.findUnique({
    where: { id: manifestId },
  });
  if (!manifest) throw new NotFoundError("Manifest not found");
  if (manifest.status !== "DRAFT") {
    throw new ValidationError("Items can only be removed from DRAFT manifests");
  }

  await ctx.db.manifestItem.deleteMany({
    where: { manifestId, shipmentId },
  });
}

export async function dispatchManifest(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof dispatchManifestSchema>
) {
  assertPermission(ctx, "dispatch.manage");
  const input = dispatchManifestSchema.parse(rawInput);

  return ctx.db.$transaction(async (tx) => {
    const manifest = await tx.dispatchManifest.findUnique({
      where: { id: input.manifestId },
      include: {
        originBranch: true,
        destinationBranch: true,
        courierPartner: true,
        items: true,
      },
    });
    if (!manifest) throw new NotFoundError("Manifest not found");
    if (manifest.status !== "DRAFT") {
      throw new ValidationError("Only DRAFT manifests can be dispatched");
    }
    if (manifest.items.length === 0) {
      throw new ValidationError("Add at least one shipment before dispatching");
    }
    if (
      isBranchScopedRole(ctx.role) &&
      ctx.branchId &&
      manifest.originBranchId !== ctx.branchId
    ) {
      throw new ForbiddenError("You can only dispatch manifests from your branch");
    }

    const awbMap = new Map(
      input.awbs
        .filter((a) => a.awbNumber?.trim())
        .map((a) => [a.shipmentId, a.awbNumber!.trim()])
    );

    const now = new Date();
    const location = `${manifest.originBranch.name}, ${manifest.originBranch.city}`;
    const remarksBase =
      manifest.type === "BRANCH_TRANSFER"
        ? `Dispatched to ${manifest.destinationBranch?.name ?? "destination"} (${manifest.manifestNumber})`
        : `Handed over to partner ${manifest.courierPartner?.name ?? ""} (${manifest.manifestNumber})`;

    for (const item of manifest.items) {
      await updateShipmentStatus(
        ctx,
        item.shipmentId,
        "DISPATCHED",
        {
          location,
          branchId: manifest.originBranchId,
          remarks: input.remarks?.trim()
            ? `${remarksBase} — ${input.remarks.trim()}`
            : remarksBase,
        },
        tx
      );

      if (manifest.type === "PARTNER_HANDOVER" && manifest.courierPartnerId) {
        await tx.shipment.update({
          where: { id: item.shipmentId },
          data: { courierPartnerId: manifest.courierPartnerId },
        });
        await tx.partnerTrackingReference.create({
          data: {
            companyId: ctx.companyId,
            shipmentId: item.shipmentId,
            partnerId: manifest.courierPartnerId,
            awbNumber: awbMap.get(item.shipmentId) ?? null,
            handedOverAt: now,
            notes: `Handover via manifest ${manifest.manifestNumber}`,
          },
        });
      }
    }

    await tx.handover.create({
      data: {
        companyId: ctx.companyId,
        manifestId: manifest.id,
        type: manifest.type === "PARTNER_HANDOVER" ? "PARTNER" : "DISPATCH",
        handedById: ctx.userId,
        receivedByName: input.receivedByName.trim(),
        remarks: input.remarks?.trim() || null,
      },
    });

    await tx.dispatchManifest.update({
      where: { id: manifest.id },
      data: {
        status: "DISPATCHED",
        dispatchedAt: now,
      },
    });

    await writeAuditLog(tx, {
      companyId: ctx.companyId,
      actorId: ctx.userId,
      action: "manifest.dispatched",
      entityType: "DispatchManifest",
      entityId: manifest.id,
      metadata: {
        manifestNumber: manifest.manifestNumber,
        itemCount: manifest.items.length,
      },
    });
  });
}

export async function markManifestInTransit(
  ctx: TenantAuthContext,
  manifestId: string
) {
  assertPermission(ctx, "dispatch.manage");

  return ctx.db.$transaction(async (tx) => {
    const manifest = await tx.dispatchManifest.findUnique({
      where: { id: manifestId },
      include: { originBranch: true, items: { include: { shipment: true } } },
    });
    if (!manifest) throw new NotFoundError("Manifest not found");
    if (manifest.status !== "DISPATCHED") {
      throw new ValidationError("Manifest must be DISPATCHED first");
    }

    for (const item of manifest.items) {
      if (item.shipment.currentStatus === "DISPATCHED") {
        await updateShipmentStatus(
          ctx,
          item.shipmentId,
          "IN_TRANSIT",
          {
            location: `In transit from ${manifest.originBranch.city}`,
            remarks: `Manifest ${manifest.manifestNumber} in transit`,
          },
          tx
        );
      }
    }

    await tx.dispatchManifest.update({
      where: { id: manifest.id },
      data: { status: "IN_TRANSIT" },
    });
  });
}

export async function receiveManifest(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof receiveManifestSchema>
) {
  assertPermission(ctx, "dispatch.manage");
  const input = receiveManifestSchema.parse(rawInput);

  return ctx.db.$transaction(async (tx) => {
    const manifest = await tx.dispatchManifest.findUnique({
      where: { id: input.manifestId },
      include: {
        destinationBranch: true,
        items: { include: { shipment: true } },
      },
    });
    if (!manifest) throw new NotFoundError("Manifest not found");
    if (manifest.type !== "BRANCH_TRANSFER" || !manifest.destinationBranch) {
      throw new ValidationError("Only branch transfer manifests can be received");
    }
    if (!["DISPATCHED", "IN_TRANSIT"].includes(manifest.status)) {
      throw new ValidationError("Manifest is not awaiting receipt");
    }
    if (
      isBranchScopedRole(ctx.role) &&
      ctx.branchId &&
      manifest.destinationBranchId !== ctx.branchId
    ) {
      throw new ForbiddenError(
        "Only staff at the destination branch can receive this manifest"
      );
    }

    const itemDecisions = new Map(
      input.items.map((i) => [i.manifestItemId, i])
    );
    const now = new Date();
    const destBranch = manifest.destinationBranch;
    const location = `${destBranch.name}, ${destBranch.city}`;

    for (const item of manifest.items) {
      const decision = itemDecisions.get(item.id);
      const isReceived = decision ? decision.received : true;

      await tx.manifestItem.update({
        where: { id: item.id },
        data: {
          received: isReceived,
          receivedAt: isReceived ? now : null,
          remarks: decision?.remarks?.trim() || null,
        },
      });

      if (
        isReceived &&
        ["DISPATCHED", "IN_TRANSIT"].includes(item.shipment.currentStatus)
      ) {
        await updateShipmentStatus(
          ctx,
          item.shipmentId,
          "ARRIVED_AT_HUB",
          {
            location,
            branchId: destBranch.id,
            remarks: `Received via manifest ${manifest.manifestNumber}`,
            bypassRoleStatusCheck: true,
          },
          tx
        );
      }
    }

    await tx.handover.create({
      data: {
        companyId: ctx.companyId,
        manifestId: manifest.id,
        type: "RECEIVE",
        handedById: ctx.userId,
        receivedByName: input.receivedByName.trim(),
        receivedById: ctx.userId,
        remarks: input.remarks?.trim() || null,
      },
    });

    await tx.dispatchManifest.update({
      where: { id: manifest.id },
      data: {
        status: "RECEIVED",
        receivedAt: now,
      },
    });

    await writeAuditLog(tx, {
      companyId: ctx.companyId,
      actorId: ctx.userId,
      action: "manifest.received",
      entityType: "DispatchManifest",
      entityId: manifest.id,
      metadata: { manifestNumber: manifest.manifestNumber },
    });
  });
}
