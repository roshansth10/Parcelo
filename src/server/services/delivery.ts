import type { Prisma } from "@prisma/client";
import type { TenantAuthContext } from "@/server/auth/context";
import { assertPermission } from "@/server/auth/context";
import { NotFoundError, ValidationError } from "@/server/errors";
import { isBranchScopedRole } from "@/server/rbac/permissions";
import { fromMinorUnits, subMinor, toMinorUnits } from "@/lib/money";
import {
  assignDeliverySchema,
  completeDeliverySchema,
  failDeliverySchema,
  reassignDeliverySchema,
} from "@/lib/validators/delivery";
import type { z } from "zod";
import { derivePaymentStatus } from "./shipments";
import { updateShipmentStatus } from "./shipment-status";
import { writeAuditLog } from "./audit";

export async function listDeliveryBoard(
  ctx: TenantAuthContext,
  completedDate?: string
) {
  assertPermission(ctx, "delivery.view");

  const branchWhere: Prisma.ShipmentWhereInput =
    isBranchScopedRole(ctx.role) && ctx.branchId
      ? {
          OR: [
            { currentBranchId: ctx.branchId },
            { destinationBranchId: ctx.branchId },
          ],
        }
      : {};

  const assignmentBranchWhere: Prisma.DeliveryAssignmentWhereInput =
    isBranchScopedRole(ctx.role) && ctx.branchId
      ? { branchId: ctx.branchId }
      : {};

  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);

  let completedWhere: Prisma.DeliveryAssignmentWhereInput = {
    status: "DELIVERED",
    ...assignmentBranchWhere,
  };
  if (completedDate) {
    const start = new Date(completedDate);
    if (!Number.isNaN(start.getTime())) {
      const end = new Date(start);
      end.setUTCDate(end.getUTCDate() + 1);
      completedWhere = {
        ...completedWhere,
        completedAt: { gte: start, lt: end },
      };
    }
  }

  const [toAssign, active, completed, agents] = await Promise.all([
    ctx.db.shipment.findMany({
      where: {
        currentStatus: { in: ["ARRIVED_AT_HUB", "DELIVERY_FAILED"] },
        bookingConfirmation: "CONFIRMED",
        ...branchWhere,
        deliveryAssignments: {
          none: { status: { in: ["ASSIGNED", "OUT_FOR_DELIVERY"] } },
        },
      },
      orderBy: { updatedAt: "asc" },
      include: {
        currentBranch: { select: { id: true, name: true } },
        destinationBranch: { select: { id: true, name: true } },
      },
    }),
    ctx.db.deliveryAssignment.findMany({
      where: {
        status: { in: ["ASSIGNED", "OUT_FOR_DELIVERY"] },
        ...assignmentBranchWhere,
      },
      orderBy: { assignedAt: "desc" },
      include: {
        agent: { select: { id: true, name: true, phone: true } },
        branch: { select: { name: true } },
        shipment: {
          select: {
            id: true,
            trackingNumber: true,
            receiverName: true,
            receiverPhone: true,
            receiverAddress: true,
            receiverCity: true,
            currentStatus: true,
            totalAmount: true,
            amountPaid: true,
            currency: true,
          },
        },
      },
    }),
    ctx.db.deliveryAssignment.findMany({
      where: completedWhere,
      orderBy: { completedAt: "desc" },
      take: 50,
      include: {
        agent: { select: { id: true, name: true } },
        shipment: {
          select: {
            id: true,
            trackingNumber: true,
            receiverName: true,
            destinationCity: true,
            currency: true,
          },
        },
        proof: true,
      },
    }),
    ctx.db.user.findMany({
      where: {
        role: "DELIVERY_AGENT",
        status: "ACTIVE",
        ...(isBranchScopedRole(ctx.role) && ctx.branchId
          ? { branchId: ctx.branchId }
          : {}),
      },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        phone: true,
        branch: { select: { name: true } },
        agentAssignments: {
          where: {
            OR: [
              { status: { in: ["ASSIGNED", "OUT_FOR_DELIVERY"] } },
              { assignedAt: { gte: startOfToday } },
            ],
          },
          select: { status: true },
        },
      },
    }),
  ]);

  return {
    toAssign: toAssign.map((s) => ({
      id: s.id,
      trackingNumber: s.trackingNumber,
      receiverName: s.receiverName,
      receiverPhone: s.receiverPhone,
      receiverAddress: s.receiverAddress,
      receiverCity: s.receiverCity,
      currentStatus: s.currentStatus,
      branchName:
        s.currentBranch?.name ?? s.destinationBranch?.name ?? "—",
      totalAmount: Number(s.totalAmount),
      amountPaid: Number(s.amountPaid),
      currency: s.currency,
    })),
    active: active.map((a) => ({
      id: a.id,
      status: a.status,
      agentId: a.agentId,
      agentName: a.agent.name,
      agentPhone: a.agent.phone,
      branchName: a.branch.name,
      assignedAt: a.assignedAt.toISOString(),
      startedAt: a.startedAt?.toISOString() ?? null,
      shipment: {
        ...a.shipment,
        totalAmount: Number(a.shipment.totalAmount),
        amountPaid: Number(a.shipment.amountPaid),
      },
    })),
    completed: completed.map((c) => ({
      id: c.id,
      agentName: c.agent.name,
      completedAt: c.completedAt?.toISOString() ?? null,
      shipment: c.shipment,
      proof: c.proof
        ? {
            recipientName: c.proof.recipientName,
            relationship: c.proof.relationship,
            signatureFileId: c.proof.signatureFileId,
            photoFileIds: c.proof.photoFileIds,
            collectedAmount: c.proof.collectedAmount
              ? Number(c.proof.collectedAmount)
              : null,
            remarks: c.proof.remarks,
          }
        : null,
    })),
    agents: agents.map((ag) => ({
      id: ag.id,
      name: ag.name,
      phone: ag.phone,
      branchName: ag.branch?.name ?? null,
      assigned: ag.agentAssignments.filter((x) => x.status === "ASSIGNED").length,
      outForDelivery: ag.agentAssignments.filter(
        (x) => x.status === "OUT_FOR_DELIVERY"
      ).length,
      deliveredToday: ag.agentAssignments.filter(
        (x) => x.status === "DELIVERED"
      ).length,
      failedToday: ag.agentAssignments.filter((x) => x.status === "FAILED")
        .length,
    })),
  };
}

export async function assignDeliveries(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof assignDeliverySchema>
) {
  assertPermission(ctx, "delivery.assign");
  const input = assignDeliverySchema.parse(rawInput);

  return ctx.db.$transaction(async (tx) => {
    const agent = await tx.user.findUnique({ where: { id: input.agentId } });
    if (!agent || agent.role !== "DELIVERY_AGENT" || agent.status !== "ACTIVE") {
      throw new ValidationError("Select an active delivery agent");
    }

    const shipments = await tx.shipment.findMany({
      where: {
        id: { in: input.shipmentIds },
        currentStatus: { in: ["ARRIVED_AT_HUB", "DELIVERY_FAILED"] },
      },
      include: {
        deliveryAssignments: {
          where: { status: { in: ["ASSIGNED", "OUT_FOR_DELIVERY"] } },
        },
      },
    });

    if (shipments.length !== new Set(input.shipmentIds).size) {
      throw new ValidationError(
        "Some selected shipments are not eligible for delivery assignment"
      );
    }

    for (const s of shipments) {
      if (s.deliveryAssignments.length > 0) {
        throw new ValidationError(
          `Shipment ${s.trackingNumber} already has an active assignment`
        );
      }
      const branchId =
        s.currentBranchId ?? s.destinationBranchId ?? s.originBranchId;
      await tx.deliveryAssignment.create({
        data: {
          companyId: ctx.companyId,
          shipmentId: s.id,
          agentId: agent.id,
          assignedById: ctx.userId,
          branchId,
          status: "ASSIGNED",
        },
      });
    }

    await writeAuditLog(tx, {
      companyId: ctx.companyId,
      actorId: ctx.userId,
      action: "delivery.assigned",
      entityType: "DeliveryAssignment",
      metadata: {
        agentId: agent.id,
        shipmentCount: shipments.length,
      },
    });
  });
}

export async function reassignDelivery(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof reassignDeliverySchema>
) {
  assertPermission(ctx, "delivery.assign");
  const input = reassignDeliverySchema.parse(rawInput);

  const [assignment, agent] = await Promise.all([
    ctx.db.deliveryAssignment.findUnique({ where: { id: input.assignmentId } }),
    ctx.db.user.findUnique({ where: { id: input.agentId } }),
  ]);

  if (!assignment) throw new NotFoundError("Assignment not found");
  if (!["ASSIGNED", "OUT_FOR_DELIVERY"].includes(assignment.status)) {
    throw new ValidationError("Only active assignments can be reassigned");
  }
  if (!agent || agent.role !== "DELIVERY_AGENT" || agent.status !== "ACTIVE") {
    throw new ValidationError("Select an active delivery agent");
  }

  await ctx.db.deliveryAssignment.update({
    where: { id: assignment.id },
    data: { agentId: agent.id },
  });
}

export async function cancelDeliveryAssignment(
  ctx: TenantAuthContext,
  assignmentId: string
) {
  assertPermission(ctx, "delivery.assign");

  const assignment = await ctx.db.deliveryAssignment.findUnique({
    where: { id: assignmentId },
  });
  if (!assignment) throw new NotFoundError("Assignment not found");
  if (!["ASSIGNED", "OUT_FOR_DELIVERY"].includes(assignment.status)) {
    throw new ValidationError("Only active assignments can be cancelled");
  }

  await ctx.db.deliveryAssignment.update({
    where: { id: assignment.id },
    data: { status: "CANCELLED", completedAt: new Date() },
  });
}

export async function listAgentAssignments(ctx: TenantAuthContext) {
  assertPermission(ctx, "delivery.perform");

  const assignments = await ctx.db.deliveryAssignment.findMany({
    where: {
      agentId: ctx.userId,
      status: { in: ["ASSIGNED", "OUT_FOR_DELIVERY", "DELIVERED", "FAILED"] },
    },
    orderBy: [{ assignedAt: "desc" }],
    take: 60,
    include: {
      shipment: {
        select: {
          id: true,
          trackingNumber: true,
          receiverName: true,
          receiverPhone: true,
          receiverAddress: true,
          receiverCity: true,
          specialInstructions: true,
          pieces: true,
          weight: true,
          totalAmount: true,
          amountPaid: true,
          currency: true,
          currentStatus: true,
        },
      },
      proof: true,
    },
  });

  return assignments.map((a) => {
    const cashToCollect = fromMinorUnits(
      Math.max(
        0,
        subMinor(
          toMinorUnits(Number(a.shipment.totalAmount)),
          toMinorUnits(Number(a.shipment.amountPaid))
        )
      )
    );
    return {
      id: a.id,
      status: a.status,
      attemptCount: a.attemptCount,
      assignedAt: a.assignedAt.toISOString(),
      startedAt: a.startedAt?.toISOString() ?? null,
      completedAt: a.completedAt?.toISOString() ?? null,
      cashToCollect,
      shipment: {
        ...a.shipment,
        weight: Number(a.shipment.weight),
        totalAmount: Number(a.shipment.totalAmount),
        amountPaid: Number(a.shipment.amountPaid),
      },
      hasProof: Boolean(a.proof),
    };
  });
}

export async function getAgentAssignmentById(
  ctx: TenantAuthContext,
  assignmentId: string
) {
  assertPermission(ctx, "delivery.perform");

  const assignment = await ctx.db.deliveryAssignment.findUnique({
    where: { id: assignmentId },
    include: {
      branch: true,
      shipment: true,
      attempts: { orderBy: { createdAt: "desc" } },
      proof: true,
    },
  });

  if (!assignment || assignment.agentId !== ctx.userId) {
    throw new NotFoundError("Delivery assignment not found");
  }

  const cashToCollect = fromMinorUnits(
    Math.max(
      0,
      subMinor(
        toMinorUnits(Number(assignment.shipment.totalAmount)),
        toMinorUnits(Number(assignment.shipment.amountPaid))
      )
    )
  );

  return {
    id: assignment.id,
    status: assignment.status,
    attemptCount: assignment.attemptCount,
    assignedAt: assignment.assignedAt.toISOString(),
    startedAt: assignment.startedAt?.toISOString() ?? null,
    completedAt: assignment.completedAt?.toISOString() ?? null,
    branchName: assignment.branch.name,
    cashToCollect,
    shipment: {
      id: assignment.shipment.id,
      trackingNumber: assignment.shipment.trackingNumber,
      senderName: assignment.shipment.senderName,
      receiverName: assignment.shipment.receiverName,
      receiverPhone: assignment.shipment.receiverPhone,
      receiverAddress: assignment.shipment.receiverAddress,
      receiverCity: assignment.shipment.receiverCity,
      specialInstructions: assignment.shipment.specialInstructions,
      pieces: assignment.shipment.pieces,
      weight: Number(assignment.shipment.weight),
      totalAmount: Number(assignment.shipment.totalAmount),
      amountPaid: Number(assignment.shipment.amountPaid),
      paymentStatus: assignment.shipment.paymentStatus,
      currency: assignment.shipment.currency,
      currentStatus: assignment.shipment.currentStatus,
    },
    attempts: assignment.attempts.map((att) => ({
      id: att.id,
      outcome: att.outcome,
      failureReason: att.failureReason,
      remarks: att.remarks,
      createdAt: att.createdAt.toISOString(),
    })),
    proof: assignment.proof
      ? {
          recipientName: assignment.proof.recipientName,
          relationship: assignment.proof.relationship,
          signatureFileId: assignment.proof.signatureFileId,
          photoFileIds: assignment.proof.photoFileIds,
          collectedAmount: assignment.proof.collectedAmount
            ? Number(assignment.proof.collectedAmount)
            : null,
          remarks: assignment.proof.remarks,
        }
      : null,
  };
}

export async function startDelivery(
  ctx: TenantAuthContext,
  assignmentId: string
) {
  assertPermission(ctx, "delivery.perform");

  return ctx.db.$transaction(async (tx) => {
    const assignment = await tx.deliveryAssignment.findUnique({
      where: { id: assignmentId },
      include: { branch: true, shipment: true },
    });
    if (!assignment || assignment.agentId !== ctx.userId) {
      throw new NotFoundError("Delivery assignment not found");
    }
    if (assignment.status !== "ASSIGNED") {
      throw new ValidationError("Delivery has already been started or completed");
    }

    await tx.deliveryAssignment.update({
      where: { id: assignment.id },
      data: {
        status: "OUT_FOR_DELIVERY",
        startedAt: new Date(),
      },
    });

    if (assignment.shipment.currentStatus !== "OUT_FOR_DELIVERY") {
      await updateShipmentStatus(
        ctx,
        assignment.shipmentId,
        "OUT_FOR_DELIVERY",
        {
          location: `${assignment.branch.name}, ${assignment.branch.city}`,
          branchId: assignment.branchId,
          remarks: `Out for delivery with ${ctx.userName}`,
        },
        tx
      );
    }
  });
}

export async function completeDelivery(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof completeDeliverySchema>
) {
  assertPermission(ctx, "delivery.perform");
  const input = completeDeliverySchema.parse(rawInput);

  return ctx.db.$transaction(async (tx) => {
    const assignment = await tx.deliveryAssignment.findUnique({
      where: { id: input.assignmentId },
      include: { branch: true, shipment: true },
    });
    if (!assignment || assignment.agentId !== ctx.userId) {
      throw new NotFoundError("Delivery assignment not found");
    }
    if (!["ASSIGNED", "OUT_FOR_DELIVERY"].includes(assignment.status)) {
      throw new ValidationError("This assignment is already closed");
    }

    // Validate uploaded POD files belong to this company
    const allFileIds = [
      ...(input.signatureFileId ? [input.signatureFileId] : []),
      ...input.photoFileIds,
    ];
    if (allFileIds.length > 0) {
      const files = await tx.storedFile.findMany({
        where: { id: { in: allFileIds } },
      });
      if (files.length !== new Set(allFileIds).size) {
        throw new ValidationError("One or more POD files are invalid");
      }
    }

    const now = new Date();
    const collectedMinor = toMinorUnits(input.collectedAmount ?? 0);
    const totalMinor = toMinorUnits(Number(assignment.shipment.totalAmount));
    const alreadyPaidMinor = toMinorUnits(Number(assignment.shipment.amountPaid));
    const remainingMinor = Math.max(0, subMinor(totalMinor, alreadyPaidMinor));

    if (collectedMinor > remainingMinor) {
      throw new ValidationError(
        "Collected amount exceeds remaining balance on shipment",
        { collectedAmount: ["Exceeds remaining balance"] }
      );
    }

    if (collectedMinor > 0) {
      const collected = fromMinorUnits(collectedMinor);
      const newPaid = fromMinorUnits(alreadyPaidMinor + collectedMinor);
      const newPayStatus = derivePaymentStatus(
        newPaid,
        Number(assignment.shipment.totalAmount)
      );

      await tx.payment.create({
        data: {
          companyId: ctx.companyId,
          shipmentId: assignment.shipmentId,
          amount: collected,
          method: "CASH",
          receivedById: ctx.userId,
          receivedAt: now,
          notes: "Cash collected upon delivery",
        },
      });

      await tx.shipment.update({
        where: { id: assignment.shipmentId },
        data: {
          amountPaid: newPaid,
          paymentStatus: newPayStatus,
          paymentMethod: assignment.shipment.paymentMethod ?? "CASH",
        },
      });
    }

    if (input.signatureFileId) {
      await tx.shipmentDocument.create({
        data: {
          companyId: ctx.companyId,
          shipmentId: assignment.shipmentId,
          fileId: input.signatureFileId,
          type: "POD_SIGNATURE",
          uploadedById: ctx.userId,
        },
      });
    }
    for (const photoId of input.photoFileIds) {
      await tx.shipmentDocument.create({
        data: {
          companyId: ctx.companyId,
          shipmentId: assignment.shipmentId,
          fileId: photoId,
          type: "POD_PHOTO",
          uploadedById: ctx.userId,
        },
      });
    }
    if (allFileIds.length > 0) {
      await tx.storedFile.updateMany({
        where: { id: { in: allFileIds } },
        data: { attachedAt: now },
      });
    }

    await tx.deliveryProof.create({
      data: {
        companyId: ctx.companyId,
        assignmentId: assignment.id,
        recipientName: input.recipientName.trim(),
        relationship: input.relationship?.trim() || null,
        signatureFileId: input.signatureFileId || null,
        photoFileIds: input.photoFileIds,
        collectedAmount:
          collectedMinor > 0 ? fromMinorUnits(collectedMinor) : null,
        remarks: input.remarks?.trim() || null,
      },
    });

    await tx.deliveryAttempt.create({
      data: {
        companyId: ctx.companyId,
        assignmentId: assignment.id,
        outcome: "DELIVERED",
        remarks: input.remarks?.trim() || `Received by ${input.recipientName.trim()}`,
      },
    });

    if (
      assignment.shipment.currentStatus === "ARRIVED_AT_HUB" ||
      assignment.shipment.currentStatus === "DELIVERY_FAILED"
    ) {
      await updateShipmentStatus(
        ctx,
        assignment.shipmentId,
        "OUT_FOR_DELIVERY",
        {
          location: `${assignment.branch.name}, ${assignment.branch.city}`,
          branchId: assignment.branchId,
          remarks: `Out for delivery with ${ctx.userName}`,
        },
        tx
      );
    }

    await updateShipmentStatus(
      ctx,
      assignment.shipmentId,
      "DELIVERED",
      {
        location: `${assignment.shipment.receiverCity}, ${assignment.shipment.receiverCountry}`,
        branchId: assignment.branchId,
        remarks: `Delivered to ${input.recipientName.trim()}`,
      },
      tx
    );

    await tx.deliveryAssignment.update({
      where: { id: assignment.id },
      data: {
        status: "DELIVERED",
        startedAt: assignment.startedAt ?? now,
        completedAt: now,
        attemptCount: assignment.attemptCount + 1,
      },
    });
  });
}

export async function failDelivery(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof failDeliverySchema>
) {
  assertPermission(ctx, "delivery.perform");
  const input = failDeliverySchema.parse(rawInput);

  return ctx.db.$transaction(async (tx) => {
    const assignment = await tx.deliveryAssignment.findUnique({
      where: { id: input.assignmentId },
      include: { branch: true, shipment: true },
    });
    if (!assignment || assignment.agentId !== ctx.userId) {
      throw new NotFoundError("Delivery assignment not found");
    }
    if (!["ASSIGNED", "OUT_FOR_DELIVERY"].includes(assignment.status)) {
      throw new ValidationError("This assignment is already closed");
    }

    const now = new Date();
    await tx.deliveryAttempt.create({
      data: {
        companyId: ctx.companyId,
        assignmentId: assignment.id,
        outcome: "FAILED",
        failureReason: input.failureReason,
        remarks: input.remarks.trim(),
      },
    });

    if (
      assignment.shipment.currentStatus === "ARRIVED_AT_HUB" ||
      assignment.shipment.currentStatus === "DELIVERY_FAILED"
    ) {
      await updateShipmentStatus(
        ctx,
        assignment.shipmentId,
        "OUT_FOR_DELIVERY",
        {
          location: `${assignment.branch.name}, ${assignment.branch.city}`,
          branchId: assignment.branchId,
          remarks: `Attempted by ${ctx.userName}`,
        },
        tx
      );
    }

    await updateShipmentStatus(
      ctx,
      assignment.shipmentId,
      "DELIVERY_FAILED",
      {
        location: `${assignment.shipment.receiverCity}, ${assignment.shipment.receiverCountry}`,
        branchId: assignment.branchId,
        remarks: `${input.failureReason}: ${input.remarks.trim()}`,
      },
      tx
    );

    await tx.deliveryAssignment.update({
      where: { id: assignment.id },
      data: {
        status: "FAILED",
        startedAt: assignment.startedAt ?? now,
        completedAt: now,
        attemptCount: assignment.attemptCount + 1,
      },
    });
  });
}
