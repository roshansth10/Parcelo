import { z } from "zod";

export const createManifestSchema = z.object({
  type: z.enum(["BRANCH_TRANSFER", "PARTNER_HANDOVER"]),
  originBranchId: z.string().min(1, "Origin branch is required"),
  destinationBranchId: z.string().optional().nullable().or(z.literal("")),
  courierPartnerId: z.string().optional().nullable().or(z.literal("")),
  vehicleNumber: z.string().trim().max(50).optional().or(z.literal("")),
  driverName: z.string().trim().max(120).optional().or(z.literal("")),
  driverPhone: z.string().trim().max(30).optional().or(z.literal("")),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
  shipmentIds: z.array(z.string().min(1)).default([]),
});

export const addManifestItemsSchema = z.object({
  manifestId: z.string().min(1),
  shipmentIds: z.array(z.string().min(1)).min(1, "Select at least one shipment"),
});

export const dispatchManifestSchema = z.object({
  manifestId: z.string().min(1),
  receivedByName: z.string().trim().min(2, "Receiver / driver name is required").max(120),
  remarks: z.string().trim().max(500).optional().or(z.literal("")),
  awbs: z
    .array(
      z.object({
        shipmentId: z.string().min(1),
        awbNumber: z.string().trim().max(100).optional().or(z.literal("")),
      })
    )
    .default([]),
});

export const receiveManifestSchema = z.object({
  manifestId: z.string().min(1),
  receivedByName: z.string().trim().min(2, "Receiving staff name is required").max(120),
  remarks: z.string().trim().max(500).optional().or(z.literal("")),
  items: z.array(
    z.object({
      manifestItemId: z.string().min(1),
      received: z.boolean(),
      remarks: z.string().trim().max(300).optional().or(z.literal("")),
    })
  ),
});
