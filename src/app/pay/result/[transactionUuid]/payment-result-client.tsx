"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { recheckPaymentStatusAction } from "@/server/actions/payments";
import type { PaymentReceiptViewDTO } from "@/server/services/payments";
import { formatMoney, fromMinorUnits } from "@/lib/money";
import { StatusBadge } from "@/components/app/status-badge";
import { KhaltiLogo } from "@/components/payments/khalti-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const AUTO_POLL_INTERVAL_MS = 5000;
const AUTO_POLL_MAX_TICKS = 24; // ~2 minutes

export function PaymentResultClient({
  data,
  publicToken,
  isTenantStaff,
}: {
  data: PaymentReceiptViewDTO;
  publicToken?: string;
  isTenantStaff: boolean;
}) {
  const router = useRouter();
  const [rechecking, setRechecking] = React.useState(false);
  const [pollTicks, setPollTicks] = React.useState(0);

  const amountMajor = fromMinorUnits(data.amountPaisa);
  const retryHref = publicToken
    ? `/c/${data.companySlug}/pay/${encodeURIComponent(publicToken)}`
    : isTenantStaff
      ? `/shipments/${data.shipmentId}#payment-checkout`
      : `/c/${data.companySlug}/track?n=${encodeURIComponent(data.trackingNumber)}`;

  const handleRecheck = React.useCallback(async (silent = false) => {
    if (!silent) setRechecking(true);
    const res = await recheckPaymentStatusAction({
      paymentId: data.paymentId,
      publicToken: publicToken ?? "",
    });
    if (!silent) setRechecking(false);
    if (!res.ok) {
      if (!silent) toast.error(res.error);
      return;
    }
    if (!silent) {
      toast.success(`Latest status: ${res.data.status}`);
    }
    if (res.data.status !== data.status) {
      router.refresh();
    } else if (!silent) {
      router.refresh();
    }
  }, [data.paymentId, data.status, publicToken, router]);

  React.useEffect(() => {
    if (data.method !== "KHALTI" || data.status !== "PENDING") return;
    if (pollTicks >= AUTO_POLL_MAX_TICKS) return;

    const timer = window.setTimeout(() => {
      setPollTicks((t) => t + 1);
      void handleRecheck(true);
    }, AUTO_POLL_INTERVAL_MS);

    return () => window.clearTimeout(timer);
  }, [data.method, data.status, pollTicks, handleRecheck]);

  const isPaid = data.status === "PAID";
  const isPending =
    data.status === "PENDING" || data.status === "AWAITING_VERIFICATION";
  const isCancelled = data.status === "CANCELLED" || data.status === "EXPIRED";

  return (
    <div className="khalti-theme mx-auto max-w-2xl space-y-4 px-4">
      <Card className="overflow-hidden rounded-2xl border-border shadow-xs print:border-0 print:shadow-none">
        <div
          className={`border-b border-border px-5 py-5 sm:px-6 ${
            isPaid
              ? "bg-emerald-500/10"
              : data.status === "PENDING"
                ? "bg-[var(--khalti-purple-tint)]"
                : isPending
                  ? "bg-amber-500/10"
                  : isCancelled
                    ? "bg-zinc-100/80 dark:bg-zinc-900/50"
                    : "bg-destructive/10"
          } print:bg-transparent`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              {isPaid ? (
                <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-emerald-600" />
              ) : isPending ? (
                <Clock className="mt-0.5 size-6 shrink-0 text-[#5C2D91] dark:text-[#D8B4FE]" />
              ) : isCancelled ? (
                <XCircle className="mt-0.5 size-6 shrink-0 text-muted-foreground" />
              ) : (
                <AlertCircle className="mt-0.5 size-6 shrink-0 text-destructive" />
              )}
              <div className="space-y-1">
                {data.method === "KHALTI" ? (
                  <div className="pb-0.5">
                    <KhaltiLogo height={24} eager />
                  </div>
                ) : null}
                <h1 className="text-lg font-bold text-foreground">
                  {isPaid
                    ? "Payment Successful — Booking Confirmed"
                    : data.status === "AWAITING_VERIFICATION"
                      ? "Deposit Slip Submitted — Awaiting Verification"
                      : data.status === "PENDING"
                        ? "Verifying your payment..."
                        : data.status === "REVIEW"
                          ? "Payment Held for Manual Review"
                          : data.status === "CANCELLED"
                            ? "Payment Cancelled"
                            : data.status === "EXPIRED"
                              ? "Payment Session Expired"
                              : data.status === "REFUNDED"
                                ? "Payment Refunded"
                                : "Payment Failed"}
                </h1>
                <p className="text-xs text-muted-foreground">
                  {data.companyName}
                  {data.companyAddress ? ` · ${data.companyAddress}` : ""}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge status={data.status} />
              {data.bookingConfirmation !== "CONFIRMED" ? (
                <StatusBadge status={data.bookingConfirmation} />
              ) : null}
            </div>
          </div>
        </div>

        <CardContent className="space-y-5 p-6 text-sm">
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/30 p-4 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                Amount
              </p>
              <p className="mt-0.5 font-mono text-2xl font-bold text-foreground tabular-nums">
                {formatMoney(amountMajor, data.currency)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                Tracking Number
              </p>
              <p className="mt-0.5 font-mono text-lg font-semibold text-foreground">
                {data.trackingNumber}
              </p>
            </div>
          </div>

          <dl className="divide-y divide-border text-[13px]">
            {data.receiptNumber ? (
              <div className="flex justify-between py-2.5">
                <dt className="text-muted-foreground">Receipt Number</dt>
                <dd className="font-mono font-semibold text-foreground">
                  {data.receiptNumber}
                </dd>
              </div>
            ) : null}
            <div className="flex justify-between py-2.5">
              <dt className="text-muted-foreground">Route</dt>
              <dd className="font-medium text-foreground">
                {data.originCity} → {data.destinationCity} (
                {data.destinationCountry})
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-muted-foreground">Payment Method</dt>
              <dd className="font-medium text-foreground">
                {data.method === "BANK_TRANSFER"
                  ? `Bank Transfer${data.bankLabel ? ` (${data.bankLabel})` : ""}`
                  : data.method}
              </dd>
            </div>
            {data.providerRef ? (
              <div className="flex justify-between py-2.5">
                <dt className="text-muted-foreground">Gateway / Bank Ref</dt>
                <dd className="font-mono text-foreground">{data.providerRef}</dd>
              </div>
            ) : null}
            <div className="flex justify-between py-2.5">
              <dt className="text-muted-foreground">
                {data.paidAt ? "Paid At" : "Recorded At"}
              </dt>
              <dd className="font-mono text-xs text-foreground">
                {new Date(data.paidAt ?? data.createdAt).toLocaleString()}
              </dd>
            </div>
          </dl>

          {data.method === "KHALTI" && data.status === "PENDING" ? (
            <div
              aria-live="polite"
              className="rounded-xl border border-[var(--khalti-purple-border)] bg-[var(--khalti-purple-tint)]/60 p-3.5 text-xs text-foreground"
            >
              {pollTicks < AUTO_POLL_MAX_TICKS ? (
                <span>
                  Checking Khalti verification automatically every few seconds…
                  (attempt {pollTicks + 1} of {AUTO_POLL_MAX_TICKS})
                </span>
              ) : (
                <span>
                  Automatic polling paused after 2 minutes. Click{" "}
                  <strong>Re-check Payment Status</strong> below to check
                  again.
                </span>
              )}
            </div>
          ) : null}

          {data.failureReason ? (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive"
            >
              {data.failureReason}
            </div>
          ) : null}

          {data.receiptFooter && isPaid ? (
            <p className="border-t border-border pt-3 text-center text-xs text-muted-foreground">
              {data.receiptFooter}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2.5 border-t border-border pt-4 print:hidden">
            {isPaid ? (
              <Button type="button" onClick={() => window.print()}>
                <Printer className="mr-1.5 size-4" />
                Print / Save PDF Receipt
              </Button>
            ) : null}

            {data.method === "KHALTI" && data.status === "PENDING" ? (
              <Button
                type="button"
                disabled={rechecking}
                onClick={() => void handleRecheck(false)}
                className="bg-[#5C2D91] text-white hover:bg-[#4A2277]"
              >
                {rechecking ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : (
                  <RefreshCw className="mr-1.5 size-4" />
                )}
                Re-check Payment Status
              </Button>
            ) : null}

            {!isPaid && !isPending && data.status !== "REVIEW" && data.bookingConfirmation !== "EXPIRED" ? (
              <Button
                asChild
                className={
                  data.method === "KHALTI"
                    ? "bg-[#5C2D91] text-white hover:bg-[#4A2277]"
                    : undefined
                }
              >
                <Link href={retryHref}>
                  {publicToken || isTenantStaff
                    ? "Pay again"
                    : "View Shipment"}
                  <ArrowRight className="ml-1.5 size-4" />
                </Link>
              </Button>
            ) : null}

            <Button asChild variant="outline">
              <Link
                href={`/c/${data.companySlug}/track?n=${encodeURIComponent(data.trackingNumber)}`}
              >
                <Search className="mr-1.5 size-4" />
                Track Parcel
              </Link>
            </Button>

            {isTenantStaff ? (
              <Button asChild variant="secondary">
                <Link href={`/shipments/${data.shipmentId}`}>
                  Staff Shipment View
                </Link>
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
