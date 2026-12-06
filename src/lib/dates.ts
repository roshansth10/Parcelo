import { formatInTimeZone } from "date-fns-tz";

export function formatDateInTz(
  date: Date | string | null | undefined,
  timezone: string = "UTC",
  dateFormat: string = "dd MMM yyyy"
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  try {
    return formatInTimeZone(d, timezone, dateFormat);
  } catch {
    return formatInTimeZone(d, "UTC", "dd MMM yyyy");
  }
}

export function formatDateTimeInTz(
  date: Date | string | null | undefined,
  timezone: string = "UTC",
  dateFormat: string = "dd MMM yyyy"
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  try {
    return formatInTimeZone(d, timezone, `${dateFormat}, HH:mm`);
  } catch {
    return formatInTimeZone(d, "UTC", "dd MMM yyyy, HH:mm");
  }
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}
