"use server";

import { revalidatePath } from "next/cache";
import { requireTenantAuth } from "@/server/auth/context";
import {
  createEmployee,
  resetEmployeePassword,
  updateEmployee,
  updateEmployeePermissions,
} from "@/server/services/employees";
import {
  employeeCreateSchema,
  employeePermissionsSchema,
  employeeResetPasswordSchema,
  employeeUpdateSchema,
} from "@/lib/validators/employee";
import { runAction } from "./_wrap";
import type { z } from "zod";

export async function createEmployeeAction(
  rawInput: z.infer<typeof employeeCreateSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const res = await createEmployee(ctx, rawInput);
    revalidatePath("/employees");
    return res;
  });
}

export async function updateEmployeeAction(
  rawInput: z.infer<typeof employeeUpdateSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const res = await updateEmployee(ctx, rawInput);
    revalidatePath("/employees");
    return res;
  });
}

export async function resetEmployeePasswordAction(
  rawInput: z.infer<typeof employeeResetPasswordSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await resetEmployeePassword(ctx, rawInput);
    revalidatePath("/employees");
    return { ok: true };
  });
}

export async function updateEmployeePermissionsAction(
  rawInput: z.infer<typeof employeePermissionsSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    await updateEmployeePermissions(ctx, rawInput);
    revalidatePath("/employees");
    return { ok: true };
  });
}
