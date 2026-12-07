import { requirePermission } from "@/server/auth/context";
import { getAllowedTargetStatusesForRole } from "@/server/rbac/status-rules";
import { getStatusLabel } from "@/server/rbac/workflow";
import { getShipmentById } from "@/server/services/shipments";
import { getStaffShipmentPaymentContext } from "@/server/services/payments";
import { ShipmentDetailClient } from "./shipment-detail-client";

export const metadata = {
  title: "Shipment Details",
};

export default async function ShipmentDetailPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requirePermission("shipment.view");
  const { id } = await props.params;
  const sp = await props.searchParams;

  const [shipment, partners, branches, paymentOptions] = await Promise.all([
    getShipmentById(ctx, id),
    ctx.db.courierPartner.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
    ctx.db.branch.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, city: true },
    }),
    getStaffShipmentPaymentContext(ctx, id).catch(() => null),
  ]);

  const currentNode = ctx.settings.statusWorkflow[shipment.currentStatus];
  const roleAllowed = getAllowedTargetStatusesForRole(ctx.role);
  const nextStatuses = (currentNode?.transitions ?? [])
    .filter((t) => ctx.settings.statusWorkflow[t]?.enabled && roleAllowed.includes(t) && t !== "CANCELLED")
    .map((t) => ({
      value: t,
      label: getStatusLabel(ctx.settings.statusWorkflow, t),
    }));

  const canCancel =
    ctx.permissions.has("shipment.cancel") &&
    (currentNode?.transitions ?? []).includes("CANCELLED");

  const canEdit =
    ctx.permissions.has("shipment.update") &&
    ["BOOKED", "RECEIVED", "PROCESSING"].includes(shipment.currentStatus);

  return (
    <ShipmentDetailClient
      shipment={shipment}
      paymentOptions={paymentOptions}
      justCreated={sp.created === "1"}
      nextStatuses={nextStatuses}
      canUpdateStatus={ctx.permissions.has("shipment.status.update")}
      canEdit={canEdit}
      canCancel={canCancel}
      partners={partners}
      branches={branches}
      defaultBranchId={ctx.branchId}
      weightUnit={ctx.settings.weightUnit}
      dimensionUnit={ctx.settings.dimensionUnit}
      timezone={ctx.settings.timezone}
      dateFormat={ctx.settings.dateFormat}
    />
  );
}
