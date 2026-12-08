import * as React from "react";
import { cn } from "@/lib/utils";

type StatusTone =
  | "neutral"
  | "blue"
  | "indigo"
  | "purple"
  | "amber"
  | "green"
  | "red"
  | "gray";

const TONE_CLASSES: Record<
  StatusTone,
  { wrap: string; dot: string }
> = {
  neutral: {
    wrap: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/70 dark:text-slate-200 dark:border-slate-700",
    dot: "bg-slate-500",
  },
  blue: {
    wrap: "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800",
    dot: "bg-sky-600 dark:bg-sky-400",
  },
  indigo: {
    wrap: "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800",
    dot: "bg-indigo-600 dark:bg-indigo-400",
  },
  purple: {
    wrap: "bg-[#F6F1FC] text-[#5C2D91] border-[#D9C8EE] dark:bg-[#2A1445] dark:text-[#D8B4FE] dark:border-[#6D28D9]/50",
    dot: "bg-[#5C2D91] dark:bg-[#C084FC]",
  },
  amber: {
    wrap: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800",
    dot: "bg-amber-500",
  },
  green: {
    wrap: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800",
    dot: "bg-emerald-600 dark:bg-emerald-400",
  },
  red: {
    wrap: "bg-red-50 text-red-800 border-red-200 dark:bg-red-950/60 dark:text-red-200 dark:border-red-800",
    dot: "bg-red-600 dark:bg-red-400",
  },
  gray: {
    wrap: "bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800/60 dark:text-zinc-400 dark:border-zinc-700",
    dot: "bg-zinc-400",
  },
};

const CODE_TONE_MAP: Record<string, StatusTone> = {
  // ShipmentStatus
  PENDING_PAYMENT: "purple",
  BOOKED: "neutral",
  RECEIVED: "blue",
  PROCESSING: "blue",
  READY_FOR_DISPATCH: "indigo",
  DISPATCHED: "indigo",
  IN_TRANSIT: "blue",
  ARRIVED_AT_HUB: "indigo",
  OUT_FOR_DELIVERY: "amber",
  DELIVERED: "green",
  DELIVERY_FAILED: "red",
  ON_HOLD: "amber",
  RETURNED: "amber",
  CANCELLED: "gray",

  // PaymentStatus & GatewayPaymentStatus
  PAID: "green",
  INITIATED: "purple",
  PARTIAL: "amber",
  PENDING: "amber",
  REVIEW: "amber",
  AWAITING_VERIFICATION: "indigo",
  UNPAID: "red",
  EXPIRED: "gray",
  CANCELED: "gray",
  REFUNDED: "gray",
  SUBMITTED: "amber",
  APPROVED: "green",
  REJECTED: "red",

  // ManifestStatus
  DRAFT: "neutral",
  // DISPATCHED, IN_TRANSIT, CANCELLED shared above
  // RECEIVED shared above

  // AssignmentStatus
  ASSIGNED: "blue",
  FAILED: "red",

  // PickupStatus
  NEW: "blue",
  CONFIRMED: "indigo",
  COMPLETED: "green",

  // User/Company Status
  ACTIVE: "green",
  INACTIVE: "gray",
  TRIAL: "amber",
  SUSPENDED: "red",
};

const DEFAULT_LABELS: Record<string, string> = {
  PENDING_PAYMENT: "Awaiting payment",
  BOOKED: "Booking Confirmed",
  RECEIVED: "Shipment Received",
  PROCESSING: "Processing",
  READY_FOR_DISPATCH: "Ready for Dispatch",
  DISPATCHED: "Dispatched",
  IN_TRANSIT: "In Transit",
  ARRIVED_AT_HUB: "Arrived at Destination Hub",
  OUT_FOR_DELIVERY: "Out for Delivery",
  DELIVERED: "Delivered",
  DELIVERY_FAILED: "Delivery Attempt Failed",
  ON_HOLD: "On Hold",
  RETURNED: "Returned",
  CANCELLED: "Cancelled",
  PAID: "Paid",
  INITIATED: "Initiated",
  REVIEW: "Needs Review",
  PARTIAL: "Partial",
  PENDING: "Pending Payment",
  AWAITING_VERIFICATION: "Awaiting Verification",
  UNPAID: "Unpaid",
  EXPIRED: "Expired",
  CANCELED: "Cancelled",
  REFUNDED: "Refunded",
  SUBMITTED: "Submitted",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  DRAFT: "Draft",
  ASSIGNED: "Assigned",
  FAILED: "Failed",
  NEW: "New",
  CONFIRMED: "Confirmed",
  COMPLETED: "Completed",
  ACTIVE: "Active",
  INACTIVE: "Inactive",
  TRIAL: "Trial",
  SUSPENDED: "Suspended",
};

interface StatusBadgeProps {
  status: string;
  label?: string;
  tone?: StatusTone;
  className?: string;
}

export function StatusBadge({
  status,
  label,
  tone,
  className,
}: StatusBadgeProps) {
  const resolvedTone = tone ?? CODE_TONE_MAP[status] ?? "neutral";
  const styles = TONE_CLASSES[resolvedTone];
  const display =
    label ??
    DEFAULT_LABELS[status] ??
    status.replaceAll("_", " ").toLowerCase();

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[12px] font-medium leading-tight whitespace-nowrap capitalize",
        styles.wrap,
        className
      )}
    >
      <span className={cn("size-1.5 shrink-0 rounded-full", styles.dot)} />
      <span>{display}</span>
    </span>
  );
}
