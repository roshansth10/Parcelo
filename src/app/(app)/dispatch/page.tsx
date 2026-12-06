import { requirePermission } from "@/server/auth/context";
import { isBranchScopedRole } from "@/server/rbac/permissions";
import { listDispatchBoard } from "@/server/services/dispatch";
import { DispatchClient } from "./dispatch-client";

export const metadata = {
  title: "Dispatch & Linehaul",
};

export default async function DispatchPage() {
  const ctx = await requirePermission("dispatch.view");

  const [board, branches, partners] = await Promise.all([
    listDispatchBoard(ctx),
    ctx.db.branch.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
    ctx.db.courierPartner.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
  ]);

  return (
    <DispatchClient
      board={board}
      branches={branches}
      partners={partners}
      canManage={ctx.permissions.has("dispatch.manage")}
      branchLocked={isBranchScopedRole(ctx.role)}
      userBranchId={ctx.branchId}
      weightUnit={ctx.settings.weightUnit}
      timezone={ctx.settings.timezone}
      dateFormat={ctx.settings.dateFormat}
    />
  );
}
