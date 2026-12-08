/**
 * Exact decimal/integer minor-unit monetary helpers (100 paisa/cents per major unit).
 * Parses decimal digits directly without binary floating-point multiplication (num * 100).
 */

function parseDecimalToMinorUnits(rawInput: number | string | { toString(): string }): number {
  const rawStr =
    typeof rawInput === "number"
      ? Number.isFinite(rawInput)
        ? rawInput.toString()
        : ""
      : typeof rawInput === "string"
        ? rawInput.trim()
        : rawInput.toString().trim();

  if (!rawStr) {
    throw new Error(`Invalid monetary value: ${String(rawInput)}`);
  }

  // Handle scientific notation safely if JS number stringified with e/E
  let normalized = rawStr;
  if (/e/i.test(normalized)) {
    const num = Number(normalized);
    if (!Number.isFinite(num)) {
      throw new Error(`Invalid monetary value: ${String(rawInput)}`);
    }
    normalized = num.toFixed(6);
  }

  const match = /^([+-])?(\d+)(?:\.(\d+))?$/.exec(normalized);
  if (!match) {
    const fallbackNum = Number(normalized);
    if (!Number.isFinite(fallbackNum)) {
      throw new Error(`Invalid monetary value: ${String(rawInput)}`);
    }
    return parseDecimalToMinorUnits(fallbackNum.toFixed(6));
  }

  const sign = match[1] === "-" ? -1 : 1;
  const intPart = Number.parseInt(match[2], 10);
  const fracRaw = match[3] ?? "";
  const paddedFrac = `${fracRaw}000`;
  const fracTwo = Number.parseInt(paddedFrac.slice(0, 2), 10);
  const thirdDigit = Number.parseInt(paddedFrac[2], 10);

  let minorMagnitude = intPart * 100 + fracTwo;
  if (thirdDigit >= 5) {
    minorMagnitude += 1;
  }

  const result = sign * minorMagnitude;
  if (!Number.isSafeInteger(result)) {
    throw new Error(`Monetary value exceeds safe integer range: ${String(rawInput)}`);
  }
  return result === 0 ? 0 : result;
}

export function toMinorUnits(
  value: number | string | { toString(): string }
): number {
  return parseDecimalToMinorUnits(value);
}

export function nprToPaisa(
  value: number | string | { toString(): string }
): number {
  return parseDecimalToMinorUnits(value);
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
