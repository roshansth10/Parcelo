import { z } from "zod";
import { HEX_COLOR_REGEX } from "@/lib/constants";

export const companySettingsSchema = z.object({
  name: z.string().trim().min(2, "Company name is required").max(120),
  legalName: z.string().trim().max(160).optional().or(z.literal("")),
  registrationNo: z.string().trim().max(80).optional().or(z.literal("")),
  taxId: z.string().trim().max(80).optional().or(z.literal("")),
  email: z.string().trim().email("Invalid email").optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  website: z.string().trim().url("Invalid URL").optional().or(z.literal("")),
  addressLine: z.string().trim().max(250).optional().or(z.literal("")),
  city: z.string().trim().max(120).optional().or(z.literal("")),
  country: z.string().trim().length(2, "Country code is required"),
});

export const brandingSettingsSchema = z.object({
  brandPrimary: z.string().regex(HEX_COLOR_REGEX, "Use #RRGGBB hex format"),
  brandSecondary: z.string().regex(HEX_COLOR_REGEX, "Use #RRGGBB hex format"),
  logoFileId: z.string().optional().nullable().or(z.literal("")),
  faviconFileId: z.string().optional().nullable().or(z.literal("")),
  portalHeadline: z.string().trim().max(160).optional().or(z.literal("")),
  portalTagline: z.string().trim().max(300).optional().or(z.literal("")),
  receiptFooter: z.string().trim().max(300).optional().or(z.literal("")),
});

export const operationsSettingsSchema = z.object({
  currency: z.string().trim().length(3, "Select a 3-letter currency code"),
  timezone: z.string().trim().min(1, "Select a timezone"),
  dateFormat: z.enum(["dd MMM yyyy", "yyyy-MM-dd", "MM/dd/yyyy", "dd/MM/yyyy"]),
  weightUnit: z.enum(["kg", "lb"]),
  dimensionUnit: z.enum(["cm", "in"]),
  volumetricDivisor: z.coerce.number().int().min(100).max(20000),
  trackingPrefix: z
    .string()
    .trim()
    .min(2)
    .max(10)
    .regex(/^[A-Za-z0-9]+$/, "Alphanumeric prefix only")
    .transform((v) => v.toUpperCase()),
  trackingFormat: z.string().trim().min(5).max(50),
  taxEnabled: z.boolean(),
  taxLabel: z.string().trim().min(1).max(40),
  taxRate: z.coerce.number().min(0).max(50),
  customerMatchRule: z.enum(["PHONE", "EMAIL", "PHONE_OR_EMAIL", "NONE"]),
  blockDuplicateCustomers: z.boolean(),
});

export const serviceTypeSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(100),
  code: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Za-z0-9-_]+$/)
    .transform((v) => v.toUpperCase()),
  scope: z.enum(["DOMESTIC", "INTERNATIONAL"]),
  description: z.string().trim().max(300).optional().or(z.literal("")),
  estimatedDaysMin: z.coerce.number().int().min(0).max(180),
  estimatedDaysMax: z.coerce.number().int().min(0).max(180),
  handlingFee: z.coerce.number().min(0).max(1_000_000),
  isActive: z.boolean().default(true),
});

export const profileSettingsSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(120),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
});
