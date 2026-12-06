import { z } from "zod";

export const partnerSchema = z.object({
  name: z.string().trim().min(2, "Partner name is required").max(120),
  code: z
    .string()
    .trim()
    .min(2, "Partner code is required")
    .max(24)
    .regex(/^[A-Za-z0-9-_]+$/, "Use letters, numbers, hyphens, or underscores")
    .transform((v) => v.toUpperCase()),
  type: z.enum(["DOMESTIC", "INTERNATIONAL", "BOTH"]),
  contactPerson: z.string().trim().max(120).optional().or(z.literal("")),
  email: z.string().trim().email("Invalid email").optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  website: z.string().trim().url("Invalid URL").optional().or(z.literal("")),
  accountNumber: z.string().trim().max(80).optional().or(z.literal("")),
  trackingUrlTemplate: z
    .string()
    .trim()
    .max(300)
    .optional()
    .or(z.literal(""))
    .refine(
      (val) => !val || val.startsWith("http://") || val.startsWith("https://"),
      "Must start with http:// or https://"
    ),
  apiKey: z.string().trim().max(500).optional().or(z.literal("")),
  isActive: z.boolean().default(true),
});

export const partnerReferenceSchema = z.object({
  shipmentId: z.string().min(1),
  partnerId: z.string().min(1, "Select a courier partner"),
  awbNumber: z.string().trim().max(100).optional().or(z.literal("")),
  partnerReference: z.string().trim().max(100).optional().or(z.literal("")),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});
