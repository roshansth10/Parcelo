import { requirePermission } from "@/server/auth/context";
import { listAgentAssignments } from "@/server/services/delivery";
import { AgentListClient } from "./agent-list-client";

export const metadata = {
  title: "My Deliveries",
};

export default async function AgentHomePage() {
  const ctx = await requirePermission("delivery.perform");
  const assignments = await listAgentAssignments(ctx);

  return (
    <AgentListClient
      assignments={assignments}
      weightUnit={ctx.settings.weightUnit}
    />
  );
}
