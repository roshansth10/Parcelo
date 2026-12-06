import { z } from "zod";

export const customerAddressSchema = z.object({
  label: z.string().trim().min(1, "Label is required").max(60),
  line1: z.string().trim().min(2, "Address line is required").max(250),
  line2: z.string().trim().max(250).optional().or(z.literal("")),
  city: z.string().trim().min(1, "City is required").max(120),
  state: z.string().trim().max(120).optional().or(z.literal("")),
  postalCode: z.string().trim().max(30).optional().or(z.literal("")),
  country: z.string().trim().length(2, "Country code is required"),
  isDefault: z.boolean().default(false),
});

export const customerSchema = z.object({
  type: z.enum(["INDIVIDUAL", "BUSINESS"]),
  name: z.string().trim().min(2, "Name is required").max(120),
  businessName: z.string().trim().max(160).optional().or(z.literal("")),
  phone: z.string().trim().min(5, "Phone number is required").max(30),
  email: z.string().trim().email("Invalid email").optional().or(z.literal("")),
  taxId: z.string().trim().max(60).optional().or(z.literal("")),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  forceCreate: z.boolean().default(false),
  address: customerAddressSchema.optional(),
});

export const customerNoteSchema = z.object({
  customerId: z.string().min(1),
  body: z.string().trim().min(1, "Note cannot be empty").max(2000),
});
