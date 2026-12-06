import type { ShipmentStatus } from "@prisma/client";

export const APP_NAME = "Parcelo";
export const APP_DEVELOPER = "DX Creative Studio";
export const SESSION_COOKIE_NAME = "parcelo_session";
export const SESSION_TTL_DAYS = 7;
export const PASSWORD_RESET_TTL_MINUTES = 30;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export const SHIPMENT_STATUS_ORDER: ShipmentStatus[] = [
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
];

export const MAIN_TRACKING_PATH: ShipmentStatus[] = [
  "BOOKED",
  "RECEIVED",
  "PROCESSING",
  "READY_FOR_DISPATCH",
  "DISPATCHED",
  "IN_TRANSIT",
  "ARRIVED_AT_HUB",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export const TERMINAL_STATUSES: ShipmentStatus[] = [
  "DELIVERED",
  "RETURNED",
  "CANCELLED",
];

export const SUPPORTED_CURRENCIES = [
  { code: "NPR", name: "Nepalese Rupee" },
  { code: "USD", name: "US Dollar" },
  { code: "AUD", name: "Australian Dollar" },
  { code: "GBP", name: "British Pound" },
  { code: "EUR", name: "Euro" },
  { code: "INR", name: "Indian Rupee" },
  { code: "CAD", name: "Canadian Dollar" },
  { code: "NZD", name: "New Zealand Dollar" },
  { code: "AED", name: "UAE Dirham" },
  { code: "SGD", name: "Singapore Dollar" },
  { code: "JPY", name: "Japanese Yen" },
  { code: "CNY", name: "Chinese Yuan" },
  { code: "MYR", name: "Malaysian Ringgit" },
  { code: "THB", name: "Thai Baht" },
  { code: "CHF", name: "Swiss Franc" },
] as const;

export const DATE_FORMAT_OPTIONS = [
  { value: "dd MMM yyyy", label: "04 Dec 2026 (dd MMM yyyy)" },
  { value: "yyyy-MM-dd", label: "2026-12-04 (yyyy-MM-dd)" },
  { value: "MM/dd/yyyy", label: "12/04/2026 (MM/dd/yyyy)" },
  { value: "dd/MM/yyyy", label: "04/12/2026 (dd/MM/yyyy)" },
] as const;

export const COUNTRIES = [
  { code: "NP", name: "Nepal" },
  { code: "AU", name: "Australia" },
  { code: "US", name: "United States" },
  { code: "GB", name: "United Kingdom" },
  { code: "IN", name: "India" },
  { code: "AE", name: "United Arab Emirates" },
  { code: "SG", name: "Singapore" },
  { code: "JP", name: "Japan" },
  { code: "CN", name: "China" },
  { code: "CA", name: "Canada" },
  { code: "DE", name: "Germany" },
  { code: "FR", name: "France" },
  { code: "NZ", name: "New Zealand" },
  { code: "MY", name: "Malaysia" },
  { code: "TH", name: "Thailand" },
  { code: "KR", name: "South Korea" },
  { code: "QA", name: "Qatar" },
  { code: "SA", name: "Saudi Arabia" },
  { code: "HK", name: "Hong Kong" },
  { code: "NL", name: "Netherlands" },
] as const;

export function getCountryName(code: string): string {
  return COUNTRIES.find((c) => c.code === code.toUpperCase())?.name ?? code;
}
