"use server";

import { revalidatePath } from "next/cache";
import { requireTenantAuth } from "@/server/auth/context";
import { bulkStatusUpdateSchema } from "@/lib/validators/shipment";
import {
  bulkUpdateShipmentStatus,
  lookupInternalTracking,
} from "@/server/services/tracking";
import { runAction } from "./_wrap";
import type { z } from "zod";

export async function lookupTrackingAction(trackingNumber: string) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    return lookupInternalTracking(ctx, trackingNumber);
  });
}

export async function bulkUpdateStatusAction(
  rawInput: z.infer<typeof bulkStatusUpdateSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const input = bulkStatusUpdateSchema.parse(rawInput);
    const results = await bulkUpdateShipmentStatus(ctx, input);
    revalidatePath("/shipments");
    revalidatePath("/tracking");
    revalidatePath("/dashboard");
    return results;
  });
}
