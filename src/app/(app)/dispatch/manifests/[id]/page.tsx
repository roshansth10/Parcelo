import { requirePermission } from "@/server/auth/context";
import { getManifestById, listDispatchBoard } from "@/server/services/dispatch";
import { ManifestDetailClient } from "./manifest-detail-client";

export const metadata = {
  title: "Manifest Details",
};

export default async function ManifestDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requirePermission("dispatch.view");
  const { id } = await props.params;

  const [manifest, board] = await Promise.all([
    getManifestById(ctx, id),
    listDispatchBoard(ctx),
  ]);

  return (
    <ManifestDetailClient
      manifest={manifest}
      readyShipments={board.readyShipments}
      canManage={ctx.permissions.has("dispatch.manage")}
      currentUserName={ctx.userName}
      weightUnit={ctx.settings.weightUnit}
      timezone={ctx.settings.timezone}
      dateFormat={ctx.settings.dateFormat}
    />
  );
}
