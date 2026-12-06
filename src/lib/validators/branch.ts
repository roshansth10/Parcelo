import { z } from "zod";

export const branchSchema = z.object({
  name: z.string().trim().min(2, "Branch name is required").max(120),
  code: z
    .string()
    .trim()
    .min(2, "Branch code is required")
    .max(20)
    .regex(/^[A-Za-z0-9-]+$/, "Use letters, numbers, or hyphens only")
    .transform((v) => v.toUpperCase()),
  isHub: z.boolean().default(false),
  addressLine: z.string().trim().min(3, "Address is required").max(250),
  city: z.string().trim().min(1, "City is required").max(120),
  state: z.string().trim().max(120).optional().or(z.literal("")),
  postalCode: z.string().trim().max(30).optional().or(z.literal("")),
  country: z.string().trim().length(2, "Country code is required"),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  email: z.string().trim().email("Invalid email").optional().or(z.literal("")),
  managerId: z.string().optional().nullable().or(z.literal("")),
  isActive: z.boolean().default(true),
});
