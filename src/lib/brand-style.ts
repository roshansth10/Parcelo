import { HEX_COLOR_REGEX } from "./constants";

function computeContrastForeground(hex: string): "#FFFFFF" | "#202B38" {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;

  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  const lum =
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

  return lum > 0.42 ? "#202B38" : "#FFFFFF";
}

export function buildBrandCssVariables(
  primaryRaw?: string | null,
  secondaryRaw?: string | null
): string {
  const primary =
    primaryRaw && HEX_COLOR_REGEX.test(primaryRaw) ? primaryRaw : "#A20F18";
  const secondary =
    secondaryRaw && HEX_COLOR_REGEX.test(secondaryRaw)
      ? secondaryRaw
      : "#176B9D";
  const fg = computeContrastForeground(primary);

  return `:root{--brand-primary:${primary};--brand-secondary:${secondary};--brand-primary-fg:${fg};}`;
}
