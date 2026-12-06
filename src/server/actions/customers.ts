"use server";

import { revalidatePath } from "next/cache";
import { requireTenantAuth } from "@/server/auth/context";
import {
  addCustomerAddress,
  addCustomerNote,
  createCustomer,
  findDuplicateCustomers,
  searchCustomersForSelect,
  updateCustomer,
  type CustomerAddressInput,
  type CustomerInput,
} from "@/server/services/customers";
import { runAction } from "./_wrap";

export async function searchCustomersSelectAction(q: string) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    return searchCustomersForSelect(ctx, q);
  });
}

export async function checkDuplicateCustomersAction(
  phone: string,
  email?: string,
  excludeId?: string
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    return findDuplicateCustomers(ctx, phone, email, excludeId);
  });
}

export async function createCustomerAction(rawInput: CustomerInput) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const res = await createCustomer(ctx, rawInput);
    revalidatePath("/customers");
    return res;
  });
}

export async function updateCustomerAction(
  customerId: string,
  rawInput: CustomerInput
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const res = await updateCustomer(ctx, customerId, rawInput);
    revalidatePath("/customers");
    revalidatePath(`/customers/${customerId}`);
    return res;
  });
}

export async function addCustomerAddressAction(
  customerId: string,
  rawInput: CustomerAddressInput
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const res = await addCustomerAddress(ctx, customerId, rawInput);
    revalidatePath(`/customers/${customerId}`);
    return res;
  });
}

export async function addCustomerNoteAction(rawInput: {
  customerId: string;
  body: string;
}) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const res = await addCustomerNote(ctx, rawInput);
    revalidatePath(`/customers/${rawInput.customerId}`);
    return res;
  });
}
