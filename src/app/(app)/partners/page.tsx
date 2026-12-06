import { requirePermission } from "@/server/auth/context";
import { listPartners } from "@/server/services/partners";
import { PartnersClient } from "./partners-client";

export const metadata = {
  title: "Courier Partners",
};

export default async function PartnersPage() {
  const ctx = await requirePermission("partner.view");
  const partners = await listPartners(ctx);

  return (
    <PartnersClient
      partners={partners}
      canManage={ctx.permissions.has("partner.manage")}
    />
  );
}
