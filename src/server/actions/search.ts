"use server";

import { requireStaff } from "@/server/auth/context";
import { globalSearch } from "@/server/services/search";
import { runAction } from "./_wrap";

export async function globalSearchAction(query: string) {
  return runAction(async () => {
    const ctx = await requireStaff({ redirectOnFail: false });
    return globalSearch(ctx, query);
  });
}
