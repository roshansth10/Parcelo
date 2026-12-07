import { z } from "zod";

export const shipmentChargeInputSchema = z.object({
  type: z.enum([
    "HANDLING",
    "FUEL",
    "INSURANCE",
    "PACKAGING",
    "REMOTE_AREA",
    "OTHER",
  ]),
  label: z.string().trim().min(1, "Charge label is required").max(80),
  amount: z.coerce.number().min(0, "Charge must be 0 or greater").max(1_000_000),
});

export const shipmentItemInputSchema = z.object({
  description: z.string().trim().min(1, "Item description is required").max(200),
  quantity: z.coerce.number().int().min(1).max(10_000),
  unitValue: z.coerce.number().min(0).max(10_000_000),
  hsCode: z.string().trim().max(30).optional().or(z.literal("")),
  originCountry: z.string().trim().length(2).optional().or(z.literal("")),
  weight: z.coerce.number().min(0).max(100_000).optional(),
});

export const shipmentDocumentInputSchema = z.object({
  fileId: z.string().min(1),
  type: z.enum([
    "SUPPORTING",
    "PARCEL_PHOTO",
    "CUSTOMS_DECLARATION",
    "COMMERCIAL_INVOICE",
    "EXPORT_DOC",
    "IMPORT_DOC",
    "OTHER",
  ]),
});

export const shipmentQuoteSchema = z.object({
  scope: z.enum(["DOMESTIC", "INTERNATIONAL"]),
  serviceTypeId: z.string().min(1, "Select a service type"),
  destinationCountry: z.string().trim().length(2, "Select destination country"),
  destinationCity: z.string().trim().min(1, "Enter destination city"),
  weight: z.coerce.number().positive("Weight must be greater than 0").max(100_000),
  length: z.coerce.number().positive().max(10_000).optional().nullable(),
  width: z.coerce.number().positive().max(10_000).optional().nullable(),
  height: z.coerce.number().positive().max(10_000).optional().nullable(),
  additionalCharges: z.array(shipmentChargeInputSchema).default([]),
  discount: z.coerce.number().min(0).max(1_000_000).default(0),
  manualBaseCharge: z.coerce.number().min(0).max(10_000_000).optional().nullable(),
});

export const shipmentCreateSchema = z.object({
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "Invalid idempotency key")
    .max(128, "Invalid idempotency key")
    .optional()
    .nullable()
    .or(z.literal("")),
  scope: z.enum(["DOMESTIC", "INTERNATIONAL"]),
  contentType: z.enum(["DOCUMENT", "PARCEL"]),
  serviceTypeId: z.string().min(1, "Service type is required"),
  originBranchId: z.string().min(1, "Origin branch is required"),
  destinationBranchId: z.string().optional().nullable().or(z.literal("")),
  destinationCountry: z.string().trim().length(2, "Destination country is required"),
  destinationCity: z.string().trim().min(1, "Destination city is required").max(120),
  weight: z.coerce.number().positive("Weight must be greater than 0").max(100_000),
  length: z.coerce.number().positive().max(10_000).optional().nullable(),
  width: z.coerce.number().positive().max(10_000).optional().nullable(),
  height: z.coerce.number().positive().max(10_000).optional().nullable(),
  pieces: z.coerce.number().int().min(1, "At least 1 package").max(10_000).default(1),
  declaredValue: z.coerce.number().min(0).max(100_000_000).optional().nullable(),
  specialInstructions: z.string().trim().max(500).optional().or(z.literal("")),

  senderCustomerId: z.string().optional().nullable().or(z.literal("")),
  senderName: z.string().trim().min(2, "Sender name is required").max(120),
  senderPhone: z.string().trim().min(5, "Sender phone is required").max(30),
  senderEmail: z.string().trim().email("Invalid sender email").optional().or(z.literal("")),
  senderAddress: z.string().trim().min(3, "Sender address is required").max(300),
  senderCity: z.string().trim().min(1, "Sender city is required").max(120),
  senderCountry: z.string().trim().length(2, "Sender country is required"),

  receiverCustomerId: z.string().optional().nullable().or(z.literal("")),
  receiverName: z.string().trim().min(2, "Receiver name is required").max(120),
  receiverPhone: z.string().trim().min(5, "Receiver phone is required").max(30),
  receiverEmail: z.string().trim().email("Invalid receiver email").optional().or(z.literal("")),
  receiverAddress: z.string().trim().min(3, "Receiver address is required").max(300),
  receiverCity: z.string().trim().min(1, "Receiver city is required").max(120),
  receiverCountry: z.string().trim().length(2, "Receiver country is required"),
  receiverPostalCode: z.string().trim().max(30).optional().or(z.literal("")),

  additionalCharges: z.array(shipmentChargeInputSchema).default([]),
  discount: z.coerce.number().min(0).max(1_000_000).default(0),
  manualBaseCharge: z.coerce.number().min(0).max(10_000_000).optional().nullable(),
  paymentMethod: z
    .enum([
      "CASH",
      "BANK_TRANSFER",
      "DIGITAL_WALLET",
      "CARD",
      "ONLINE",
      "CREDIT_ACCOUNT",
    ])
    .optional()
    .nullable(),
  paymentCollectionMode: z
    .enum(["ONLINE", "COD", "CASH_AT_COUNTER"])
    .optional()
    .nullable(),
  amountPaid: z.coerce.number().min(0).max(100_000_000).default(0),
  paymentReference: z.string().trim().max(120).optional().or(z.literal("")),

  courierPartnerId: z.string().optional().nullable().or(z.literal("")),
  awbNumber: z.string().trim().max(100).optional().or(z.literal("")),
  customsPurpose: z
    .enum([
      "DOCUMENTS",
      "GIFT",
      "COMMERCIAL",
      "SAMPLE",
      "PERSONAL_EFFECTS",
      "RETURN",
    ])
    .optional()
    .nullable(),
  customsContentsDescription: z.string().trim().max(400).optional().or(z.literal("")),
  customsIncoterm: z.string().trim().max(20).optional().or(z.literal("")),
  items: z.array(shipmentItemInputSchema).default([]),
  documents: z.array(shipmentDocumentInputSchema).default([]),

  pickupRequestId: z.string().optional().nullable().or(z.literal("")),
});

export const shipmentStatusUpdateSchema = z.object({
  shipmentId: z.string().min(1),
  toStatus: z.enum([
    "BOOKED",
    "RECEIVED",
    "PROCESSING",
    "READY_FOR_DISPATCH",
    "DISPATCHED",
    "IN_TRANSIT",
    "ARRIVED_AT_HUB",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "DELIVERY_FAILED",
    "ON_HOLD",
    "RETURNED",
    "CANCELLED",
  ]),
  location: z.string().trim().max(160).optional().or(z.literal("")),
  branchId: z.string().optional().nullable().or(z.literal("")),
  remarks: z.string().trim().max(500).optional().or(z.literal("")),
  isPublic: z.boolean().default(true),
  cancelReason: z.string().trim().max(300).optional().or(z.literal("")),
});

export const bulkStatusUpdateSchema = z.object({
  trackingNumbers: z.array(z.string().trim().min(1)).min(1).max(100),
  toStatus: shipmentStatusUpdateSchema.shape.toStatus,
  location: z.string().trim().max(160).optional().or(z.literal("")),
  remarks: z.string().trim().max(500).optional().or(z.literal("")),
  isPublic: z.boolean().default(true),
});
