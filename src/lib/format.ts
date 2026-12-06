export function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, "");
}

export function normalizeEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

export function buildExternalTrackingUrl(
  template: string | null | undefined,
  awb: string | null | undefined
): string | null {
  if (!template || !awb) return null;
  const encoded = encodeURIComponent(awb.trim());
  const url = template.replaceAll("{awb}", encoded);
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  // Prevent CSV formula injection in spreadsheet tools
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function deriveSequencePeriod(format: string, date: Date): string {
  const yyyy = String(date.getUTCFullYear());
  const yy = yyyy.slice(-2);
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");

  const hasYear = format.includes("{YYYY}") || format.includes("{YY}");
  const hasMonth = format.includes("{MM}");
  const hasDay = format.includes("{DD}");

  if (hasYear && hasMonth && hasDay) return `${yy}${mm}${dd}`;
  if (hasYear && hasMonth) return `${yy}${mm}`;
  if (hasYear) return yyyy;
  return "ALL";
}

export function formatSequenceString(
  format: string,
  params: {
    prefix?: string;
    branchCode?: string;
    seq: number;
    date?: Date;
  }
): string {
  const date = params.date ?? new Date();
  const yyyy = String(date.getUTCFullYear());
  const yy = yyyy.slice(-2);
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");

  let result = format
    .replaceAll("{PREFIX}", (params.prefix ?? "PRC").toUpperCase())
    .replaceAll("{BRANCH}", (params.branchCode ?? "HQ").toUpperCase())
    .replaceAll("{YYYY}", yyyy)
    .replaceAll("{YY}", yy)
    .replaceAll("{MM}", mm)
    .replaceAll("{DD}", dd);

  result = result.replace(/\{SEQ(?::(\d+))?\}/g, (_match, widthStr) => {
    const width = widthStr ? Number(widthStr) : 6;
    return String(params.seq).padStart(width, "0");
  });

  return result;
}
