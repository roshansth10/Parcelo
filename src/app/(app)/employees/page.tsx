import type { Role, UserStatus } from "@prisma/client";
import { requirePermission } from "@/server/auth/context";
import { listEmployees } from "@/server/services/employees";
import { EmployeesClient } from "./employees-client";

export const metadata = {
  title: "Employees & Access",
};

export default async function EmployeesPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requirePermission("employee.view");
  const sp = await props.searchParams;

  const q = typeof sp.q === "string" ? sp.q : undefined;
  const role = typeof sp.role === "string" ? (sp.role as Role) : undefined;
  const branchId = typeof sp.branchId === "string" ? sp.branchId : undefined;
  const status =
    sp.status === "ACTIVE" || sp.status === "INACTIVE"
      ? (sp.status as UserStatus)
      : undefined;

  const [employees, branches] = await Promise.all([
    listEmployees(ctx, { q, role, branchId, status }),
    ctx.db.branch.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
  ]);

  return (
    <EmployeesClient
      employees={employees}
      branches={branches}
      currentUserId={ctx.userId}
      canManage={ctx.permissions.has("employee.manage")}
      timezone={ctx.settings.timezone}
      dateFormat={ctx.settings.dateFormat}
    />
  );
}
