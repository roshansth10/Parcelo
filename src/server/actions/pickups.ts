"use server";

import { revalidatePath } from "next/cache";
import { requireTenantAuth } from "@/server/auth/context";
import { getRequestMeta } from "@/server/auth/session";
import { checkRateLimit } from "@/server/security/rate-limit";
import {
  createPublicPickupRequest,
  updatePickupRequest,
} from "@/server/services/pickups";
import {
  publicPickupSchema,
  updatePickupSchema,
} from "@/lib/validators/pickup";
import { runAction } from "./_wrap";
import type { z } from "zod";

export async function submitPublicPickupAction(
  rawInput: z.infer<typeof publicPickupSchema>
) {
  return runAction(async () => {
    const meta = await getRequestMeta();
    checkRateLimit(`pickup:${meta.ip ?? "unknown"}`, 5, 10 * 60 * 1000);
    const res = await createPublicPickupRequest(rawInput);
    revalidatePath("/bookings");
    return res;
  });
}

export async function updatePickupRequestAction(
  rawInput: z.infer<typeof updatePickupSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await updatePickupRequest(ctx, rawInput);
    revalidatePath("/bookings");
    return { ok: true };
  });
}
