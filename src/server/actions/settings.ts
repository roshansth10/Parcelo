"use server";

import { revalidatePath } from "next/cache";
import { requireAuth, requireTenantAuth } from "@/server/auth/context";
import {
  changeOwnPassword,
  resetWorkflowToDefault,
  revokeOwnSession,
  updateBranding,
  updateCompanyInfo,
  updateOperationsSettings,
  updateProfile,
  updateWorkflow,
  upsertServiceType,
} from "@/server/services/settings";
import { changePasswordSchema } from "@/lib/validators/auth";
import {
  brandingSettingsSchema,
  companySettingsSchema,
  operationsSettingsSchema,
  profileSettingsSchema,
  serviceTypeSchema,
} from "@/lib/validators/settings";
import type { StatusWorkflowMap } from "@/server/rbac/workflow";
import { runAction } from "./_wrap";
import type { z } from "zod";

export async function updateCompanyInfoAction(
  rawInput: z.infer<typeof companySettingsSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await updateCompanyInfo(ctx, rawInput);
    revalidatePath("/settings");
    revalidatePath("/", "layout");
    return { ok: true };
  });
}

export async function updateBrandingAction(
  rawInput: z.infer<typeof brandingSettingsSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await updateBranding(ctx, rawInput);
    revalidatePath("/settings");
    revalidatePath("/", "layout");
    revalidatePath(`/c/${ctx.company.slug}`, "layout");
    return { ok: true };
  });
}

export async function updateOperationsSettingsAction(
  rawInput: z.infer<typeof operationsSettingsSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await updateOperationsSettings(ctx, rawInput);
    revalidatePath("/settings");
    return { ok: true };
  });
}

export async function upsertServiceTypeAction(
  rawInput: z.infer<typeof serviceTypeSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await upsertServiceType(ctx, rawInput);
    revalidatePath("/settings");
    return { ok: true };
  });
}

export async function updateWorkflowAction(rawWorkflow: StatusWorkflowMap) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await updateWorkflow(ctx, rawWorkflow);
    revalidatePath("/settings");
    return { ok: true };
  });
}

export async function resetWorkflowAction() {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await resetWorkflowToDefault(ctx);
    revalidatePath("/settings");
    return { ok: true };
  });
}

export async function updateProfileAction(
  rawInput: z.infer<typeof profileSettingsSchema>
) {
  return runAction(async () => {
    const ctx = await requireAuth({ redirectOnFail: false });
    await updateProfile(ctx, rawInput);
    revalidatePath("/settings");
    revalidatePath("/", "layout");
    return { ok: true };
  });
}

export async function changeOwnPasswordAction(
  rawInput: z.infer<typeof changePasswordSchema>
) {
  return runAction(async () => {
    const ctx = await requireAuth({ redirectOnFail: false });
    await changeOwnPassword(ctx, rawInput);
    revalidatePath("/settings");
    return { ok: true };
  });
}

export async function revokeOwnSessionAction(sessionId: string) {
  return runAction(async () => {
    const ctx = await requireAuth({ redirectOnFail: false });
    await revokeOwnSession(ctx, sessionId);
    revalidatePath("/settings");
    return { ok: true };
  });
}
