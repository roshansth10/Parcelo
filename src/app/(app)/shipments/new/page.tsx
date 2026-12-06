import { requirePermission } from "@/server/auth/context";
import { isBranchScopedRole } from "@/server/rbac/permissions";
import { getPickupRequestById } from "@/server/services/pickups";
import { PageHeader } from "@/components/app/page-header";
import { ShipmentForm } from "@/components/shipments/shipment-form";

export const metadata = {
  title: "Book New Shipment",
};

export default async function NewShipmentPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requirePermission("shipment.create");
  const sp = await props.searchParams;
  const pickupId = typeof sp.pickupId === "string" ? sp.pickupId : undefined;

  const [branches, services, partners, pickup] = await Promise.all([
    ctx.db.branch.findMany({
      where: { isActive: true },
      orderBy: [{ isHub: "desc" }, { name: "asc" }],
      select: { id: true, name: true, code: true, city: true, country: true },
    }),
    ctx.db.serviceType.findMany({
      where: { isActive: true },
      orderBy: [{ scope: "asc" }, { name: "asc" }],
      select: { id: true, name: true, code: true, scope: true },
    }),
    ctx.db.courierPartner.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
    pickupId && ctx.permissions.has("pickup.view")
      ? getPickupRequestById(ctx, pickupId).catch(() => null)
      : Promise.resolve(null),
  ]);

  const isIntlPickup =
    pickup && pickup.destinationCountry !== ctx.company.country;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Book New Shipment"
        description={
          pickup
            ? `Prefilled from Pickup Request ${pickup.requestNumber}`
            : "Create a domestic or international shipment with automatic tracking number and receipt generation."
        }
        backHref="/shipments"
        backLabel="Shipments"
      />

      <ShipmentForm
        mode="create"
        defaultCountry={ctx.company.country}
        currency={ctx.settings.currency}
        weightUnit={ctx.settings.weightUnit}
        dimensionUnit={ctx.settings.dimensionUnit}
        branchLocked={isBranchScopedRole(ctx.role)}
        userBranchId={ctx.branchId}
        canOverridePrice={ctx.permissions.has("shipment.price.override")}
        branches={branches}
        services={services}
        partners={partners}
        initialValues={
          pickup
            ? {
                scope: isIntlPickup ? "INTERNATIONAL" : "DOMESTIC",
                senderName: pickup.name,
                senderPhone: pickup.phone,
                senderEmail: pickup.email ?? "",
                senderAddress: pickup.pickupAddress,
                senderCity: pickup.city,
                destinationCity: pickup.destinationCity,
                destinationCountry: pickup.destinationCountry,
                receiverCity: pickup.destinationCity,
                receiverCountry: pickup.destinationCountry,
                weight: pickup.approxWeight ?? 1,
                specialInstructions: pickup.parcelDescription,
                pickupRequestId: pickup.id,
              }
            : undefined
        }
      />
    </div>
  );
}
