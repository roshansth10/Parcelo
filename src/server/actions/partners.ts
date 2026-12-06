"use server";

import { revalidatePath } from "next/cache";
import { requireTenantAuth } from "@/server/auth/context";
import {
  createPartner,
  recordPartnerReference,
  updatePartner,
  type PartnerInput,
} from "@/server/services/partners";
import { partnerReferenceSchema } from "@/lib/validators/partner";
import { runAction } from "./_wrap";
import type { z } from "zod";

export async function createPartnerAction(rawInput: PartnerInput) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const res = await createPartner(ctx, rawInput);
    revalidatePath("/partners");
    return res;
  });
}

export async function updatePartnerAction(
  partnerId: string,
  rawInput: PartnerInput
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const res = await updatePartner(ctx, partnerId, rawInput);
    revalidatePath("/partners");
    revalidatePath(`/partners/${partnerId}`);
    return res;
  });
}

export async function recordPartnerReferenceAction(
  rawInput: z.infer<typeof partnerReferenceSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const res = await recordPartnerReference(ctx, rawInput);
    revalidatePath(`/shipments/${rawInput.shipmentId}`);
    revalidatePath("/international");
    revalidatePath(`/partners/${rawInput.partnerId}`);
    return res;
  });
}
