import { z } from "zod";

export const createTenantSchema = z.object({
  name: z.string().trim().min(2, "Company name is required").max(120),
  slug: z
    .string()
    .trim()
    .min(2, "Slug is required")
    .max(50)
    .regex(/^[a-z0-9-]+$/, "Lowercase letters, numbers, and hyphens only"),
  country: z.string().trim().length(2, "Select country"),
  currency: z.string().trim().length(3, "Select currency"),
  timezone: z.string().trim().min(1, "Select timezone"),
  plan: z.enum(["STARTER", "GROWTH", "ENTERPRISE"]),
  email: z.string().trim().email("Invalid company email").optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  headOfficeCity: z.string().trim().min(1, "Head office city is required").max(120),
  headOfficeAddress: z.string().trim().min(3, "Head office address is required").max(250),
  adminName: z.string().trim().min(2, "Admin name is required").max(120),
  adminEmail: z.string().trim().email("Invalid admin email").toLowerCase(),
  adminPassword: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export const updateTenantSchema = z.object({
  companyId: z.string().min(1),
  status: z.enum(["TRIAL", "ACTIVE", "SUSPENDED"]),
  plan: z.enum(["STARTER", "GROWTH", "ENTERPRISE"]),
});
