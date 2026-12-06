import { requirePermission } from "@/server/auth/context";
import { isBranchScopedRole } from "@/server/rbac/permissions";
import { getShipmentById } from "@/server/services/shipments";
import { PageHeader } from "@/components/app/page-header";
import { ShipmentForm } from "@/components/shipments/shipment-form";

export const metadata = {
  title: "Edit Shipment",
};

export default async function EditShipmentPage(props: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requirePermission("shipment.update");
  const { id } = await props.params;

  const [shipment, branches, services, partners] = await Promise.all([
    getShipmentById(ctx, id),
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
  ]);

  const extraCharges = shipment.charges
    .filter((c) => c.type !== "BASE" && !c.label.endsWith("Handling Fee"))
    .map((c) => ({
      type: c.type as
        | "HANDLING"
        | "FUEL"
        | "INSURANCE"
        | "PACKAGING"
        | "REMOTE_AREA"
        | "OTHER",
      label: c.label,
      amount: c.amount,
    }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Edit ${shipment.trackingNumber}`}
        description="Update shipment details and recalculate freight charges."
        backHref={`/shipments/${shipment.id}`}
        backLabel="Back to Shipment"
      />

      <ShipmentForm
        mode="edit"
        shipmentId={shipment.id}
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
        initialValues={{
          scope: shipment.scope,
          contentType: shipment.contentType,
          serviceTypeId: shipment.serviceTypeId,
          originBranchId: shipment.originBranchId,
          destinationBranchId: shipment.destinationBranchId ?? "",
          destinationCountry: shipment.destinationCountry,
          destinationCity: shipment.destinationCity,
          weight: shipment.weight,
          length: shipment.length,
          width: shipment.width,
          height: shipment.height,
          pieces: shipment.pieces,
          declaredValue: shipment.declaredValue,
          specialInstructions: shipment.specialInstructions ?? "",
          senderCustomerId: shipment.senderCustomerId ?? "",
          senderName: shipment.senderName,
          senderPhone: shipment.senderPhone,
          senderEmail: shipment.senderEmail ?? "",
          senderAddress: shipment.senderAddress,
          senderCity: shipment.senderCity,
          senderCountry: shipment.senderCountry,
          receiverCustomerId: shipment.receiverCustomerId ?? "",
          receiverName: shipment.receiverName,
          receiverPhone: shipment.receiverPhone,
          receiverEmail: shipment.receiverEmail ?? "",
          receiverAddress: shipment.receiverAddress,
          receiverCity: shipment.receiverCity,
          receiverCountry: shipment.receiverCountry,
          receiverPostalCode: shipment.receiverPostalCode ?? "",
          additionalCharges: extraCharges,
          discount: shipment.discount,
          courierPartnerId: shipment.courierPartnerId ?? "",
          customsPurpose: shipment.customsDeclaration?.purpose ?? "COMMERCIAL",
          customsContentsDescription:
            shipment.customsDeclaration?.contentsDescription ?? "",
          customsIncoterm: shipment.customsDeclaration?.incoterm ?? "",
          items: shipment.items.map((it) => ({
            description: it.description,
            quantity: it.quantity,
            unitValue: it.unitValue,
            hsCode: it.hsCode ?? "",
            originCountry: it.originCountry ?? "",
            weight: it.weight ?? undefined,
          })),
        }}
      />
    </div>
  );
}
