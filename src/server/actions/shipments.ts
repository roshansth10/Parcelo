"use server";

import { revalidatePath } from "next/cache";
import { requireTenantAuth } from "@/server/auth/context";
import {
  shipmentCreateSchema,
  shipmentQuoteSchema,
  shipmentStatusUpdateSchema,
} from "@/lib/validators/shipment";
import { calculateShipmentQuote } from "@/server/services/pricing";
import {
  createShipment,
  updateShipment,
  type ShipmentCreateInput,
} from "@/server/services/shipments";
import { updateShipmentStatus } from "@/server/services/shipment-status";
import { runAction } from "./_wrap";
import type { z } from "zod";

export async function quoteShipmentAction(
  rawInput: z.infer<typeof shipmentQuoteSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const input = shipmentQuoteSchema.parse(rawInput);
    return calculateShipmentQuote({
      db: ctx.db,
      settings: ctx.settings,
      allowPriceOverride: ctx.permissions.has("shipment.price.override"),
      input,
    });
  });
}

export async function createShipmentAction(rawInput: ShipmentCreateInput) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const input = shipmentCreateSchema.parse(rawInput);
    const result = await createShipment(ctx, input);
    revalidatePath("/shipments");
    revalidatePath("/dashboard");
    revalidatePath("/bookings");
    return result;
  });
}

export async function updateShipmentAction(
  shipmentId: string,
  rawInput: ShipmentCreateInput
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const input = shipmentCreateSchema.parse(rawInput);
    const result = await updateShipment(ctx, shipmentId, input);
    revalidatePath("/shipments");
    revalidatePath(`/shipments/${shipmentId}`);
    revalidatePath("/dashboard");
    return result;
  });
}

export async function updateShipmentStatusAction(
  rawInput: z.infer<typeof shipmentStatusUpdateSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const input = shipmentStatusUpdateSchema.parse(rawInput);
    const res = await updateShipmentStatus(
      ctx,
      input.shipmentId,
      input.toStatus,
      {
        location: input.location,
        branchId: input.branchId || null,
        remarks: input.remarks,
        isPublic: input.isPublic,
        cancelReason: input.cancelReason,
      }
    );
    revalidatePath("/shipments");
    revalidatePath(`/shipments/${input.shipmentId}`);
    revalidatePath("/tracking");
    revalidatePath("/dashboard");
    return {
      status: res.shipment.currentStatus,
      eventId: res.event.id,
    };
  });
}
