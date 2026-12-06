/**
 * Integer minor-unit monetary helpers (cents/paisa at 100 minor units per major unit).
 * Keeps server-side arithmetic free from binary floating-point drift.
 */

export function toMinorUnits(value: number | string): number {
  const num = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid monetary value: ${value}`);
  }
  return Math.round(num * 100);
}

export function fromMinorUnits(minor: number): number {
  return Number((minor / 100).toFixed(2));
}

export function addMinor(...values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

export function subMinor(a: number, b: number): number {
  return a - b;
}

export function mulMinor(minor: number, multiplier: number): number {
  return Math.round(minor * multiplier);
}

export function pctOfMinor(minor: number, percent: number): number {
  return Math.round((minor * percent) / 100);
}

export function formatMoney(
  amount: number | string,
  currency: string = "USD"
): string {
  const num = typeof amount === "string" ? Number(amount) : amount;
  if (!Number.isFinite(num)) return `0.00 ${currency}`;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}
