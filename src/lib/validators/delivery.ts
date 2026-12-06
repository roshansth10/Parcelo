import { z } from "zod";

export const assignDeliverySchema = z.object({
  shipmentIds: z.array(z.string().min(1)).min(1, "Select at least one shipment"),
  agentId: z.string().min(1, "Select a delivery agent"),
});

export const reassignDeliverySchema = z.object({
  assignmentId: z.string().min(1),
  agentId: z.string().min(1, "Select a delivery agent"),
});

export const completeDeliverySchema = z.object({
  assignmentId: z.string().min(1),
  recipientName: z.string().trim().min(2, "Recipient name is required").max(120),
  relationship: z.string().trim().max(80).optional().or(z.literal("")),
  signatureFileId: z.string().optional().nullable().or(z.literal("")),
  photoFileIds: z.array(z.string().min(1)).max(5).default([]),
  collectedAmount: z.coerce.number().min(0).max(100_000_000).optional().nullable(),
  remarks: z.string().trim().max(500).optional().or(z.literal("")),
});

export const failDeliverySchema = z.object({
  assignmentId: z.string().min(1),
  failureReason: z.enum([
    "RECIPIENT_UNAVAILABLE",
    "WRONG_ADDRESS",
    "REFUSED",
    "PREMISES_CLOSED",
    "PAYMENT_NOT_READY",
    "OTHER",
  ]),
  remarks: z.string().trim().min(2, "Please provide failure remarks").max(500),
});
