"use server";

import { revalidatePath } from "next/cache";
import { requireTenantAuth } from "@/server/auth/context";
import {
  addManifestItems,
  createManifest,
  dispatchManifest,
  markManifestInTransit,
  receiveManifest,
  removeManifestItem,
} from "@/server/services/dispatch";
import {
  addManifestItemsSchema,
  createManifestSchema,
  dispatchManifestSchema,
  receiveManifestSchema,
} from "@/lib/validators/dispatch";
import { runAction } from "./_wrap";
import type { z } from "zod";

export async function createManifestAction(
  rawInput: z.infer<typeof createManifestSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const res = await createManifest(ctx, rawInput);
    revalidatePath("/dispatch");
    return res;
  });
}

export async function addManifestItemsAction(
  rawInput: z.infer<typeof addManifestItemsSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await addManifestItems(ctx, rawInput);
    revalidatePath("/dispatch");
    revalidatePath(`/dispatch/manifests/${rawInput.manifestId}`);
    return { ok: true };
  });
}

export async function removeManifestItemAction(
  manifestId: string,
  shipmentId: string
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await removeManifestItem(ctx, manifestId, shipmentId);
    revalidatePath("/dispatch");
    revalidatePath(`/dispatch/manifests/${manifestId}`);
    return { ok: true };
  });
}

export async function dispatchManifestAction(
  rawInput: z.infer<typeof dispatchManifestSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await dispatchManifest(ctx, rawInput);
    revalidatePath("/dispatch");
    revalidatePath(`/dispatch/manifests/${rawInput.manifestId}`);
    revalidatePath("/shipments");
    revalidatePath("/dashboard");
    return { ok: true };
  });
}

export async function markManifestInTransitAction(manifestId: string) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await markManifestInTransit(ctx, manifestId);
    revalidatePath("/dispatch");
    revalidatePath(`/dispatch/manifests/${manifestId}`);
    revalidatePath("/shipments");
    return { ok: true };
  });
}

export async function receiveManifestAction(
  rawInput: z.infer<typeof receiveManifestSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await receiveManifest(ctx, rawInput);
    revalidatePath("/dispatch");
    revalidatePath(`/dispatch/manifests/${rawInput.manifestId}`);
    revalidatePath("/delivery");
    revalidatePath("/shipments");
    revalidatePath("/dashboard");
    return { ok: true };
  });
}
