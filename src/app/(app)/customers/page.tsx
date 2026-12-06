import type { CustomerType } from "@prisma/client";
import { requirePermission } from "@/server/auth/context";
import { listCustomers } from "@/server/services/customers";
import { CustomersClient } from "./customers-client";

export const metadata = {
  title: "Customers",
};

export default async function CustomersPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requirePermission("customer.view");
  const sp = await props.searchParams;

  const q = typeof sp.q === "string" ? sp.q : undefined;
  const type =
    sp.type === "INDIVIDUAL" || sp.type === "BUSINESS"
      ? (sp.type as CustomerType)
      : undefined;
  const sort = typeof sp.sort === "string" ? sp.sort : undefined;
  const dir = sp.dir === "asc" ? "asc" : "desc";
  const page = typeof sp.page === "string" ? Number(sp.page) || 1 : 1;

  const result = await listCustomers(ctx, {
    q,
    type,
    sort,
    dir,
    page,
    pageSize: 20,
  });

  return (
    <CustomersClient
      result={result}
      canManage={ctx.permissions.has("customer.manage")}
      canViewFinance={ctx.permissions.has("finance.view")}
      currency={ctx.settings.currency}
      defaultCountry={ctx.company.country}
      blockDuplicates={ctx.settings.blockDuplicateCustomers}
      openNewInitially={sp.new === "1"}
      timezone={ctx.settings.timezone}
      dateFormat={ctx.settings.dateFormat}
    />
  );
}
