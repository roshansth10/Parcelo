import type { ShipmentStatus } from "@prisma/client";
import { prisma } from "@/server/db";
import type { TenantAuthContext } from "@/server/auth/context";
import { assertPermission } from "@/server/auth/context";
import { NotFoundError } from "@/server/errors";
import {
  getStatusLabel,
  parseStatusWorkflow,
} from "@/server/rbac/workflow";
import { getAllowedTargetStatusesForRole } from "@/server/rbac/status-rules";
import { buildExternalTrackingUrl } from "@/lib/format";
import { updateShipmentStatus } from "./shipment-status";

export interface PublicTrackingDTO {
  trackingNumber: string;
  currentStatus: ShipmentStatus;
  statusLabel: string;
  scope: "DOMESTIC" | "INTERNATIONAL";
  serviceName: string;
  originCity: string;
  originCountry: string;
  destinationCity: string;
  destinationCountry: string;
  bookingDate: string;
  estimatedDeliveryDate: string | null;
  deliveredAt: string | null;
  pieces: number;
  latestLocation: string | null;
  timezone: string;
  dateFormat: string;
  workflowLabels: Record<string, string>;
  events: Array<{
    id: string;
    status: ShipmentStatus;
    statusLabel: string;
    location: string;
    createdAt: string;
  }>;
  internationalPartner: {
    partnerName: string;
    awbNumber: string | null;
    externalTrackingUrl: string | null;
    manualModeNote: string;
  } | null;
}

export async function lookupPublicTracking(
  companySlug: string,
  trackingNumber: string
): Promise<PublicTrackingDTO | null> {
  const cleanTracking = trackingNumber.trim();
  if (!cleanTracking) return null;

  const company = await prisma.company.findUnique({
    where: { slug: companySlug },
    include: { settings: true },
  });
  if (!company || company.status === "SUSPENDED" || !company.settings) {
    return null;
  }

  const shipment = await prisma.shipment.findUnique({
    where: {
      companyId_trackingNumber: {
        companyId: company.id,
        trackingNumber: cleanTracking,
      },
    },
    include: {
      serviceType: { select: { name: true } },
      events: {
        where: { isPublic: true },
        orderBy: { createdAt: "desc" },
      },
      partnerReferences: {
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          partner: {
            select: {
              name: true,
              trackingUrlTemplate: true,
            },
          },
        },
      },
    },
  });

  if (!shipment || shipment.bookingConfirmation !== "CONFIRMED") return null;

  const workflow = parseStatusWorkflow(company.settings.statusWorkflow);
  const visibleEvents = shipment.events.filter(
    (e) => workflow[e.status]?.publicVisible !== false
  );

  const workflowLabels: Record<string, string> = {};
  for (const [k, v] of Object.entries(workflow)) {
    workflowLabels[k] = v.label;
  }

  const latestPartnerRef = shipment.partnerReferences[0];

  return {
    trackingNumber: shipment.trackingNumber,
    currentStatus: shipment.currentStatus,
    statusLabel: getStatusLabel(workflow, shipment.currentStatus),
    scope: shipment.scope,
    serviceName: shipment.serviceType.name,
    originCity: shipment.originCity,
    originCountry: shipment.originCountry,
    destinationCity: shipment.destinationCity,
    destinationCountry: shipment.destinationCountry,
    bookingDate: shipment.createdAt.toISOString(),
    estimatedDeliveryDate:
      shipment.estimatedDeliveryDate?.toISOString() ?? null,
    deliveredAt: shipment.deliveredAt?.toISOString() ?? null,
    pieces: shipment.pieces,
    latestLocation: visibleEvents[0]?.location ?? null,
    timezone: company.settings.timezone,
    dateFormat: company.settings.dateFormat,
    workflowLabels,
    events: visibleEvents.map((e) => ({
      id: e.id,
      status: e.status,
      statusLabel: getStatusLabel(workflow, e.status),
      location: e.location,
      createdAt: e.createdAt.toISOString(),
    })),
    internationalPartner:
      shipment.scope === "INTERNATIONAL" && latestPartnerRef
        ? {
            partnerName: latestPartnerRef.partner.name,
            awbNumber: latestPartnerRef.awbNumber,
            externalTrackingUrl: buildExternalTrackingUrl(
              latestPartnerRef.partner.trackingUrlTemplate,
              latestPartnerRef.awbNumber
            ),
            manualModeNote: "Manual tracking — no API integration configured",
          }
        : null,
  };
}

export async function lookupInternalTracking(
  ctx: TenantAuthContext,
  trackingNumber: string
) {
  assertPermission(ctx, "shipment.view");

  const shipment = await ctx.db.shipment.findFirst({
    where: {
      trackingNumber: { equals: trackingNumber.trim(), mode: "insensitive" },
    },
    include: {
      serviceType: { select: { name: true } },
      originBranch: { select: { id: true, name: true, city: true } },
      destinationBranch: { select: { id: true, name: true, city: true } },
      currentBranch: { select: { id: true, name: true, city: true } },
      events: {
        orderBy: { createdAt: "desc" },
        include: {
          createdBy: { select: { name: true } },
          branch: { select: { name: true } },
        },
      },
    },
  });

  if (!shipment) {
    throw new NotFoundError(`No shipment found for tracking number "${trackingNumber}"`);
  }

  const workflow = ctx.settings.statusWorkflow;
  const currentNode = workflow[shipment.currentStatus];
  const roleAllowed = getAllowedTargetStatusesForRole(ctx.role);
  const availableNextStatuses = (currentNode?.transitions ?? []).filter(
    (target) => workflow[target]?.enabled && roleAllowed.includes(target)
  );

  return {
    id: shipment.id,
    trackingNumber: shipment.trackingNumber,
    scope: shipment.scope,
    serviceTypeName: shipment.serviceType.name,
    senderName: shipment.senderName,
    receiverName: shipment.receiverName,
    originCity: shipment.originCity,
    originCountry: shipment.originCountry,
    destinationCity: shipment.destinationCity,
    destinationCountry: shipment.destinationCountry,
    currentStatus: shipment.currentStatus,
    statusLabel: getStatusLabel(workflow, shipment.currentStatus),
    currentBranchName: shipment.currentBranch?.name ?? null,
    createdAt: shipment.createdAt.toISOString(),
    estimatedDeliveryDate:
      shipment.estimatedDeliveryDate?.toISOString() ?? null,
    availableNextStatuses: availableNextStatuses.map((s) => ({
      status: s,
      label: getStatusLabel(workflow, s),
    })),
    events: shipment.events.map((e) => ({
      id: e.id,
      status: e.status,
      statusLabel: getStatusLabel(workflow, e.status),
      location: e.location,
      remarks: e.remarks,
      isPublic: e.isPublic,
      createdByName: e.createdBy?.name ?? "System",
      createdAt: e.createdAt.toISOString(),
    })),
  };
}

export async function bulkUpdateShipmentStatus(
  ctx: TenantAuthContext,
  input: {
    trackingNumbers: string[];
    toStatus: ShipmentStatus;
    location?: string;
    remarks?: string;
    isPublic?: boolean;
  }
) {
  assertPermission(ctx, "shipment.status.update");

  const results: Array<{
    trackingNumber: string;
    ok: boolean;
    error?: string;
  }> = [];

  for (const raw of input.trackingNumbers) {
    const trackingNumber = raw.trim();
    if (!trackingNumber) continue;
    try {
      const shipment = await ctx.db.shipment.findFirst({
        where: {
          trackingNumber: { equals: trackingNumber, mode: "insensitive" },
        },
        select: { id: true, trackingNumber: true },
      });
      if (!shipment) {
        results.push({
          trackingNumber,
          ok: false,
          error: "Tracking number not found",
        });
        continue;
      }
      await updateShipmentStatus(ctx, shipment.id, input.toStatus, {
        location: input.location,
        remarks: input.remarks,
        isPublic: input.isPublic,
      });
      results.push({ trackingNumber: shipment.trackingNumber, ok: true });
    } catch (err) {
      results.push({
        trackingNumber,
        ok: false,
        error: err instanceof Error ? err.message : "Update failed",
      });
    }
  }

  return results;
}
