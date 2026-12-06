import { requirePermission } from "@/server/auth/context";
import { getCustomerById } from "@/server/services/customers";
import { CustomerDetailClient } from "./customer-detail-client";

export const metadata = {
  title: "Customer Profile",
};

export default async function CustomerDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requirePermission("customer.view");
  const { id } = await props.params;
  const customer = await getCustomerById(ctx, id);

  return (
    <CustomerDetailClient
      customer={customer}
      canManage={ctx.permissions.has("customer.manage")}
      canViewFinance={ctx.permissions.has("finance.view")}
      currency={ctx.settings.currency}
      defaultCountry={ctx.company.country}
      timezone={ctx.settings.timezone}
      dateFormat={ctx.settings.dateFormat}
    />
  );
}
