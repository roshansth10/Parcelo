import { requirePermission } from "@/server/auth/context";
import { listDeliveryBoard } from "@/server/services/delivery";
import { DeliveryClient } from "./delivery-client";

export const metadata = {
  title: "Delivery Management",
};

export default async function DeliveryPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requirePermission("delivery.view");
  const sp = await props.searchParams;
  const completedDate =
    typeof sp.completedDate === "string" ? sp.completedDate : undefined;

  const board = await listDeliveryBoard(ctx, completedDate);

  return (
    <DeliveryClient
      board={board}
      completedDate={completedDate ?? ""}
      canAssign={ctx.permissions.has("delivery.assign")}
      timezone={ctx.settings.timezone}
      dateFormat={ctx.settings.dateFormat}
    />
  );
}
