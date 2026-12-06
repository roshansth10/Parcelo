import { z } from "zod";

export const tenantEmployeeRoleSchema = z.enum([
  "COMPANY_ADMIN",
  "BRANCH_MANAGER",
  "BOOKING_STAFF",
  "DISPATCH_STAFF",
  "DELIVERY_AGENT",
  "ACCOUNTANT",
]);

export const employeeCreateSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(120),
  email: z.string().trim().email("Invalid email").toLowerCase(),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  jobTitle: z.string().trim().max(100).optional().or(z.literal("")),
  role: tenantEmployeeRoleSchema,
  branchId: z.string().optional().nullable().or(z.literal("")),
  password: z.string().min(8, "Temporary password must be at least 8 characters").max(128),
  mustChangePassword: z.boolean().default(true),
});

export const employeeUpdateSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2, "Name is required").max(120),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  jobTitle: z.string().trim().max(100).optional().or(z.literal("")),
  role: tenantEmployeeRoleSchema,
  branchId: z.string().optional().nullable().or(z.literal("")),
  status: z.enum(["ACTIVE", "INACTIVE"]),
});

export const employeePermissionsSchema = z.object({
  id: z.string().min(1),
  extraPermissions: z.array(z.string()),
  revokedPermissions: z.array(z.string()),
});

export const employeeResetPasswordSchema = z.object({
  id: z.string().min(1),
  newPassword: z.string().min(8, "Password must be at least 8 characters").max(128),
  mustChangePassword: z.boolean().default(true),
});
