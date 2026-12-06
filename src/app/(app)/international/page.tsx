import Link from "next/link";
import type { ShipmentStatus } from "@prisma/client";
import { Plus } from "lucide-react";
import { requirePermission } from "@/server/auth/context";
import { listShipments } from "@/server/services/shipments";
import { SHIPMENT_STATUS_ORDER } from "@/lib/constants";
import { getStatusLabel } from "@/server/rbac/workflow";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { InternationalClient } from "./international-client";

export const metadata = {
  title: "International Shipments",
};

export default async function InternationalPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requirePermission("shipment.view");
  const sp = await props.searchParams;

  const q = typeof sp.q === "string" ? sp.q : undefined;
  const status =
    typeof sp.status === "string" ? (sp.status as ShipmentStatus) : undefined;
  const partnerId =
    typeof sp.partnerId === "string" ? sp.partnerId : undefined;
  const destination =
    typeof sp.destination === "string" ? sp.destination : undefined;
  const missingAwb = sp.missingAwb === "1";
  const page = typeof sp.page === "string" ? Number(sp.page) || 1 : 1;

  const [result, partners] = await Promise.all([
    listShipments(ctx, {
      q,
      scope: "INTERNATIONAL",
      statuses: status ? [status] : undefined,
      partnerId,
      destination,
      missingAwb,
      page,
      pageSize: 20,
    }),
    ctx.db.courierPartner.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
  ]);

  const statusOptions = SHIPMENT_STATUS_ORDER.map((s) => ({
    value: s,
    label: getStatusLabel(ctx.settings.statusWorkflow, s),
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        title="International Courier Operations"
        description="Monitor cross-border shipments, customs declarations, partner handovers, and airway bills."
        actions={
          ctx.permissions.has("shipment.create") ? (
            <Button asChild size="sm">
              <Link href="/shipments/new">
                <Plus className="mr-1.5 size-4" />
                Book International
              </Link>
            </Button>
          ) : null
        }
      />

      <InternationalClient
        result={result}
        partners={partners}
        statusOptions={statusOptions}
        weightUnit={ctx.settings.weightUnit}
      />
    </div>
  );
}
