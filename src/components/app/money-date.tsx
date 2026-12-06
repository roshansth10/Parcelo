import { formatMoney } from "@/lib/money";
import { formatDateInTz, formatDateTimeInTz } from "@/lib/dates";
import { cn } from "@/lib/utils";

export function Money({
  amount,
  currency = "USD",
  className,
}: {
  amount: number | string;
  currency?: string;
  className?: string;
}) {
  return (
    <span className={cn("font-mono tabular-nums", className)}>
      {formatMoney(amount, currency)}
    </span>
  );
}

export function DateText({
  value,
  timezone = "UTC",
  dateFormat = "dd MMM yyyy",
  withTime = false,
  className,
}: {
  value: Date | string | null | undefined;
  timezone?: string;
  dateFormat?: string;
  withTime?: boolean;
  className?: string;
}) {
  const formatted = withTime
    ? formatDateTimeInTz(value, timezone, dateFormat)
    : formatDateInTz(value, timezone, dateFormat);
  return <span className={cn("tabular-nums", className)}>{formatted}</span>;
}
