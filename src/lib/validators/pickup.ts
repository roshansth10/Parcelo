import { z } from "zod";

export const publicPickupSchema = z.object({
  companySlug: z.string().min(1),
  name: z.string().trim().min(2, "Full name is required").max(120),
  phone: z.string().trim().min(5, "Phone number is required").max(30),
  email: z.string().trim().email("Invalid email").optional().or(z.literal("")),
  pickupAddress: z.string().trim().min(4, "Pickup address is required").max(300),
  city: z.string().trim().min(1, "City is required").max(120),
  preferredDate: z.string().optional().or(z.literal("")),
  timeWindow: z.string().trim().max(60).optional().or(z.literal("")),
  parcelDescription: z.string().trim().min(2, "Describe the parcel").max(300),
  approxWeight: z.coerce.number().positive().max(10_000).optional().nullable(),
  destinationCity: z.string().trim().min(1, "Destination city is required").max(120),
  destinationCountry: z.string().trim().length(2, "Destination country is required"),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
  websiteHp: z.string().max(0).optional(), // honeypot
});

export const updatePickupSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["NEW", "CONFIRMED", "COMPLETED", "CANCELLED"]),
  assignedToId: z.string().optional().nullable().or(z.literal("")),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
});
