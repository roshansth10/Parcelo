"use server";

import { revalidatePath } from "next/cache";
import { requireSuperAdmin } from "@/server/auth/context";
import { createTenant, updateTenant } from "@/server/services/companies";
import {
  createTenantSchema,
  updateTenantSchema,
} from "@/lib/validators/platform";
import { runAction } from "./_wrap";
import type { z } from "zod";

export async function createTenantAction(
  rawInput: z.infer<typeof createTenantSchema>
) {
  return runAction(async () => {
    const ctx = await requireSuperAdmin({ redirectOnFail: false });
    const res = await createTenant(ctx, rawInput);
    revalidatePath("/platform");
    return res;
  });
}

export async function updateTenantAction(
  rawInput: z.infer<typeof updateTenantSchema>
) {
  return runAction(async () => {
    const ctx = await requireSuperAdmin({ redirectOnFail: false });
    await updateTenant(ctx, rawInput);
    revalidatePath("/platform");
    return { ok: true };
  });
}
