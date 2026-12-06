import type { PickupStatus } from "@prisma/client";
import { requirePermission } from "@/server/auth/context";
import { listPickupRequests } from "@/server/services/pickups";
import { PageHeader } from "@/components/app/page-header";
import { BookingsClient } from "./bookings-client";

export const metadata = {
  title: "Pickup Bookings",
};

export default async function BookingsPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requirePermission("pickup.view");
  const sp = await props.searchParams;

  const q = typeof sp.q === "string" ? sp.q : undefined;
  const status =
    sp.status === "NEW" ||
    sp.status === "CONFIRMED" ||
    sp.status === "COMPLETED" ||
    sp.status === "CANCELLED"
      ? (sp.status as PickupStatus)
      : undefined;

  const [requests, staff] = await Promise.all([
    listPickupRequests(ctx, { q, status }),
    ctx.db.user.findMany({
      where: {
        status: "ACTIVE",
        role: { notIn: ["SUPER_ADMIN", "CUSTOMER"] },
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, role: true },
    }),
  ]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pickup Bookings"
        description="Manage customer pickup requests submitted via your public portal and convert them into shipments."
      />

      <BookingsClient
        requests={requests}
        staff={staff}
        canManage={ctx.permissions.has("pickup.manage")}
        canCreateShipment={ctx.permissions.has("shipment.create")}
        weightUnit={ctx.settings.weightUnit}
        timezone={ctx.settings.timezone}
        dateFormat={ctx.settings.dateFormat}
      />
    </div>
  );
}
