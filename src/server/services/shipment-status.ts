import type { ShipmentStatus } from "@prisma/client";
import type { TenantAuthContext } from "@/server/auth/context";
import type { TenantDbOrTx } from "@/server/tenant-db";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { isBranchScopedRole } from "@/server/rbac/permissions";
import { canRoleSetStatus } from "@/server/rbac/status-rules";
import {
  getStatusLabel,
  isStatusTransitionAllowed,
} from "@/server/rbac/workflow";
import { writeAuditLog } from "./audit";

export interface StatusUpdateOptions {
  location?: string | null;
  branchId?: string | null;
  remarks?: string | null;
  isPublic?: boolean;
  cancelReason?: string | null;
  /** Internal flag for system-driven transitions like manifest dispatch/receive or POD completion */
  bypassRoleStatusCheck?: boolean;
}

export async function updateShipmentStatus(
  ctx: TenantAuthContext,
  shipmentId: string,
  toStatus: ShipmentStatus,
  opts: StatusUpdateOptions = {},
  existingTx?: TenantDbOrTx
) {
  const run = async (tx: TenantDbOrTx) => {
    const shipment = await tx.shipment.findUnique({
      where: { id: shipmentId },
    });
    if (!shipment) {
      throw new NotFoundError("Shipment not found");
    }

    // Branch scoping enforcement for staff
    if (isBranchScopedRole(ctx.role)) {
      const userBranchId = ctx.branchId;
      const inScope =
        userBranchId &&
        (shipment.originBranchId === userBranchId ||
          shipment.destinationBranchId === userBranchId ||
          shipment.currentBranchId === userBranchId);
      if (!inScope) {
        throw new ForbiddenError(
          "You can only update shipments associated with your assigned branch"
        );
      }
    }

    if (
      shipment.bookingConfirmation !== "CONFIRMED" &&
      toStatus !== "CANCELLED"
    ) {
      throw new ValidationError(
        "This shipment cannot be processed or dispatched until online payment is confirmed."
      );
    }

    // Workflow transition validation
    if (
      !isStatusTransitionAllowed(
        ctx.settings.statusWorkflow,
        shipment.currentStatus,
        toStatus
      )
    ) {
      const fromLabel = getStatusLabel(
        ctx.settings.statusWorkflow,
        shipment.currentStatus
      );
      const toLabel = getStatusLabel(ctx.settings.statusWorkflow, toStatus);
      throw new ValidationError(
        `Cannot transition shipment from "${fromLabel}" to "${toLabel}"`,
        {
          toStatus: [
            `Transition from ${shipment.currentStatus} to ${toStatus} is not permitted by workflow`,
          ],
        }
      );
    }

    // Role target-status validation
    if (!opts.bypassRoleStatusCheck && !canRoleSetStatus(ctx.role, toStatus)) {
      throw new ForbiddenError(
        `Your role (${ctx.role}) cannot set status to ${toStatus}`
      );
    }

    if (toStatus === "CANCELLED") {
      if (!ctx.permissions.has("shipment.cancel")) {
        throw new ForbiddenError("Missing shipment.cancel permission");
      }
      const reason = opts.cancelReason?.trim() || opts.remarks?.trim();
      if (!reason) {
        throw new ValidationError("Cancellation reason is required", {
          cancelReason: ["Please provide a reason for cancelling"],
        });
      }
    }

    if (ctx.role === "DELIVERY_AGENT" && !opts.bypassRoleStatusCheck) {
      const activeAssignment = await tx.deliveryAssignment.findFirst({
        where: {
          shipmentId,
          agentId: ctx.userId,
          status: { in: ["ASSIGNED", "OUT_FOR_DELIVERY"] },
        },
      });
      if (!activeAssignment) {
        throw new ForbiddenError(
          "Delivery agents can only update shipments actively assigned to them"
        );
      }
    }

    let resolvedBranchId = opts.branchId ?? shipment.currentBranchId;
    if (opts.branchId) {
      const branch = await tx.branch.findUnique({
        where: { id: opts.branchId },
      });
      if (!branch) {
        throw new ValidationError("Invalid branch specified");
      }
      resolvedBranchId = branch.id;
    }

    const defaultLocation =
      ctx.branchName && ctx.branchCity
        ? `${ctx.branchName}, ${ctx.branchCity}`
        : ctx.branchName || ctx.company.city || ctx.company.name;

    const location = opts.location?.trim() || defaultLocation;
    const now = new Date();

    const updated = await tx.shipment.update({
      where: { id: shipmentId },
      data: {
        currentStatus: toStatus,
        currentBranchId: resolvedBranchId,
        deliveredAt: toStatus === "DELIVERED" ? now : shipment.deliveredAt,
        cancelledAt: toStatus === "CANCELLED" ? now : shipment.cancelledAt,
        cancelReason:
          toStatus === "CANCELLED"
            ? opts.cancelReason?.trim() || opts.remarks?.trim() || null
            : shipment.cancelReason,
      },
    });

    const event = await tx.shipmentEvent.create({
      data: {
        companyId: ctx.companyId,
        shipmentId,
        status: toStatus,
        location,
        branchId: resolvedBranchId ?? ctx.branchId ?? null,
        remarks: opts.remarks?.trim() || null,
        isPublic: opts.isPublic ?? true,
        createdById: ctx.userId,
      },
    });

    await writeAuditLog(tx, {
      companyId: ctx.companyId,
      actorId: ctx.userId,
      action: "shipment.status.updated",
      entityType: "Shipment",
      entityId: shipmentId,
      metadata: {
        trackingNumber: shipment.trackingNumber,
        from: shipment.currentStatus,
        to: toStatus,
        location,
      },
    });

    return { shipment: updated, event };
  };

  if (existingTx) {
    return run(existingTx);
  }
  return ctx.db.$transaction(run);
}
