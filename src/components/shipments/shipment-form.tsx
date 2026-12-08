"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  ArrowRight,
  Ban,
  Calculator,
  CheckCircle2,
  Copy,
  Info,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import type { BookingConfirmation } from "@prisma/client";
import { shipmentCreateSchema } from "@/lib/validators/shipment";
import {
  createShipmentAction,
  quoteShipmentAction,
  updateShipmentAction,
  updateShipmentStatusAction,
} from "@/server/actions/shipments";
import { searchCustomersSelectAction } from "@/server/actions/customers";
import type { QuoteResultDTO } from "@/server/services/pricing";
import { COUNTRIES } from "@/lib/constants";
import { formatMoney } from "@/lib/money";
import { FormField } from "@/components/app/form-field";
import { StatusBadge } from "@/components/app/status-badge";
import {
  FileUploader,
  type UploadedFileItem,
} from "@/components/app/file-uploader";
import { KhaltiLogo } from "@/components/payments/khalti-logo";
import { PaymentCheckoutPanel } from "@/components/payments/payment-checkout-panel";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { z } from "zod";

type FormValues = z.input<typeof shipmentCreateSchema>;
type ParsedValues = z.output<typeof shipmentCreateSchema>;

function generateClientIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `booking-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export interface ShipmentFormProps {
  mode: "create" | "edit";
  shipmentId?: string;
  defaultCountry: string;
  currency: string;
  weightUnit: string;
  dimensionUnit: string;
  branchLocked: boolean;
  userBranchId: string | null;
  canOverridePrice: boolean;
  branches: Array<{ id: string; name: string; code: string; city: string; country: string }>;
  services: Array<{ id: string; name: string; code: string; scope: "DOMESTIC" | "INTERNATIONAL" }>;
  partners: Array<{ id: string; name: string; code: string }>;
  initialValues?: Partial<FormValues>;
}

function CustomerLookupButton({
  onSelect,
}: {
  onSelect: (c: {
    id: string;
    name: string;
    phone: string;
    email: string | null;
    address: string;
    city: string;
    country: string;
    postalCode: string;
  }) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [items, setItems] = React.useState<
    Array<{
      id: string;
      name: string;
      businessName: string | null;
      phone: string;
      email: string | null;
      address: string;
      city: string;
      country: string;
      postalCode: string;
    }>
  >([]);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const res = await searchCustomersSelectAction(query);
      if (active) {
        setLoading(false);
        if (res.ok) setItems(res.data);
      }
    }, 200);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [open, query]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-7 text-xs">
          <UserCheck className="mr-1.5 size-3.5" />
          Select existing customer
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-2">
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or phone..."
            className="h-8 pl-8 text-xs"
          />
        </div>
        <div className="max-h-56 overflow-y-auto divide-y divide-border">
          {loading ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              Searching...
            </p>
          ) : items.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              No matching customers.
            </p>
          ) : (
            items.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  onSelect(c);
                  setOpen(false);
                }}
                className="flex w-full flex-col items-start px-2 py-2 text-left text-xs hover:bg-muted"
              >
                <span className="font-medium text-foreground">{c.name}</span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {c.phone} {c.city ? `· ${c.city}` : ""}
                </span>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function ShipmentForm({
  mode,
  shipmentId,
  defaultCountry,
  currency,
  weightUnit,
  dimensionUnit,
  branchLocked,
  userBranchId,
  canOverridePrice,
  branches,
  services,
  partners,
  initialValues,
}: ShipmentFormProps) {
  const router = useRouter();
  const defaultOriginBranchId =
    initialValues?.originBranchId || userBranchId || branches[0]?.id || "";
  const defaultScope = initialValues?.scope ?? "DOMESTIC";
  const matchingFirstService =
    services.find((s) => s.scope === defaultScope)?.id ?? "";

  const form = useForm<FormValues, unknown, ParsedValues>({
    resolver: zodResolver(shipmentCreateSchema),
    defaultValues: {
      scope: defaultScope,
      contentType: initialValues?.contentType ?? "PARCEL",
      serviceTypeId: initialValues?.serviceTypeId ?? matchingFirstService,
      originBranchId: defaultOriginBranchId,
      destinationBranchId: initialValues?.destinationBranchId ?? "",
      destinationCountry: initialValues?.destinationCountry ?? defaultCountry,
      destinationCity: initialValues?.destinationCity ?? "",
      weight: initialValues?.weight ?? 1,
      length: initialValues?.length ?? undefined,
      width: initialValues?.width ?? undefined,
      height: initialValues?.height ?? undefined,
      pieces: initialValues?.pieces ?? 1,
      declaredValue: initialValues?.declaredValue ?? undefined,
      specialInstructions: initialValues?.specialInstructions ?? "",
      senderCustomerId: initialValues?.senderCustomerId ?? "",
      senderName: initialValues?.senderName ?? "",
      senderPhone: initialValues?.senderPhone ?? "",
      senderEmail: initialValues?.senderEmail ?? "",
      senderAddress: initialValues?.senderAddress ?? "",
      senderCity:
        initialValues?.senderCity ??
        branches.find((b) => b.id === defaultOriginBranchId)?.city ??
        "",
      senderCountry: initialValues?.senderCountry ?? defaultCountry,
      receiverCustomerId: initialValues?.receiverCustomerId ?? "",
      receiverName: initialValues?.receiverName ?? "",
      receiverPhone: initialValues?.receiverPhone ?? "",
      receiverEmail: initialValues?.receiverEmail ?? "",
      receiverAddress: initialValues?.receiverAddress ?? "",
      receiverCity: initialValues?.receiverCity ?? "",
      receiverCountry: initialValues?.receiverCountry ?? defaultCountry,
      receiverPostalCode: initialValues?.receiverPostalCode ?? "",
      additionalCharges: initialValues?.additionalCharges ?? [],
      discount: initialValues?.discount ?? 0,
      manualBaseCharge: initialValues?.manualBaseCharge ?? undefined,
      paymentCollectionMode: initialValues?.paymentCollectionMode ?? "ONLINE",
      paymentMethod: initialValues?.paymentMethod ?? "CASH",
      amountPaid: initialValues?.amountPaid ?? 0,
      paymentReference: initialValues?.paymentReference ?? "",
      courierPartnerId: initialValues?.courierPartnerId ?? "",
      awbNumber: initialValues?.awbNumber ?? "",
      customsPurpose: initialValues?.customsPurpose ?? "COMMERCIAL",
      customsContentsDescription:
        initialValues?.customsContentsDescription ?? "",
      customsIncoterm: initialValues?.customsIncoterm ?? "DAP",
      items: initialValues?.items ?? [],
      documents: initialValues?.documents ?? [],
      pickupRequestId: initialValues?.pickupRequestId ?? "",
    },
  });

  const {
    register,
    control,
    watch,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = form;

  const chargesArray = useFieldArray({
    control,
    name: "additionalCharges",
  });

  const itemsArray = useFieldArray({
    control,
    name: "items",
  });

  const [supportingFiles, setSupportingFiles] = React.useState<
    UploadedFileItem[]
  >([]);
  const [parcelPhotos, setParcelPhotos] = React.useState<UploadedFileItem[]>(
    []
  );
  const [customsDocs, setCustomsDocs] = React.useState<UploadedFileItem[]>([]);

  const watchedScope = watch("scope");
  const watchedServiceId = watch("serviceTypeId");
  const watchedDestCountry = watch("destinationCountry");
  const watchedDestCity = watch("destinationCity");
  const watchedWeight = watch("weight");
  const watchedLength = watch("length");
  const watchedWidth = watch("width");
  const watchedHeight = watch("height");
  const watchedCharges = watch("additionalCharges");
  const watchedDiscount = watch("discount");
  const watchedManualBase = watch("manualBaseCharge");

  const filteredServices = React.useMemo(
    () => services.filter((s) => s.scope === watchedScope),
    [services, watchedScope]
  );

  React.useEffect(() => {
    if (!filteredServices.some((s) => s.id === watchedServiceId)) {
      setValue("serviceTypeId", filteredServices[0]?.id ?? "");
    }
    if (watchedScope === "DOMESTIC") {
      setValue("destinationCountry", defaultCountry);
      setValue("receiverCountry", defaultCountry);
    }
  }, [
    watchedScope,
    filteredServices,
    watchedServiceId,
    setValue,
    defaultCountry,
  ]);

  const [quote, setQuote] = React.useState<QuoteResultDTO | null>(null);
  const [quoteError, setQuoteError] = React.useState<string | null>(null);
  const [quoting, setQuoting] = React.useState(false);

  const chargesJson = JSON.stringify(watchedCharges ?? []);

  React.useEffect(() => {
    const w = Number(watchedWeight);
    if (
      !watchedServiceId ||
      !watchedDestCountry ||
      !watchedDestCity ||
      !Number.isFinite(w) ||
      w <= 0
    ) {
      return;
    }

    let active = true;
    setQuoting(true);
    const timer = setTimeout(async () => {
      const parsedCharges = JSON.parse(chargesJson) as Array<{
        type:
          | "HANDLING"
          | "FUEL"
          | "INSURANCE"
          | "PACKAGING"
          | "REMOTE_AREA"
          | "OTHER";
        label: string;
        amount: number;
      }>;
      const res = await quoteShipmentAction({
        scope: watchedScope ?? "DOMESTIC",
        serviceTypeId: watchedServiceId,
        destinationCountry: watchedDestCountry,
        destinationCity: watchedDestCity,
        weight: w,
        length: watchedLength ? Number(watchedLength) : null,
        width: watchedWidth ? Number(watchedWidth) : null,
        height: watchedHeight ? Number(watchedHeight) : null,
        additionalCharges: parsedCharges.filter(
          (c) => c.label?.trim() && Number(c.amount) >= 0
        ),
        discount: Number(watchedDiscount) || 0,
        manualBaseCharge:
          watchedManualBase !== undefined &&
          watchedManualBase !== null &&
          String(watchedManualBase) !== ""
            ? Number(watchedManualBase)
            : null,
      });

      if (!active) return;
      setQuoting(false);
      if (res.ok) {
        setQuote(res.data);
        setQuoteError(null);
      } else {
        setQuote(null);
        setQuoteError(res.error);
      }
    }, 320);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    watchedScope,
    watchedServiceId,
    watchedDestCountry,
    watchedDestCity,
    watchedWeight,
    watchedLength,
    watchedWidth,
    watchedHeight,
    chargesJson,
    watchedDiscount,
    watchedManualBase,
  ]);

  const [idempotencyKey, setIdempotencyKey] = React.useState<string>(() =>
    generateClientIdempotencyKey()
  );
  const submittingRef = React.useRef(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [cancellingBooking, setCancellingBooking] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [bookedResult, setBookedResult] = React.useState<{
    id: string;
    trackingNumber: string;
    totalAmount: number;
    currency: string;
    bookingConfirmation: BookingConfirmation;
    onlinePaymentSkippedReason?: string | null;
    cancelled?: boolean;
  } | null>(null);

  const onSubmit = async (values: ParsedValues) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const docs = [
        ...supportingFiles.map((f) => ({
          fileId: f.id,
          type: "SUPPORTING" as const,
        })),
        ...parcelPhotos.map((f) => ({
          fileId: f.id,
          type: "PARCEL_PHOTO" as const,
        })),
        ...customsDocs.map((f) => ({
          fileId: f.id,
          type: "CUSTOMS_DECLARATION" as const,
        })),
      ];

      const payload: ParsedValues = {
        ...values,
        idempotencyKey: mode === "create" ? idempotencyKey : undefined,
        documents: [...values.documents, ...docs],
      };

      const applyFieldErrors = (
        fieldErrors?: Record<string, string[]>
      ) => {
        if (!fieldErrors) return;
        for (const [field, messages] of Object.entries(fieldErrors)) {
          if (messages?.[0]) {
            form.setError(field as keyof FormValues, {
              type: "server",
              message: messages[0],
            });
          }
        }
      };

      if (mode === "edit" && shipmentId) {
        const res = await updateShipmentAction(shipmentId, payload);
        if (!res.ok) {
          applyFieldErrors(res.fieldErrors);
          setSubmitError(res.error);
          toast.error(res.error);
          return;
        }
        toast.success(`Shipment ${res.data.trackingNumber} updated`);
        router.push(`/shipments/${res.data.id}`);
        router.refresh();
        return;
      }

      const res = await createShipmentAction(payload);
      if (!res.ok) {
        applyFieldErrors(res.fieldErrors);
        setSubmitError(res.error);
        toast.error(res.error);
        return;
      }

      setBookedResult({
        id: res.data.id,
        trackingNumber: res.data.trackingNumber,
        totalAmount: res.data.totalAmount,
        currency: res.data.currency,
        bookingConfirmation: res.data.bookingConfirmation,
        onlinePaymentSkippedReason: res.data.onlinePaymentSkippedReason,
      });
      if (res.data.bookingConfirmation === "PENDING_PAYMENT") {
        toast.info(
          `Booking ${res.data.trackingNumber} created — complete Khalti payment to confirm`
        );
      } else {
        toast.success(`Shipment ${res.data.trackingNumber} booked`);
      }
      router.refresh();
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? `Connection error while booking shipment: ${err.message}`
          : "Network or server error while booking shipment. Please try again.";
      setSubmitError(message);
      toast.error(message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleBookAnother = () => {
    setBookedResult(null);
    setSubmitError(null);
    setSupportingFiles([]);
    setParcelPhotos([]);
    setCustomsDocs([]);
    setIdempotencyKey(generateClientIdempotencyKey());
    form.reset();
  };

  const handleCopyTracking = async (trackingNumber: string) => {
    try {
      await navigator.clipboard.writeText(trackingNumber);
      toast.success("Tracking number copied");
    } catch {
      toast.error("Could not copy tracking number");
    }
  };

  const handleCancelPendingBooking = async () => {
    if (!bookedResult || cancellingBooking) return;
    setCancellingBooking(true);
    const res = await updateShipmentStatusAction({
      shipmentId: bookedResult.id,
      toStatus: "CANCELLED",
      cancelReason: "Cancelled before Khalti payment confirmation",
      isPublic: true,
    });
    setCancellingBooking(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setBookedResult((prev) => (prev ? { ...prev, cancelled: true } : prev));
    toast.success("Unpaid booking cancelled");
    router.refresh();
  };

  const SKIPPED_REASON_TEXT: Record<string, string> = {
    COD: "Cash on Delivery (COD) selected — booking confirmed immediately without online pre-payment.",
    CASH_AT_COUNTER:
      "Cash collected at counter — booking confirmed immediately without online pre-payment.",
    BELOW_MIN_AMOUNT:
      "Total charge is below the NPR 10.00 Khalti minimum — booking confirmed immediately.",
    NON_NPR:
      "Pay-first online checkout only applies to NPR bookings — booking confirmed immediately.",
    GATEWAY_DISABLED:
      "Khalti online gateway is currently disabled for this workspace — booking confirmed immediately.",
  };

  if (bookedResult) {
    if (bookedResult.cancelled) {
      return (
        <div className="mx-auto max-w-2xl space-y-5">
          <Card className="border-border shadow-xs">
            <CardContent className="space-y-5 p-6 sm:p-8">
              <div className="flex items-start gap-4">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Ban className="size-6" />
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold text-foreground">
                      Unpaid Booking Cancelled
                    </h2>
                    <StatusBadge status="CANCELLED" />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Reservation{" "}
                    <span className="font-mono font-semibold text-foreground">
                      {bookedResult.trackingNumber}
                    </span>{" "}
                    has been cancelled and was never confirmed or billed.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <Button type="button" onClick={handleBookAnother}>
                  <Plus className="mr-1.5 size-4" />
                  Book Another Shipment
                </Button>
                <Button asChild variant="outline">
                  <Link href="/shipments">Back to Shipments</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      );
    }

    if (bookedResult.bookingConfirmation === "PENDING_PAYMENT") {
      return (
        <div className="khalti-theme mx-auto max-w-2xl space-y-5">
          <Card className="overflow-hidden rounded-2xl border-[var(--khalti-purple-border)] shadow-xs">
            <div className="border-b border-[var(--khalti-purple-border)] bg-[var(--khalti-purple-tint)] px-6 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <KhaltiLogo height={26} eager />
                  <StatusBadge status="PENDING_PAYMENT" />
                </div>
                <span className="font-mono text-lg font-bold text-[#5C2D91] tabular-nums dark:text-[#D8B4FE]">
                  {formatMoney(bookedResult.totalAmount, bookedResult.currency)}
                </span>
              </div>
            </div>
            <CardContent className="space-y-5 p-6">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-foreground">
                  Complete Khalti payment to confirm this booking
                </h2>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Tracking number{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {bookedResult.trackingNumber}
                  </span>{" "}
                  is reserved while awaiting online payment. Dispatch,
                  analytics, and public tracking unlock as soon as Khalti
                  verifies the transaction.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 p-4">
                <div>
                  <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                    Reserved Tracking #
                  </p>
                  <p className="mt-0.5 font-mono text-xl font-bold text-foreground">
                    {bookedResult.trackingNumber}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleCopyTracking(bookedResult.trackingNumber)}
                >
                  <Copy className="mr-1.5 size-3.5" />
                  Copy
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={cancellingBooking}
                      className="text-destructive hover:text-destructive"
                    >
                      {cancellingBooking ? (
                        <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                      ) : (
                        <Ban className="mr-1.5 size-3.5" />
                      )}
                      Cancel this booking
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Cancel unpaid booking?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This will cancel shipment{" "}
                        <span className="font-mono font-semibold">
                          {bookedResult.trackingNumber}
                        </span>{" "}
                        before Khalti payment is collected.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Keep Booking</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={() => void handleCancelPendingBooking()}
                        className="bg-destructive text-white hover:bg-destructive/90"
                      >
                        Cancel Booking
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleBookAnother}
                >
                  <Plus className="mr-1.5 size-3.5" />
                  Book Another Shipment
                </Button>

                <Button asChild variant="ghost" size="sm">
                  <Link href={`/shipments/${bookedResult.id}`}>
                    View Shipment Details
                    <ArrowRight className="ml-1.5 size-3.5" />
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>

          <PaymentCheckoutPanel
            shipmentId={bookedResult.id}
            compact
            onPaid={() =>
              setBookedResult((prev) =>
                prev ? { ...prev, bookingConfirmation: "CONFIRMED" } : prev
              )
            }
          />
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <Card className="border-emerald-500/30 shadow-xs">
          <CardContent className="space-y-6 p-6 sm:p-8">
            <div className="flex items-start gap-4">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
                <CheckCircle2 className="size-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-foreground">
                  Shipment booked successfully
                </h2>
                <p className="text-sm text-muted-foreground">
                  The booking, initial tracking event, and billing records have
                  been saved. You can collect payment below or leave it pending.
                </p>
              </div>
            </div>

            {bookedResult.onlinePaymentSkippedReason ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                <Info className="mt-0.5 size-4 shrink-0 text-foreground/70" />
                <span>
                  {SKIPPED_REASON_TEXT[
                    bookedResult.onlinePaymentSkippedReason
                  ] ?? "Booking confirmed directly without online pre-payment."}
                </span>
              </div>
            ) : null}

            <div className="rounded-lg border border-border bg-muted/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Tracking Number
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold tracking-tight text-foreground">
                    {bookedResult.trackingNumber}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    handleCopyTracking(bookedResult.trackingNumber)
                  }
                >
                  <Copy className="mr-1.5 size-3.5" />
                  Copy
                </Button>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-sm">
                <span className="text-muted-foreground">Total Charge</span>
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {formatMoney(bookedResult.totalAmount, bookedResult.currency)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Button asChild>
                <Link href={`/shipments/${bookedResult.id}`} prefetch>
                  View Shipment Details
                  <ArrowRight className="ml-1.5 size-4" />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link
                  href={`/print/shipments/${bookedResult.id}/receipt`}
                  target="_blank"
                >
                  <Printer className="mr-1.5 size-4" />
                  Print Receipt
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link
                  href={`/print/shipments/${bookedResult.id}/label`}
                  target="_blank"
                >
                  <Printer className="mr-1.5 size-4" />
                  Print Label
                </Link>
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={handleBookAnother}
              >
                <Plus className="mr-1.5 size-4" />
                Book Another Shipment
              </Button>
            </div>
          </CardContent>
        </Card>

        <PaymentCheckoutPanel shipmentId={bookedResult.id} compact />
      </div>
    );
  }

  const isBusy = submitting || isSubmitting;

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="grid grid-cols-1 gap-6 lg:grid-cols-3"
      noValidate
    >
      <div className="space-y-6 lg:col-span-2">
        {/* SECTION 1: SHIPMENT INFORMATION */}
        <Card className="shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              1. Shipment Information
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label="Shipment Scope"
              required
              error={errors.scope?.message}
            >
              <Select
                value={watch("scope")}
                onValueChange={(v) =>
                  setValue("scope", v as "DOMESTIC" | "INTERNATIONAL")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="DOMESTIC">Domestic Courier</SelectItem>
                  <SelectItem value="INTERNATIONAL">
                    International Courier
                  </SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <FormField
              label="Content Type"
              required
              error={errors.contentType?.message}
            >
              <Select
                value={watch("contentType")}
                onValueChange={(v) =>
                  setValue("contentType", v as "DOCUMENT" | "PARCEL")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PARCEL">Parcel / Package</SelectItem>
                  <SelectItem value="DOCUMENT">Document</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <FormField
              label="Service Type"
              required
              error={errors.serviceTypeId?.message}
            >
              <Select
                value={watch("serviceTypeId")}
                onValueChange={(v) => setValue("serviceTypeId", v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select service" />
                </SelectTrigger>
                <SelectContent>
                  {filteredServices.map((svc) => (
                    <SelectItem key={svc.id} value={svc.id}>
                      {svc.name} ({svc.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField
              label="Origin Branch"
              required
              error={errors.originBranchId?.message}
            >
              <Select
                value={watch("originBranchId")}
                disabled={branchLocked}
                onValueChange={(v) => setValue("originBranchId", v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select branch" />
                </SelectTrigger>
                <SelectContent>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            {watchedScope === "DOMESTIC" ? (
              <FormField
                label="Destination Branch (Optional)"
                error={errors.destinationBranchId?.message}
              >
                <Select
                  value={watch("destinationBranchId") || "NONE"}
                  onValueChange={(v) => {
                    const nextId = v === "NONE" ? "" : v;
                    setValue("destinationBranchId", nextId);
                    const found = branches.find((b) => b.id === nextId);
                    if (found) {
                      setValue("destinationCity", found.city);
                      setValue("receiverCity", found.city);
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Direct / Any branch" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Direct / Unassigned</SelectItem>
                    {branches.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.name} ({b.city})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            ) : (
              <FormField
                label="Destination Country"
                required
                error={errors.destinationCountry?.message}
              >
                <Select
                  value={watch("destinationCountry")}
                  onValueChange={(v) => {
                    setValue("destinationCountry", v);
                    setValue("receiverCountry", v);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COUNTRIES.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        {c.name} ({c.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            )}

            <FormField
              label="Destination City"
              required
              error={errors.destinationCity?.message}
            >
              <Input
                placeholder="e.g. Pokhara or Sydney"
                {...register("destinationCity", {
                  onChange: (e) => setValue("receiverCity", e.target.value),
                })}
              />
            </FormField>

            <FormField
              label={`Actual Weight (${weightUnit})`}
              required
              error={errors.weight?.message}
            >
              <Input
                type="number"
                step="0.01"
                min="0.01"
                {...register("weight")}
              />
            </FormField>

            <FormField
              label="Number of Packages"
              required
              error={errors.pieces?.message}
            >
              <Input type="number" min="1" step="1" {...register("pieces")} />
            </FormField>

            <div className="grid grid-cols-3 gap-2 sm:col-span-2">
              <FormField
                label={`Length (${dimensionUnit})`}
                error={errors.length?.message}
              >
                <Input
                  type="number"
                  step="0.1"
                  placeholder="Optional"
                  {...register("length", {
                    setValueAs: (v) => (v === "" ? undefined : Number(v)),
                  })}
                />
              </FormField>
              <FormField
                label={`Width (${dimensionUnit})`}
                error={errors.width?.message}
              >
                <Input
                  type="number"
                  step="0.1"
                  placeholder="Optional"
                  {...register("width", {
                    setValueAs: (v) => (v === "" ? undefined : Number(v)),
                  })}
                />
              </FormField>
              <FormField
                label={`Height (${dimensionUnit})`}
                error={errors.height?.message}
              >
                <Input
                  type="number"
                  step="0.1"
                  placeholder="Optional"
                  {...register("height", {
                    setValueAs: (v) => (v === "" ? undefined : Number(v)),
                  })}
                />
              </FormField>
            </div>

            <FormField
              label={`Declared Value (${currency})`}
              error={errors.declaredValue?.message}
            >
              <Input
                type="number"
                step="0.01"
                placeholder="0.00"
                {...register("declaredValue", {
                  setValueAs: (v) => (v === "" ? undefined : Number(v)),
                })}
              />
            </FormField>

            <FormField
              label="Special Handling Instructions"
              error={errors.specialInstructions?.message}
            >
              <Input
                placeholder="e.g. Fragile, keep upright"
                {...register("specialInstructions")}
              />
            </FormField>
          </CardContent>
        </Card>

        {/* INTERNATIONAL CUSTOMS & PARTNER */}
        {watchedScope === "INTERNATIONAL" ? (
          <Card className="shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">
                International Customs & Courier Partner
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="Courier Partner">
                  <Select
                    value={watch("courierPartnerId") || "NONE"}
                    onValueChange={(v) =>
                      setValue("courierPartnerId", v === "NONE" ? "" : v)
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Assign later" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">Assign later</SelectItem>
                      {partners.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name} ({p.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>

                <FormField label="Airway Bill (AWB) Number">
                  <Input
                    placeholder="Optional partner AWB"
                    {...register("awbNumber")}
                  />
                </FormField>

                <FormField label="Customs Purpose">
                  <Select
                    value={watch("customsPurpose") || "COMMERCIAL"}
                    onValueChange={(v) =>
                      setValue(
                        "customsPurpose",
                        v as NonNullable<FormValues["customsPurpose"]>
                      )
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="COMMERCIAL">Commercial Goods</SelectItem>
                      <SelectItem value="DOCUMENTS">Documents</SelectItem>
                      <SelectItem value="GIFT">Personal Gift</SelectItem>
                      <SelectItem value="SAMPLE">Commercial Sample</SelectItem>
                      <SelectItem value="PERSONAL_EFFECTS">
                        Personal Effects
                      </SelectItem>
                      <SelectItem value="RETURN">Returned Goods</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>

                <FormField label="Incoterm">
                  <Input placeholder="DAP, DDP, EXW..." {...register("customsIncoterm")} />
                </FormField>

                <FormField
                  label="Customs Contents Summary"
                  className="sm:col-span-2"
                >
                  <Textarea
                    rows={2}
                    placeholder="Detailed description of contents for customs clearance"
                    {...register("customsContentsDescription")}
                  />
                </FormField>
              </div>

              <div className="space-y-2 border-t border-border pt-3">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-medium">
                    Customs Line Items (HS Code & Value)
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() =>
                      itemsArray.append({
                        description: "",
                        quantity: 1,
                        unitValue: 0,
                        hsCode: "",
                        originCountry: defaultCountry,
                      })
                    }
                  >
                    <Plus className="mr-1 size-3.5" />
                    Add Item
                  </Button>
                </div>

                {itemsArray.fields.map((field, idx) => (
                  <div
                    key={field.id}
                    className="grid grid-cols-1 gap-2 rounded-md border border-border bg-muted/30 p-2.5 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-5">
                      <Input
                        placeholder="Item description"
                        className="h-8 text-xs"
                        {...register(`items.${idx}.description`)}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        type="number"
                        min="1"
                        placeholder="Qty"
                        className="h-8 text-xs"
                        {...register(`items.${idx}.quantity`)}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="Unit val"
                        className="h-8 text-xs"
                        {...register(`items.${idx}.unitValue`)}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        placeholder="HS Code"
                        className="h-8 text-xs"
                        {...register(`items.${idx}.hsCode`)}
                      />
                    </div>
                    <div className="flex items-center justify-end sm:col-span-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 text-muted-foreground hover:text-destructive"
                        onClick={() => itemsArray.remove(idx)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* SECTION 2: SENDER INFORMATION */}
        <Card className="shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="text-base font-semibold">
              2. Sender Information
            </CardTitle>
            <CustomerLookupButton
              onSelect={(c) => {
                setValue("senderCustomerId", c.id);
                setValue("senderName", c.name, { shouldValidate: true });
                setValue("senderPhone", c.phone, { shouldValidate: true });
                setValue("senderEmail", c.email ?? "");
                if (c.address) setValue("senderAddress", c.address);
                if (c.city) setValue("senderCity", c.city);
                if (c.country) setValue("senderCountry", c.country);
              }}
            />
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label="Full Name / Company"
              required
              error={errors.senderName?.message}
            >
              <Input {...register("senderName")} />
            </FormField>
            <FormField
              label="Phone Number"
              required
              error={errors.senderPhone?.message}
            >
              <Input {...register("senderPhone")} />
            </FormField>
            <FormField label="Email" error={errors.senderEmail?.message}>
              <Input type="email" {...register("senderEmail")} />
            </FormField>
            <FormField
              label="City"
              required
              error={errors.senderCity?.message}
            >
              <Input {...register("senderCity")} />
            </FormField>
            <FormField
              label="Address"
              required
              className="sm:col-span-2"
              error={errors.senderAddress?.message}
            >
              <Input {...register("senderAddress")} />
            </FormField>
          </CardContent>
        </Card>

        {/* SECTION 3: RECEIVER INFORMATION */}
        <Card className="shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="text-base font-semibold">
              3. Receiver Information
            </CardTitle>
            <CustomerLookupButton
              onSelect={(c) => {
                setValue("receiverCustomerId", c.id);
                setValue("receiverName", c.name, { shouldValidate: true });
                setValue("receiverPhone", c.phone, { shouldValidate: true });
                setValue("receiverEmail", c.email ?? "");
                if (c.address) setValue("receiverAddress", c.address);
                if (c.city) {
                  setValue("receiverCity", c.city);
                  setValue("destinationCity", c.city);
                }
                if (c.postalCode) setValue("receiverPostalCode", c.postalCode);
              }}
            />
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label="Full Name / Company"
              required
              error={errors.receiverName?.message}
            >
              <Input {...register("receiverName")} />
            </FormField>
            <FormField
              label="Phone Number"
              required
              error={errors.receiverPhone?.message}
            >
              <Input {...register("receiverPhone")} />
            </FormField>
            <FormField label="Email" error={errors.receiverEmail?.message}>
              <Input type="email" {...register("receiverEmail")} />
            </FormField>
            <FormField
              label="Postal Code"
              error={errors.receiverPostalCode?.message}
            >
              <Input {...register("receiverPostalCode")} />
            </FormField>
            <FormField
              label="Complete Street Address"
              required
              className="sm:col-span-2"
              error={errors.receiverAddress?.message}
            >
              <Input {...register("receiverAddress")} />
            </FormField>
            <FormField
              label="City"
              required
              error={errors.receiverCity?.message}
            >
              <Input {...register("receiverCity")} />
            </FormField>
            <FormField
              label="Country"
              required
              error={errors.receiverCountry?.message}
            >
              <Select
                value={watch("receiverCountry")}
                disabled={watchedScope === "DOMESTIC"}
                onValueChange={(v) => {
                  setValue("receiverCountry", v);
                  setValue("destinationCountry", v);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COUNTRIES.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.name} ({c.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          </CardContent>
        </Card>

        {/* SECTION 4: PAYMENT & PRICING */}
        <Card className="shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              4. Payment & Pricing Adjustments
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-medium">Additional Charges</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() =>
                    chargesArray.append({
                      type: "PACKAGING",
                      label: "Packaging",
                      amount: 0,
                    })
                  }
                >
                  <Plus className="mr-1 size-3.5" />
                  Add Charge
                </Button>
              </div>
              {chargesArray.fields.map((field, idx) => (
                <div
                  key={field.id}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-12"
                >
                  <div className="sm:col-span-4">
                    <Select
                      value={watch(`additionalCharges.${idx}.type`)}
                      onValueChange={(v) =>
                        setValue(
                          `additionalCharges.${idx}.type`,
                          v as ParsedValues["additionalCharges"][number]["type"]
                        )
                      }
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PACKAGING">Packaging</SelectItem>
                        <SelectItem value="INSURANCE">Insurance</SelectItem>
                        <SelectItem value="FUEL">Fuel Surcharge</SelectItem>
                        <SelectItem value="REMOTE_AREA">Remote Area</SelectItem>
                        <SelectItem value="HANDLING">Special Handling</SelectItem>
                        <SelectItem value="OTHER">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="sm:col-span-5">
                    <Input
                      placeholder="Label"
                      className="h-8 text-xs"
                      {...register(`additionalCharges.${idx}.label`)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      className="h-8 text-xs"
                      {...register(`additionalCharges.${idx}.amount`)}
                    />
                  </div>
                  <div className="flex items-center justify-end sm:col-span-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7 text-muted-foreground hover:text-destructive"
                      onClick={() => chargesArray.remove(idx)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2">
              <FormField
                label={`Discount (${currency})`}
                error={errors.discount?.message}
              >
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  {...register("discount")}
                />
              </FormField>

              {canOverridePrice ? (
                <FormField
                  label={`Manual Base Freight Override (${currency})`}
                  description="Leave blank to use configured rate table"
                  error={errors.manualBaseCharge?.message}
                >
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Auto from rate table"
                    {...register("manualBaseCharge", {
                      setValueAs: (v) => (v === "" ? undefined : Number(v)),
                    })}
                  />
                </FormField>
              ) : null}

              {mode === "create" ? (
                <>
                  <FormField
                    label="Booking Payment Flow"
                    description="Pay-first workspaces hold online NPR bookings until Khalti payment clears."
                    className="sm:col-span-2"
                  >
                    <Select
                      value={watch("paymentCollectionMode") || "ONLINE"}
                      onValueChange={(v) => {
                        const modeVal = v as
                          | "ONLINE"
                          | "CASH_AT_COUNTER"
                          | "COD";
                        setValue("paymentCollectionMode", modeVal);
                        if (modeVal === "COD") {
                          setValue("paymentMethod", "CREDIT_ACCOUNT");
                          setValue("amountPaid", 0);
                        } else if (modeVal === "CASH_AT_COUNTER") {
                          setValue("paymentMethod", "CASH");
                          if (
                            quote &&
                            (!Number(watch("amountPaid")) ||
                              Number(watch("amountPaid")) <= 0)
                          ) {
                            setValue("amountPaid", quote.totalAmount);
                          }
                        } else {
                          setValue("paymentMethod", "DIGITAL_WALLET");
                          setValue("amountPaid", 0);
                        }
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ONLINE">
                          Online Payment / Pay with Khalti (Standard)
                        </SelectItem>
                        <SelectItem value="CASH_AT_COUNTER">
                          Cash Collected at Counter
                        </SelectItem>
                        <SelectItem value="COD">
                          Cash on Delivery (COD)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </FormField>

                  <FormField
                    label="Payment Method"
                    error={errors.paymentMethod?.message}
                  >
                    <Select
                      value={watch("paymentMethod") || "CASH"}
                      onValueChange={(v) =>
                        setValue(
                          "paymentMethod",
                          v as NonNullable<FormValues["paymentMethod"]>
                        )
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="CASH">Cash</SelectItem>
                        <SelectItem value="BANK_TRANSFER">
                          Bank Transfer
                        </SelectItem>
                        <SelectItem value="DIGITAL_WALLET">
                          Digital Wallet
                        </SelectItem>
                        <SelectItem value="CARD">Card</SelectItem>
                        <SelectItem value="CREDIT_ACCOUNT">
                          Credit Account (Unpaid)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </FormField>

                  <FormField
                    label={`Amount Collected Now (${currency})`}
                    description={
                      quote ? (
                        `Click "Pay Full" below or enter partial/zero`
                      ) : undefined
                    }
                    error={errors.amountPaid?.message}
                  >
                    <div className="flex gap-1.5">
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        {...register("amountPaid")}
                      />
                      {quote ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            setValue("amountPaid", quote.totalAmount)
                          }
                        >
                          Full
                        </Button>
                      ) : null}
                    </div>
                  </FormField>
                </>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* SECTION 5: DOCUMENTS */}
        {mode === "create" ? (
          <Card className="shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">
                5. Documents & Parcel Photos
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField label="Parcel Photographs">
                <FileUploader
                  value={parcelPhotos}
                  onChange={setParcelPhotos}
                  imagesOnly
                  label="Upload parcel photo"
                />
              </FormField>
              <FormField label="Supporting Documents">
                <FileUploader
                  value={supportingFiles}
                  onChange={setSupportingFiles}
                  label="Upload supporting document"
                />
              </FormField>
              {watchedScope === "INTERNATIONAL" ? (
                <FormField label="Customs / Commercial Invoice Documents">
                  <FileUploader
                    value={customsDocs}
                    onChange={setCustomsDocs}
                    label="Upload customs document"
                  />
                </FormField>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </div>

      {/* STICKY LIVE SERVER QUOTE SUMMARY */}
      <div className="lg:col-span-1">
        <div className="sticky top-18 space-y-4">
          <Card className="border-border shadow-xs">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Calculator className="size-4 text-muted-foreground" />
                <CardTitle className="text-sm font-semibold">
                  Server Rate Summary
                </CardTitle>
              </div>
              {quoting ? (
                <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3 pt-4 text-[13px]">
              {quoteError ? (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
                  {quoteError}
                </div>
              ) : quote ? (
                <>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Chargeable weight</span>
                    <span className="font-mono font-medium text-foreground tabular-nums">
                      {quote.chargeableWeight} {weightUnit}
                    </span>
                  </div>
                  {quote.matchedRateName ? (
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Matched rate</span>
                      <span className="truncate font-medium">
                        {quote.matchedRateName}
                      </span>
                    </div>
                  ) : null}
                  <div className="space-y-1.5 border-t border-border pt-2.5">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Base freight</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(quote.baseCharge, quote.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Handling & surcharges
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(
                          quote.additionalChargesTotal,
                          quote.currency
                        )}
                      </span>
                    </div>
                    {quote.discount > 0 ? (
                      <div className="flex justify-between text-emerald-600">
                        <span>Discount</span>
                        <span className="font-mono tabular-nums">
                          -{formatMoney(quote.discount, quote.currency)}
                        </span>
                      </div>
                    ) : null}
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Tax</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(quote.taxAmount, quote.currency)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-baseline justify-between border-t border-border pt-3">
                    <span className="text-sm font-semibold">Total Charge</span>
                    <span className="font-mono text-lg font-bold text-foreground tabular-nums">
                      {formatMoney(quote.totalAmount, quote.currency)}
                    </span>
                  </div>
                </>
              ) : (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  Enter destination city and weight to calculate live rate.
                </p>
              )}

              {submitError ? (
                <div
                  role="alert"
                  className="space-y-2.5 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    <p className="leading-relaxed">{submitError}</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 w-full border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                    disabled={isBusy}
                    onClick={() => void handleSubmit(onSubmit)()}
                  >
                    {isBusy ? (
                      <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="mr-1.5 size-3.5" />
                    )}
                    Try again
                  </Button>
                </div>
              ) : null}

              <Button
                type="submit"
                className="mt-2 w-full"
                disabled={isBusy || Boolean(quoteError)}
              >
                {isBusy ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : null}
                {isBusy
                  ? mode === "edit"
                    ? "Saving changes..."
                    : "Booking shipment..."
                  : mode === "edit"
                    ? "Save Shipment Changes"
                    : "Confirm & Book Shipment"}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
