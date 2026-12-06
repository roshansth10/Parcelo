import { requirePermission } from "@/server/auth/context";
import { getAllowedTargetStatusesForRole } from "@/server/rbac/status-rules";
import { getStatusLabel } from "@/server/rbac/workflow";
import { lookupInternalTracking } from "@/server/services/tracking";
import { PageHeader } from "@/components/app/page-header";
import { TrackingClient } from "./tracking-client";

export const metadata = {
  title: "Shipment Tracking",
};

export default async function InternalTrackingPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requirePermission("shipment.view");
  const sp = await props.searchParams;
  const n = typeof sp.n === "string" ? sp.n.trim() : "";

  const initialResult = n
    ? await lookupInternalTracking(ctx, n).catch(() => null)
    : null;

  const roleTargets = getAllowedTargetStatusesForRole(ctx.role)
    .filter((s) => s !== "CANCELLED" && ctx.settings.statusWorkflow[s]?.enabled)
    .map((s) => ({
      value: s,
      label: getStatusLabel(ctx.settings.statusWorkflow, s),
    }));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tracking & Status Operations"
        description="Look up shipment timelines or batch-update status milestones."
      />

      <TrackingClient
        initialQuery={n}
        initialResult={initialResult}
        canUpdateStatus={ctx.permissions.has("shipment.status.update")}
        bulkStatuses={roleTargets}
        timezone={ctx.settings.timezone}
        dateFormat={ctx.settings.dateFormat}
      />
    </div>
  );
}
