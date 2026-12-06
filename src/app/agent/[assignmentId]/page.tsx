import { requirePermission } from "@/server/auth/context";
import { getAgentAssignmentById } from "@/server/services/delivery";
import { AgentDetailClient } from "./agent-detail-client";

export const metadata = {
  title: "Delivery Action",
};

export default async function AgentAssignmentDetailPage(props: {
  params: Promise<{ assignmentId: string }>;
}) {
  const ctx = await requirePermission("delivery.perform");
  const { assignmentId } = await props.params;
  const assignment = await getAgentAssignmentById(ctx, assignmentId);

  return (
    <AgentDetailClient
      assignment={assignment}
      weightUnit={ctx.settings.weightUnit}
    />
  );
}
