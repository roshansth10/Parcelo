"use server";

import { revalidatePath } from "next/cache";
import { requireTenantAuth } from "@/server/auth/context";
import {
  assignDeliveries,
  cancelDeliveryAssignment,
  completeDelivery,
  failDelivery,
  reassignDelivery,
  startDelivery,
} from "@/server/services/delivery";
import {
  assignDeliverySchema,
  completeDeliverySchema,
  failDeliverySchema,
  reassignDeliverySchema,
} from "@/lib/validators/delivery";
import { runAction } from "./_wrap";
import type { z } from "zod";

export async function assignDeliveriesAction(
  rawInput: z.infer<typeof assignDeliverySchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await assignDeliveries(ctx, rawInput);
    revalidatePath("/delivery");
    revalidatePath("/agent");
    return { ok: true };
  });
}

export async function reassignDeliveryAction(
  rawInput: z.infer<typeof reassignDeliverySchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await reassignDelivery(ctx, rawInput);
    revalidatePath("/delivery");
    revalidatePath("/agent");
    return { ok: true };
  });
}

export async function cancelDeliveryAssignmentAction(assignmentId: string) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await cancelDeliveryAssignment(ctx, assignmentId);
    revalidatePath("/delivery");
    revalidatePath("/agent");
    return { ok: true };
  });
}

export async function startDeliveryAction(assignmentId: string) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await startDelivery(ctx, assignmentId);
    revalidatePath("/agent");
    revalidatePath(`/agent/${assignmentId}`);
    revalidatePath("/delivery");
    revalidatePath("/shipments");
    return { ok: true };
  });
}

export async function completeDeliveryAction(
  rawInput: z.infer<typeof completeDeliverySchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await completeDelivery(ctx, rawInput);
    revalidatePath("/agent");
    revalidatePath(`/agent/${rawInput.assignmentId}`);
    revalidatePath("/delivery");
    revalidatePath("/shipments");
    revalidatePath("/dashboard");
    return { ok: true };
  });
}

export async function failDeliveryAction(
  rawInput: z.infer<typeof failDeliverySchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await failDelivery(ctx, rawInput);
    revalidatePath("/agent");
    revalidatePath(`/agent/${rawInput.assignmentId}`);
    revalidatePath("/delivery");
    revalidatePath("/shipments");
    revalidatePath("/dashboard");
    return { ok: true };
  });
}
