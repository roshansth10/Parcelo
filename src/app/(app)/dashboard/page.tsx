import { requirePermission } from "@/server/auth/context";
import { isBranchScopedRole } from "@/server/rbac/permissions";
import { getDashboardData } from "@/server/queries/analytics";
import { DashboardClient } from "./dashboard-client";

export const metadata = {
  title: "Dashboard",
};

function resolveDateRange(
  range?: string,
  fromParam?: string,
  toParam?: string
): { dateFrom: Date; dateTo: Date; rangeKey: string } {
  const now = new Date();
  const dateTo = new Date(now);
  dateTo.setUTCHours(23, 59, 59, 999);

  if (range === "today") {
    const dateFrom = new Date(now);
    dateFrom.setUTCHours(0, 0, 0, 0);
    return { dateFrom, dateTo, rangeKey: "today" };
  }

  if (range === "7d") {
    const dateFrom = new Date(now.getTime() - 6 * 24 * 3600 * 1000);
    dateFrom.setUTCHours(0, 0, 0, 0);
    return { dateFrom, dateTo, rangeKey: "7d" };
  }

  if (range === "month") {
    const dateFrom = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0)
    );
    return { dateFrom, dateTo, rangeKey: "month" };
  }

  if (range === "custom" && fromParam && toParam) {
    const f = new Date(fromParam);
    const t = new Date(toParam);
    if (!Number.isNaN(f.getTime()) && !Number.isNaN(t.getTime())) {
      t.setUTCHours(23, 59, 59, 999);
      return { dateFrom: f, dateTo: t, rangeKey: "custom" };
    }
  }

  // Default 30d
  const dateFrom = new Date(now.getTime() - 29 * 24 * 3600 * 1000);
  dateFrom.setUTCHours(0, 0, 0, 0);
  return { dateFrom, dateTo, rangeKey: "30d" };
}

export default async function DashboardPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requirePermission("dashboard.view");
  const sp = await props.searchParams;

  const rangeParam = typeof sp.range === "string" ? sp.range : undefined;
  const fromParam = typeof sp.from === "string" ? sp.from : undefined;
  const toParam = typeof sp.to === "string" ? sp.to : undefined;
  const branchParam = typeof sp.branchId === "string" ? sp.branchId : undefined;
  const granParam =
    sp.granularity === "week" || sp.granularity === "month"
      ? sp.granularity
      : "day";

  const { dateFrom, dateTo, rangeKey } = resolveDateRange(
    rangeParam,
    fromParam,
    toParam
  );

  const data = await getDashboardData(ctx, {
    dateFrom,
    dateTo,
    branchId: branchParam ?? null,
    granularity: granParam,
  });

  return (
    <DashboardClient
      data={data}
      rangeKey={rangeKey}
      fromStr={fromParam ?? dateFrom.toISOString().slice(0, 10)}
      toStr={toParam ?? dateTo.toISOString().slice(0, 10)}
      granularity={granParam}
      selectedBranchId={data.effectiveBranchId ?? "ALL"}
      branchLocked={isBranchScopedRole(ctx.role)}
      timezone={ctx.settings.timezone}
      dateFormat={ctx.settings.dateFormat}
      permissions={{
        canCreateShipment: ctx.permissions.has("shipment.create"),
        canManageCustomer: ctx.permissions.has("customer.manage"),
        canAssignDelivery: ctx.permissions.has("delivery.assign"),
        canViewShipment: ctx.permissions.has("shipment.view"),
      }}
    />
  );
}
