"use server";

import { revalidatePath } from "next/cache";
import { requireTenantAuth } from "@/server/auth/context";
import {
  createBranch,
  updateBranch,
  type BranchInput,
} from "@/server/services/branches";
import { runAction } from "./_wrap";

export async function createBranchAction(rawInput: BranchInput) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const res = await createBranch(ctx, rawInput);
    revalidatePath("/branches");
    return res;
  });
}

export async function updateBranchAction(
  branchId: string,
  rawInput: BranchInput
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const res = await updateBranch(ctx, branchId, rawInput);
    revalidatePath("/branches");
    revalidatePath(`/branches/${branchId}`);
    return res;
  });
}
