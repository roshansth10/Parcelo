import Link from "next/link";
import type {
  PaymentStatus,
  ShipmentScope,
  ShipmentStatus,
} from "@prisma/client";
import { Plus } from "lucide-react";
import { requirePermission } from "@/server/auth/context";
import { listShipments } from "@/server/services/shipments";
import { SHIPMENT_STATUS_ORDER } from "@/lib/constants";
import { getStatusLabel } from "@/server/rbac/workflow";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { ShipmentsTable } from "./shipments-table";

export const metadata = {
  title: "Shipments",
};

export default async function ShipmentsPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requirePermission("shipment.view");
  const sp = await props.searchParams;

  const q = typeof sp.q === "string" ? sp.q : undefined;
  const statusStr = typeof sp.status === "string" ? sp.status : undefined;
  const statuses = statusStr
    ? (statusStr.split(",").filter(Boolean) as ShipmentStatus[])
    : undefined;
  const scope =
    sp.scope === "DOMESTIC" || sp.scope === "INTERNATIONAL"
      ? (sp.scope as ShipmentScope)
      : undefined;
  const paymentStatus =
    sp.paymentStatus === "PAID" ||
    sp.paymentStatus === "PARTIAL" ||
    sp.paymentStatus === "UNPAID" ||
    sp.paymentStatus === "REFUNDED"
      ? (sp.paymentStatus as PaymentStatus)
      : undefined;
  const branchId = typeof sp.branchId === "string" ? sp.branchId : undefined;
  const destination =
    typeof sp.destination === "string" ? sp.destination : undefined;
  const dateFrom = typeof sp.dateFrom === "string" ? sp.dateFrom : undefined;
  const dateTo = typeof sp.dateTo === "string" ? sp.dateTo : undefined;
  const sort = typeof sp.sort === "string" ? sp.sort : undefined;
  const dir = sp.dir === "asc" ? "asc" : "desc";
  const page = typeof sp.page === "string" ? Number(sp.page) || 1 : 1;

  const [result, branches] = await Promise.all([
    listShipments(ctx, {
      q,
      statuses,
      scope,
      paymentStatus,
      branchId,
      destination,
      dateFrom,
      dateTo,
      sort,
      dir,
      page,
      pageSize: 20,
    }),
    ctx.db.branch.findMany({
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
        title="Shipments"
        description="Search, filter, manage, and export domestic and international shipments."
        actions={
          ctx.permissions.has("shipment.create") ? (
            <Button asChild size="sm">
              <Link href="/shipments/new">
                <Plus className="mr-1.5 size-4" />
                New Shipment
              </Link>
            </Button>
          ) : null
        }
      />

      <ShipmentsTable
        result={result}
        branches={branches}
        statusOptions={statusOptions}
        weightUnit={ctx.settings.weightUnit}
        timezone={ctx.settings.timezone}
        dateFormat={ctx.settings.dateFormat}
        canExport={ctx.permissions.has("shipment.export")}
      />
    </div>
  );
}
