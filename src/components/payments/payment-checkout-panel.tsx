"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  Printer,
  RefreshCw,
  ShieldCheck,
  Upload,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import {
  getStaffShipmentPaymentOptionsAction,
  initiateKhaltiPaymentAction,
  recheckPaymentStatusAction,
} from "@/server/actions/payments";
import type { CheckoutPaymentOptionsDTO } from "@/server/services/payments";
import { fromMinorUnits, formatMoney } from "@/lib/money";
import { FormField } from "@/components/app/form-field";
import { StatusBadge } from "@/components/app/status-badge";
import { KhaltiLogo } from "@/components/payments/khalti-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

function createAttemptKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `pay-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export interface PaymentCheckoutPanelProps {
  initialOptions?: CheckoutPaymentOptionsDTO | null;
  shipmentId: string;
  publicToken?: string;
  compact?: boolean;
  onPaid?: () => void;
}

export function PaymentCheckoutPanel({
  initialOptions,
  shipmentId,
  publicToken,
  compact = false,
  onPaid,
}: PaymentCheckoutPanelProps) {
  const router = useRouter();
  const [options, setOptions] = React.useState<CheckoutPaymentOptionsDTO | null>(
    initialOptions ?? null
  );
  const [loadingOptions, setLoadingOptions] = React.useState(!initialOptions);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const [selectedMethod, setSelectedMethod] = React.useState<
    "KHALTI" | "BANK_TRANSFER"
  >("KHALTI");

  // Khalti attempt state (preserved across Try again for idempotency)
  const [khaltiKey, setKhaltiKey] = React.useState<string>(() =>
    createAttemptKey()
  );
  const khaltiBusyRef = React.useRef(false);
  const [khaltiBusy, setKhaltiBusy] = React.useState(false);
  const [khaltiError, setKhaltiError] = React.useState<string | null>(null);

  // Bank transfer attempt state (preserved across Try again for idempotency)
  const [bankKey, setBankKey] = React.useState<string>(() => createAttemptKey());
  const bankBusyRef = React.useRef(false);
  const [bankBusy, setBankBusy] = React.useState(false);
  const [bankError, setBankError] = React.useState<string | null>(null);
  const [selectedBankId, setSelectedBankId] = React.useState<string>("");
  const [depositorName, setDepositorName] = React.useState("");
  const [bankRefNo, setBankRefNo] = React.useState("");
  const [amountNpr, setAmountNpr] = React.useState("");
  const [depositDate, setDepositDate] = React.useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [slipFile, setSlipFile] = React.useState<File | null>(null);
  const [submittedProofTx, setSubmittedProofTx] = React.useState<string | null>(
    null
  );
  const [recheckingId, setRecheckingId] = React.useState<string | null>(null);

  const loadStaffOptions = React.useCallback(async () => {
    if (publicToken) return;
    setLoadingOptions(true);
    setLoadError(null);
    const res = await getStaffShipmentPaymentOptionsAction(shipmentId);
    setLoadingOptions(false);
    if (!res.ok) {
      setLoadError(res.error);
      return;
    }
    setOptions(res.data);
  }, [publicToken, shipmentId]);

  React.useEffect(() => {
    if (!initialOptions && !publicToken) {
      void loadStaffOptions();
    }
  }, [initialOptions, publicToken, loadStaffOptions]);

  React.useEffect(() => {
    if (!options) return;
    if (!options.khaltiAvailable && options.bankTransferAvailable) {
      setSelectedMethod("BANK_TRANSFER");
    } else if (options.khaltiAvailable) {
      setSelectedMethod("KHALTI");
    }
    if (options.bankAccounts.length > 0 && !selectedBankId) {
      setSelectedBankId(options.bankAccounts[0].id);
    }
    if (options.payablePaisa > 0 && !amountNpr) {
      setAmountNpr(fromMinorUnits(options.payablePaisa).toFixed(2));
    }
  }, [options, selectedBankId, amountNpr]);

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error(`Unable to copy ${label.toLowerCase()}`);
    }
  };

  const handleKhaltiPay = async () => {
    if (!options || khaltiBusyRef.current) return;
    khaltiBusyRef.current = true;
    setKhaltiBusy(true);
    setKhaltiError(null);

    try {
      const res = await initiateKhaltiPaymentAction({
        shipmentId: options.shipmentId,
        idempotencyKey: khaltiKey,
        publicToken: publicToken ?? "",
      });

      if (!res.ok) {
        if (res.code === "CONFLICT") {
          setKhaltiKey(createAttemptKey());
        }
        setKhaltiError(res.error);
        toast.error(res.error);
        khaltiBusyRef.current = false;
        setKhaltiBusy(false);
        return;
      }

      if (res.data.status === "PAID") {
        toast.success("This shipment is already paid.");
        onPaid?.();
        router.refresh();
        khaltiBusyRef.current = false;
        setKhaltiBusy(false);
        return;
      }

      if (res.data.paymentUrl) {
        window.location.assign(res.data.paymentUrl);
        return;
      }

      setKhaltiError("Khalti did not return a checkout URL. Please try again.");
      khaltiBusyRef.current = false;
      setKhaltiBusy(false);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Network error starting Khalti payment. Please try again.";
      setKhaltiError(msg);
      toast.error(msg);
      khaltiBusyRef.current = false;
      setKhaltiBusy(false);
    }
  };

  const handleBankTransferSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!options || bankBusyRef.current) return;

    if (!selectedBankId) {
      setBankError("Select a destination bank account.");
      return;
    }
    if (!slipFile) {
      setBankError("Attach your bank deposit slip or mobile banking screenshot (JPEG, PNG, WEBP, or PDF).");
      return;
    }

    bankBusyRef.current = true;
    setBankBusy(true);
    setBankError(null);

    try {
      const fd = new FormData();
      fd.set("shipmentId", options.shipmentId);
      fd.set("idempotencyKey", bankKey);
      fd.set("bankAccountId", selectedBankId);
      fd.set("depositorName", depositorName);
      fd.set("bankReferenceNo", bankRefNo);
      fd.set("amountNpr", amountNpr);
      fd.set("depositDate", depositDate);
      if (publicToken) {
        fd.set("publicToken", publicToken);
      }
      fd.set("slip", slipFile);

      const response = await fetch("/api/payments/bank-transfer", {
        method: "POST",
        body: fd,
      });
      const body = (await response.json()) as
        | {
            ok: true;
            data: {
              paymentId: string;
              transactionUuid: string;
              status: string;
            };
          }
        | { ok: false; error: string };

      if (!response.ok || !body.ok) {
        const errMsg =
          !body.ok && body.error
            ? body.error
            : "Failed to submit deposit proof. Please try again.";
        setBankError(errMsg);
        toast.error(errMsg);
        return;
      }

      setSubmittedProofTx(body.data.transactionUuid);
      setBankKey(createAttemptKey());
      toast.success("Bank transfer proof submitted for verification.");
      if (!publicToken) {
        void loadStaffOptions();
      }
      router.refresh();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Network error uploading deposit slip. Please try again.";
      setBankError(msg);
      toast.error(msg);
    } finally {
      bankBusyRef.current = false;
      setBankBusy(false);
    }
  };

  const handleRecheck = async (paymentId: string) => {
    setRecheckingId(paymentId);
    const res = await recheckPaymentStatusAction({
      paymentId,
      publicToken: publicToken ?? "",
    });
    setRecheckingId(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Payment status: ${res.data.status}`);
    if (res.data.status === "PAID") {
      onPaid?.();
    }
    if (!publicToken) {
      void loadStaffOptions();
    }
    router.refresh();
  };

  if (loadingOptions) {
    return (
      <Card
        className="khalti-theme rounded-2xl border-border shadow-xs"
        aria-busy="true"
        aria-live="polite"
      >
        <CardHeader className="border-b border-border pb-4">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-2">
              <Skeleton className="h-6 w-28" />
              <Skeleton className="h-3.5 w-44" />
            </div>
            <Skeleton className="h-8 w-28" />
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
          </div>
          <Skeleton className="h-11 w-full rounded-lg sm:w-52" />
        </CardContent>
      </Card>
    );
  }

  if (loadError || !options) {
    return (
      <div
        role="alert"
        aria-live="assertive"
        className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-xs text-destructive"
      >
        <p>{loadError ?? "Unable to load payment options."}</p>
        {!publicToken ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadStaffOptions()}
          >
            <RefreshCw className="mr-1.5 size-3.5" />
            Retry
          </Button>
        ) : null}
      </div>
    );
  }

  const paidEntry = options.recentPayments.find((p) => p.status === "PAID");
  const awaitingEntry = options.recentPayments.find(
    (p) => p.status === "AWAITING_VERIFICATION"
  );
  const payableNpr = fromMinorUnits(options.payablePaisa);
  const selectedBank = options.bankAccounts.find(
    (b) => b.id === selectedBankId
  );

  if (options.isAlreadyPaid) {
    return (
      <Card className="khalti-theme rounded-2xl border-emerald-500/30 bg-emerald-500/5 shadow-xs">
        <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />
            <div className="space-y-1 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                {paidEntry?.method === "KHALTI" ? (
                  <KhaltiLogo height={20} />
                ) : null}
                <p className="font-semibold text-foreground">
                  Payment Complete —{" "}
                  {formatMoney(
                    fromMinorUnits(options.totalPaisa),
                    options.currency
                  )}
                </p>
              </div>
              <p className="text-xs text-muted-foreground">
                Shipment{" "}
                <span className="font-mono font-medium text-foreground">
                  {options.trackingNumber}
                </span>{" "}
                is marked PAID
                {paidEntry?.receiptNumber
                  ? ` (Receipt ${paidEntry.receiptNumber})`
                  : ""}
                .
              </p>
            </div>
          </div>
          {paidEntry ? (
            <Button asChild size="sm" variant="outline">
              <Link href={`/pay/result/${paidEntry.transactionUuid}`}>
                <Printer className="mr-1.5 size-3.5" />
                View / Print Receipt
              </Link>
            </Button>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  if (options.isCancelled) {
    return (
      <Card className="rounded-2xl shadow-xs">
        <CardContent className="p-5 text-xs text-muted-foreground">
          This shipment has been cancelled and is not accepting payments.
        </CardContent>
      </Card>
    );
  }

  if (options.bookingConfirmation === "EXPIRED") {
    return (
      <Card className="rounded-2xl border-zinc-300 bg-zinc-50/70 shadow-xs dark:border-zinc-700 dark:bg-zinc-900/40">
        <CardContent className="flex flex-col gap-2 p-5 text-xs">
          <div className="flex items-center gap-2">
            <StatusBadge status="EXPIRED" />
            <span className="font-semibold text-foreground">
              Unpaid Booking Expired
            </span>
          </div>
          <p className="text-muted-foreground">
            The payment window for shipment{" "}
            <span className="font-mono font-medium text-foreground">
              {options.trackingNumber}
            </span>{" "}
            has elapsed without confirmed online payment. Please create a new
            booking if you still want to dispatch this parcel.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (submittedProofTx) {
    return (
      <Card className="border-indigo-500/30 bg-indigo-500/5 shadow-xs">
        <CardContent className="space-y-3 p-5">
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 size-5 shrink-0 text-indigo-600" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-foreground">
                Deposit Slip Submitted — Awaiting Verification
              </h3>
              <p className="text-xs text-muted-foreground">
                Our accounts team will verify your bank transfer for shipment{" "}
                <span className="font-mono font-medium text-foreground">
                  {options.trackingNumber}
                </span>{" "}
                ({formatMoney(payableNpr, options.currency)}) and confirm your
                receipt shortly.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button asChild size="sm" variant="outline">
              <Link
                href={`/pay/result/${submittedProofTx}${publicToken ? `?token=${encodeURIComponent(publicToken)}` : ""}`}
              >
                View Payment Status
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="khalti-theme overflow-hidden rounded-2xl border-[var(--khalti-purple-border)] shadow-xs">
      <CardHeader className="flex flex-col justify-between gap-3 border-b border-[var(--khalti-purple-border)] bg-[var(--khalti-purple-tint)]/60 px-4 py-4 sm:flex-row sm:items-center sm:px-6">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            {options.khaltiAvailable ? (
              <KhaltiLogo height={26} eager />
            ) : (
              <CreditCard className="size-4 text-[var(--khalti-purple)]" />
            )}
            <CardTitle className="text-base font-semibold text-foreground">
              {compact ? "Collect / Pay Shipment Charge" : "Complete Shipment Payment"}
            </CardTitle>
            {options.bookingConfirmation === "PENDING_PAYMENT" ? (
              <StatusBadge status="PENDING_PAYMENT" />
            ) : null}
            {options.mode === "SANDBOX" ? (
              <Badge
                variant="outline"
                className="border-amber-400 bg-amber-50 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
              >
                SANDBOX MODE
              </Badge>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {options.companyName} · Tracking{" "}
            <span className="font-mono font-medium text-foreground">
              {options.trackingNumber}
            </span>{" "}
            · {options.originCity} → {options.destinationCity}
          </p>
        </div>

        <div className="text-left sm:text-right">
          <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            Payable Amount
          </p>
          <p className="font-mono text-2xl font-bold text-[#5C2D91] tabular-nums dark:text-[#D8B4FE]">
            {formatMoney(payableNpr, options.currency)}
          </p>
        </div>
      </CardHeader>

      <CardContent className="space-y-5 p-4 sm:p-6">
        {/* Shareable Public Link for Staff */}
        {options.shareablePayUrl ? (
          <div className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-muted/30 p-3 sm:flex-row sm:items-center">
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-medium text-foreground">
                Customer Self-Payment Link
              </p>
              <p className="truncate font-mono text-[11px] text-muted-foreground">
                {options.shareablePayUrl}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() =>
                  copyText(options.shareablePayUrl!, "Customer payment link")
                }
              >
                <Copy className="mr-1.5 size-3.5" />
                Copy Link
              </Button>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
              >
                <Link href={options.shareablePayUrl} target="_blank">
                  <ExternalLink className="size-3.5" />
                </Link>
              </Button>
            </div>
          </div>
        ) : null}

        {awaitingEntry ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-indigo-300 bg-indigo-50/70 p-3 text-xs dark:border-indigo-800 dark:bg-indigo-950/40">
            <div className="flex items-center gap-2">
              <StatusBadge status="AWAITING_VERIFICATION" />
              <span>
                A bank transfer slip ({awaitingEntry.bankLabel ?? "Bank"},{" "}
                Ref {awaitingEntry.bankReferenceNo}) is awaiting staff
                verification.
              </span>
            </div>
            <Button asChild variant="outline" size="sm" className="h-7 text-xs">
              <Link href={`/pay/result/${awaitingEntry.transactionUuid}`}>
                Status
              </Link>
            </Button>
          </div>
        ) : null}

        {!options.isNprSupported ? (
          <div className="rounded-md border border-border bg-muted/40 p-3.5 text-xs text-muted-foreground">
            Online Khalti checkout and Nepal bank transfer verification are
            available for <strong>NPR</strong> shipments only (this shipment is
            billed in <strong>{options.currency}</strong>).
          </div>
        ) : !options.khaltiAvailable && !options.bankTransferAvailable ? (
          <div className="rounded-md border border-border bg-muted/40 p-3.5 text-xs text-muted-foreground">
            Online payment methods are not enabled yet for {options.companyName}
            . You may pay at the branch counter or on delivery, or an
            administrator can enable Khalti / Bank Accounts in{" "}
            <strong>Settings → Payments</strong>.
          </div>
        ) : (
          <>
            {/* Method Cards */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={!options.khaltiAvailable}
                onClick={() => setSelectedMethod("KHALTI")}
                className={`flex flex-col items-start rounded-xl border p-4 text-left transition ${
                  selectedMethod === "KHALTI" && options.khaltiAvailable
                    ? "border-[#5C2D91] bg-[#F6F1FC] ring-1 ring-[#5C2D91] dark:border-[#8B5CF6] dark:bg-[#24133D]"
                    : "border-border bg-card hover:bg-muted/40"
                } ${!options.khaltiAvailable ? "cursor-not-allowed opacity-55" : ""}`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
                    <KhaltiLogo height={22} />
                    <span>Pay with Khalti</span>
                  </span>
                  <Badge
                    variant="secondary"
                    className="bg-[#5C2D91]/10 text-[10px] font-semibold text-[#5C2D91] dark:text-[#D8B4FE]"
                  >
                    Instant
                  </Badge>
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {options.khaltiAvailable
                    ? "Khalti Wallet, Mobile Banking, eBanking, connectIPS & Cards"
                    : options.payablePaisa < options.khaltiMinPaisa
                      ? "Requires minimum NPR 10.00"
                      : "Not enabled for this workspace"}
                </p>
              </button>

              <button
                type="button"
                disabled={!options.bankTransferAvailable}
                onClick={() => setSelectedMethod("BANK_TRANSFER")}
                className={`flex flex-col items-start rounded-xl border p-4 text-left transition ${
                  selectedMethod === "BANK_TRANSFER" &&
                  options.bankTransferAvailable
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "border-border bg-card hover:bg-muted/40"
                } ${!options.bankTransferAvailable ? "cursor-not-allowed opacity-55" : ""}`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
                    <Building2 className="size-4 text-[var(--brand-secondary)]" />
                    Bank Transfer
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    Slip Upload
                  </Badge>
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {options.bankTransferAvailable
                    ? "Nabil Bank or Global IME Bank deposit / QR transfer"
                    : "No active bank accounts configured"}
                </p>
              </button>
            </div>

            {/* Selected Method Action Area */}
            {selectedMethod === "KHALTI" && options.khaltiAvailable ? (
              <div
                aria-live="polite"
                className="space-y-3 rounded-xl border border-[var(--khalti-purple-border)] bg-[var(--khalti-purple-tint)]/50 p-4"
              >
                <div className="flex items-start gap-2.5 text-xs text-muted-foreground">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#5C2D91] dark:text-[#D8B4FE]" />
                  <p>
                    You will be securely redirected to{" "}
                    <strong className="text-foreground">
                      Khalti Web Checkout
                    </strong>{" "}
                    to pay{" "}
                    <strong className="font-mono text-foreground">
                      {formatMoney(payableNpr, options.currency)}
                    </strong>
                    . Once completed, your booking confirmation & receipt are
                    generated automatically.
                  </p>
                </div>

                {khaltiError ? (
                  <div
                    role="alert"
                    className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 size-4 shrink-0" />
                      <p>{khaltiError}</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={khaltiBusy}
                      className="h-7 border-destructive/40 text-xs text-destructive hover:bg-destructive/10"
                      onClick={() => void handleKhaltiPay()}
                    >
                      {khaltiBusy ? (
                        <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="mr-1.5 size-3.5" />
                      )}
                      Try again
                    </Button>
                  </div>
                ) : null}

                <Button
                  type="button"
                  onClick={() => void handleKhaltiPay()}
                  disabled={khaltiBusy}
                  className="h-10 w-full rounded-lg bg-[#5C2D91] font-semibold text-white hover:bg-[#4A2277] focus-visible:ring-[#5C2D91] sm:w-auto"
                >
                  {khaltiBusy ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <Wallet className="mr-2 size-4" />
                  )}
                  {khaltiBusy
                    ? "Redirecting to Khalti..."
                    : `Pay ${formatMoney(payableNpr, options.currency)} with Khalti`}
                </Button>
              </div>
            ) : null}

            {selectedMethod === "BANK_TRANSFER" &&
            options.bankTransferAvailable ? (
              <form
                onSubmit={handleBankTransferSubmit}
                className="space-y-4 rounded-lg border border-border bg-muted/20 p-4"
              >
                {/* Bank Picker */}
                {options.bankAccounts.length > 1 ? (
                  <div className="flex flex-wrap gap-2">
                    {options.bankAccounts.map((acc) => (
                      <Button
                        key={acc.id}
                        type="button"
                        size="sm"
                        variant={
                          selectedBankId === acc.id ? "default" : "outline"
                        }
                        onClick={() => setSelectedBankId(acc.id)}
                      >
                        {acc.bankLabel} ({acc.branch})
                      </Button>
                    ))}
                  </div>
                ) : null}

                {selectedBank ? (
                  <div className="grid grid-cols-1 gap-4 rounded-md border border-border bg-card p-3.5 text-xs sm:grid-cols-3">
                    <div className="space-y-1.5 sm:col-span-2">
                      <p className="text-sm font-semibold text-foreground">
                        {selectedBank.bankLabel} — {selectedBank.branch}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
                        <span className="text-muted-foreground">
                          Account Name
                        </span>
                        <span className="font-medium text-foreground">
                          {selectedBank.accountName}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-muted-foreground">
                          Account Number
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-foreground">
                          {selectedBank.accountNumber}
                          <button
                            type="button"
                            onClick={() =>
                              copyText(
                                selectedBank.accountNumber,
                                "Account number"
                              )
                            }
                            className="rounded border border-border p-1 text-muted-foreground hover:text-foreground"
                            aria-label="Copy account number"
                          >
                            <Copy className="size-3" />
                          </button>
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-amber-500/10 px-2 py-1.5">
                        <span className="font-medium text-foreground">
                          Required Remarks / Reference
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-mono font-bold text-foreground">
                          {options.trackingNumber}
                          <button
                            type="button"
                            onClick={() =>
                              copyText(
                                options.trackingNumber,
                                "Payment reference"
                              )
                            }
                            className="rounded border border-border bg-card p-1 text-muted-foreground hover:text-foreground"
                            aria-label="Copy tracking reference"
                          >
                            <Copy className="size-3" />
                          </button>
                        </span>
                      </div>
                    </div>

                    {selectedBank.qrFileId ? (
                      <div className="flex flex-col items-center justify-center rounded border border-border bg-white p-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/api/files/${selectedBank.qrFileId}`}
                          alt={`${selectedBank.bankLabel} QR`}
                          className="h-32 w-32 object-contain"
                        />
                        <span className="mt-1 text-[10px] text-slate-600">
                          Scan Bank QR
                        </span>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FormField label="Depositor / Sender Name" required>
                    <Input
                      required
                      value={depositorName}
                      onChange={(e) => setDepositorName(e.target.value)}
                      placeholder="Full name on bank account"
                    />
                  </FormField>
                  <FormField label="Bank Voucher / Txn Reference #" required>
                    <Input
                      required
                      value={bankRefNo}
                      onChange={(e) => setBankRefNo(e.target.value)}
                      placeholder="e.g. FT2634190021"
                      className="font-mono"
                    />
                  </FormField>
                  <FormField label="Deposited Amount (NPR)" required>
                    <Input
                      required
                      type="number"
                      step="0.01"
                      value={amountNpr}
                      onChange={(e) => setAmountNpr(e.target.value)}
                      className="font-mono"
                    />
                  </FormField>
                  <FormField label="Deposit Date" required>
                    <Input
                      required
                      type="date"
                      value={depositDate}
                      onChange={(e) => setDepositDate(e.target.value)}
                    />
                  </FormField>
                  <FormField
                    label="Deposit Slip / Screenshot (JPEG, PNG, WEBP, PDF · max 10 MB)"
                    required
                    className="sm:col-span-2"
                  >
                    <Input
                      required
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(e) =>
                        setSlipFile(e.target.files?.[0] ?? null)
                      }
                    />
                  </FormField>
                </div>

                {bankError ? (
                  <div
                    role="alert"
                    className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 size-4 shrink-0" />
                      <p>{bankError}</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={bankBusy}
                      className="h-7 border-destructive/40 text-xs text-destructive hover:bg-destructive/10"
                      onClick={() => void handleBankTransferSubmit()}
                    >
                      {bankBusy ? (
                        <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="mr-1.5 size-3.5" />
                      )}
                      Try again
                    </Button>
                  </div>
                ) : null}

                <Button type="submit" disabled={bankBusy}>
                  {bankBusy ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <Upload className="mr-2 size-4" />
                  )}
                  {bankBusy
                    ? "Uploading deposit proof..."
                    : "Submit Deposit Slip for Verification"}
                </Button>
              </form>
            ) : null}
          </>
        )}

        {/* Recent Gateway / Bank Payment Attempts */}
        {options.recentPayments.length > 0 ? (
          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-xs font-semibold text-muted-foreground">
              Payment Attempts
            </p>
            <div className="divide-y divide-border rounded-md border border-border bg-card text-xs">
              {options.recentPayments.slice(0, 4).map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">
                        {p.method === "BANK_TRANSFER"
                          ? `Bank Transfer${p.bankLabel ? ` (${p.bankLabel})` : ""}`
                          : p.method}
                      </span>
                      <StatusBadge status={p.status} />
                    </div>
                    {p.failureReason ? (
                      <p className="text-[11px] text-destructive">
                        {p.failureReason}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-medium tabular-nums">
                      {formatMoney(fromMinorUnits(p.amountPaisa), p.currency)}
                    </span>
                    {p.method === "KHALTI" && p.status === "PENDING" ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-[11px]"
                        disabled={recheckingId === p.id}
                        onClick={() => void handleRecheck(p.id)}
                      >
                        {recheckingId === p.id ? (
                          <Loader2 className="mr-1 size-3 animate-spin" />
                        ) : (
                          <RefreshCw className="mr-1 size-3" />
                        )}
                        Re-check status
                      </Button>
                    ) : null}
                    <Button
                      asChild
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-[11px]"
                    >
                      <Link href={`/pay/result/${p.transactionUuid}`}>
                        Details
                      </Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
