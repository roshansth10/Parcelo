import { requirePermission } from "@/server/auth/context";
import { listBranches } from "@/server/services/branches";
import { BranchesClient } from "./branches-client";

export const metadata = {
  title: "Branches",
};

export default async function BranchesPage() {
  const ctx = await requirePermission("branch.view");
  const [branches, managers] = await Promise.all([
    listBranches(ctx),
    ctx.db.user.findMany({
      where: {
        status: "ACTIVE",
        role: { in: ["COMPANY_ADMIN", "BRANCH_MANAGER"] },
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, role: true },
    }),
  ]);

  return (
    <BranchesClient
      branches={branches}
      managers={managers}
      canManage={ctx.permissions.has("branch.manage")}
      defaultCountry={ctx.company.country}
    />
  );
}
