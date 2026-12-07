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
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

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

  const amountMajor = fromMinorUnits(data.amountPaisa);
  const retryHref = publicToken
    ? `/c/${data.companySlug}/pay/${encodeURIComponent(publicToken)}`
    : isTenantStaff
      ? `/shipments/${data.shipmentId}`
      : `/c/${data.companySlug}/track?n=${encodeURIComponent(data.trackingNumber)}`;

  const handleRecheck = async () => {
    setRechecking(true);
    const res = await recheckPaymentStatusAction({
      paymentId: data.paymentId,
      publicToken: publicToken ?? "",
    });
    setRechecking(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Latest status: ${res.data.status}`);
    router.refresh();
  };

  const isPaid = data.status === "PAID";
  const isPending =
    data.status === "PENDING" || data.status === "AWAITING_VERIFICATION";
  const isCancelled = data.status === "CANCELLED" || data.status === "EXPIRED";

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4">
      <Card className="overflow-hidden border-border shadow-xs print:border-0 print:shadow-none">
        <div
          className={`border-b border-border px-6 py-5 ${
            isPaid
              ? "bg-emerald-500/10"
              : isPending
                ? "bg-amber-500/10"
                : "bg-destructive/10"
          } print:bg-transparent`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              {isPaid ? (
                <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-emerald-600" />
              ) : isPending ? (
                <Clock className="mt-0.5 size-6 shrink-0 text-amber-600" />
              ) : isCancelled ? (
                <XCircle className="mt-0.5 size-6 shrink-0 text-muted-foreground" />
              ) : (
                <AlertCircle className="mt-0.5 size-6 shrink-0 text-destructive" />
              )}
              <div>
                <h1 className="text-lg font-bold text-foreground">
                  {isPaid
                    ? "Payment Successful — Official Receipt"
                    : data.status === "AWAITING_VERIFICATION"
                      ? "Deposit Slip Submitted — Awaiting Verification"
                      : data.status === "PENDING"
                        ? "Payment Pending Confirmation"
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
            <StatusBadge status={data.status} />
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

          {data.failureReason ? (
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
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
                onClick={() => void handleRecheck()}
              >
                {rechecking ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : (
                  <RefreshCw className="mr-1.5 size-4" />
                )}
                Re-check Payment Status
              </Button>
            ) : null}

            {!isPaid && !isPending ? (
              <Button asChild>
                <Link href={retryHref}>
                  {publicToken || isTenantStaff
                    ? "Try Payment Again"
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
