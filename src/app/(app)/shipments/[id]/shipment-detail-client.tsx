"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Ban,
  CheckCircle2,
  Copy,
  Edit,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  Printer,
  RefreshCw,
  Tag,
} from "lucide-react";
import { toast } from "sonner";
import type { ShipmentStatus } from "@prisma/client";
import type { getShipmentById } from "@/server/services/shipments";
import type { CheckoutPaymentOptionsDTO } from "@/server/services/payments";
import { PaymentCheckoutPanel } from "@/components/payments/payment-checkout-panel";
import { updateShipmentStatusAction } from "@/server/actions/shipments";
import { recordPartnerReferenceAction } from "@/server/actions/partners";
import { buildExternalTrackingUrl } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText, Money } from "@/components/app/money-date";
import { FormField } from "@/components/app/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type ShipmentDetail = Awaited<ReturnType<typeof getShipmentById>>;

interface ShipmentDetailClientProps {
  shipment: ShipmentDetail;
  paymentOptions?: CheckoutPaymentOptionsDTO | null;
  justCreated: boolean;
  nextStatuses: Array<{ value: ShipmentStatus; label: string }>;
  canUpdateStatus: boolean;
  canEdit: boolean;
  canCancel: boolean;
  partners: Array<{ id: string; name: string; code: string }>;
  branches: Array<{ id: string; name: string; city: string }>;
  defaultBranchId: string | null;
  weightUnit: string;
  dimensionUnit: string;
  timezone: string;
  dateFormat: string;
}

export function ShipmentDetailClient({
  shipment,
  paymentOptions,
  justCreated,
  nextStatuses,
  canUpdateStatus,
  canEdit,
  canCancel,
  partners,
  branches,
  defaultBranchId,
  weightUnit,
  dimensionUnit,
  timezone,
  dateFormat,
}: ShipmentDetailClientProps) {
  const router = useRouter();
  const [statusOpen, setStatusOpen] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [selectedNextStatus, setSelectedNextStatus] = React.useState<string>(
    nextStatuses[0]?.value ?? ""
  );
  const [statusBranchId, setStatusBranchId] = React.useState<string>(
    defaultBranchId ?? shipment.currentBranchId ?? ""
  );
  const [statusLocation, setStatusLocation] = React.useState("");
  const [statusRemarks, setStatusRemarks] = React.useState("");
  const [statusPublic, setStatusPublic] = React.useState(true);
  const [cancelReason, setCancelReason] = React.useState("");
  const [pending, setPending] = React.useState(false);

  // Partner reference quick form
  const [refPartnerId, setRefPartnerId] = React.useState(
    shipment.courierPartnerId ?? partners[0]?.id ?? ""
  );
  const [refAwb, setRefAwb] = React.useState("");
  const [refNotes, setRefNotes] = React.useState("");
  const [savingRef, setSavingRef] = React.useState(false);

  React.useEffect(() => {
    setSelectedNextStatus(nextStatuses[0]?.value ?? "");
  }, [nextStatuses]);

  const copyTracking = () => {
    navigator.clipboard.writeText(shipment.trackingNumber);
    toast.success("Tracking number copied");
  };

  const handleStatusUpdate = async () => {
    if (!selectedNextStatus) return;
    setPending(true);
    const res = await updateShipmentStatusAction({
      shipmentId: shipment.id,
      toStatus: selectedNextStatus as ShipmentStatus,
      branchId: statusBranchId || null,
      location: statusLocation,
      remarks: statusRemarks,
      isPublic: statusPublic,
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Shipment status updated");
    setStatusOpen(false);
    setStatusRemarks("");
    router.refresh();
  };

  const handleCancel = async () => {
    if (!cancelReason.trim()) {
      toast.error("Cancellation reason is required");
      return;
    }
    setPending(true);
    const res = await updateShipmentStatusAction({
      shipmentId: shipment.id,
      toStatus: "CANCELLED",
      cancelReason,
      remarks: cancelReason,
      isPublic: true,
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Shipment cancelled");
    setCancelOpen(false);
    router.refresh();
  };

  const handleSavePartnerRef = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refPartnerId) return;
    setSavingRef(true);
    const res = await recordPartnerReferenceAction({
      shipmentId: shipment.id,
      partnerId: refPartnerId,
      awbNumber: refAwb,
      notes: refNotes,
    });
    setSavingRef(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Partner AWB reference recorded");
    setRefAwb("");
    setRefNotes("");
    router.refresh();
  };

  const balanceDue = Math.max(0, shipment.totalAmount - shipment.amountPaid);

  return (
    <div className="space-y-5">
      {justCreated ? (
        <div className="flex flex-col justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50/80 p-3.5 text-[13px] sm:flex-row sm:items-center dark:border-emerald-800 dark:bg-emerald-950/40">
          <div className="flex items-center gap-2 font-medium text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            <span>
              Shipment{" "}
              <strong className="font-mono">{shipment.trackingNumber}</strong>{" "}
              booked successfully.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild size="sm" variant="outline" className="h-8 text-xs">
              <Link
                href={`/print/shipments/${shipment.id}/receipt`}
                target="_blank"
              >
                <Printer className="mr-1.5 size-3.5" />
                Print Receipt
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline" className="h-8 text-xs">
              <Link
                href={`/print/shipments/${shipment.id}/label`}
                target="_blank"
              >
                <Tag className="mr-1.5 size-3.5" />
                Print 4×6 Label
              </Link>
            </Button>
          </div>
        </div>
      ) : null}

      <PageHeader
        title={shipment.trackingNumber}
        backHref="/shipments"
        backLabel="Shipments"
        badge={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={copyTracking}
              title="Copy tracking number"
              className="rounded border border-border bg-card p-1 text-muted-foreground hover:text-foreground"
            >
              <Copy className="size-3.5" />
            </button>
            {shipment.bookingConfirmation !== "CONFIRMED" &&
            shipment.currentStatus !== "CANCELLED" ? (
              <StatusBadge status={shipment.bookingConfirmation} />
            ) : (
              <StatusBadge
                status={shipment.currentStatus}
                label={shipment.statusLabel}
              />
            )}
            <StatusBadge
              status={
                shipment.paymentStatus === "UNPAID" &&
                shipment.onlinePaymentStatus === "PENDING"
                  ? "PENDING"
                  : shipment.paymentStatus
              }
            />
          </div>
        }
        description={`${shipment.scope} · ${shipment.serviceTypeName} · Booked by ${shipment.createdByName}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canUpdateStatus &&
            nextStatuses.length > 0 &&
            shipment.bookingConfirmation === "CONFIRMED" ? (
              <Button size="sm" onClick={() => setStatusOpen(true)}>
                <RefreshCw className="mr-1.5 size-3.5" />
                Update Status
              </Button>
            ) : null}
            {canEdit ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/shipments/${shipment.id}/edit`}>
                  <Edit className="mr-1.5 size-3.5" />
                  Edit
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline" size="sm">
              <Link
                href={`/print/shipments/${shipment.id}/receipt`}
                target="_blank"
              >
                <Printer className="mr-1.5 size-3.5" />
                Receipt
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link
                href={`/print/shipments/${shipment.id}/label`}
                target="_blank"
              >
                <Tag className="mr-1.5 size-3.5" />
                Label
              </Link>
            </Button>
            {canCancel ? (
              <Button
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => setCancelOpen(true)}
              >
                <Ban className="mr-1.5 size-3.5" />
                Cancel
              </Button>
            ) : null}
          </div>
        }
      />

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="timeline">
            Timeline ({shipment.events.length})
          </TabsTrigger>
          <TabsTrigger value="documents">
            Documents ({shipment.documents.length})
          </TabsTrigger>
          <TabsTrigger value="international">International</TabsTrigger>
          <TabsTrigger value="delivery">
            Delivery ({shipment.deliveryAssignments.length})
          </TabsTrigger>
          <TabsTrigger value="audit">Audit ({shipment.auditLogs.length})</TabsTrigger>
        </TabsList>

        {/* OVERVIEW */}
        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card className="shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Sender
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-[13px]">
                <p className="font-semibold text-foreground">
                  {shipment.senderName}
                </p>
                <p className="font-mono text-xs text-muted-foreground">
                  {shipment.senderPhone}
                </p>
                {shipment.senderEmail ? (
                  <p className="text-xs text-muted-foreground">
                    {shipment.senderEmail}
                  </p>
                ) : null}
                <p className="pt-1 text-muted-foreground">
                  {shipment.senderAddress}, {shipment.senderCity},{" "}
                  {shipment.senderCountry}
                </p>
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Receiver
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-[13px]">
                <p className="font-semibold text-foreground">
                  {shipment.receiverName}
                </p>
                <p className="font-mono text-xs text-muted-foreground">
                  {shipment.receiverPhone}
                </p>
                {shipment.receiverEmail ? (
                  <p className="text-xs text-muted-foreground">
                    {shipment.receiverEmail}
                  </p>
                ) : null}
                <p className="pt-1 text-muted-foreground">
                  {shipment.receiverAddress}, {shipment.receiverCity}
                  {shipment.receiverPostalCode
                    ? ` ${shipment.receiverPostalCode}`
                    : ""}
                  , {shipment.receiverCountry}
                </p>
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Routing & Package
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-[13px]">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Origin Branch</span>
                  <span className="font-medium">{shipment.originBranchName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Current Branch</span>
                  <span className="font-medium">
                    {shipment.currentBranchName ?? "In Transit"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Weight / Pieces</span>
                  <span className="font-mono tabular-nums">
                    {shipment.weight} {weightUnit} ({shipment.pieces} pcs)
                  </span>
                </div>
                {shipment.length && shipment.width && shipment.height ? (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Dimensions</span>
                    <span className="font-mono tabular-nums">
                      {shipment.length}×{shipment.width}×{shipment.height}{" "}
                      {dimensionUnit}
                    </span>
                  </div>
                ) : null}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Est. Delivery</span>
                  <DateText
                    value={shipment.estimatedDeliveryDate}
                    timezone={timezone}
                    dateFormat={dateFormat}
                  />
                </div>
                {shipment.specialInstructions ? (
                  <p className="mt-2 rounded bg-muted/60 p-2 text-xs text-muted-foreground">
                    Note: {shipment.specialInstructions}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">
                  Charges Breakdown
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-[13px]">
                {shipment.charges.map((ch) => (
                  <div key={ch.id} className="flex justify-between">
                    <span className="text-muted-foreground">{ch.label}</span>
                    <Money amount={ch.amount} currency={shipment.currency} />
                  </div>
                ))}
                {shipment.discount > 0 ? (
                  <div className="flex justify-between text-emerald-600">
                    <span>Discount</span>
                    <Money
                      amount={-shipment.discount}
                      currency={shipment.currency}
                    />
                  </div>
                ) : null}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tax</span>
                  <Money
                    amount={shipment.taxAmount}
                    currency={shipment.currency}
                  />
                </div>
                <div className="flex justify-between border-t border-border pt-2 font-semibold">
                  <span>Total Charge</span>
                  <Money
                    amount={shipment.totalAmount}
                    currency={shipment.currency}
                  />
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Amount Paid</span>
                  <Money
                    amount={shipment.amountPaid}
                    currency={shipment.currency}
                  />
                </div>
                <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
                  <StatusBadge status={shipment.paymentStatus} />
                  <span className="font-medium">
                    Balance Due:{" "}
                    <Money amount={balanceDue} currency={shipment.currency} />
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">
                  Payment Records
                </CardTitle>
              </CardHeader>
              <CardContent>
                {shipment.payments.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    No payments recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-border text-[13px]">
                    {shipment.payments.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between py-2"
                      >
                        <div>
                          <p className="font-medium">
                            {p.method.replaceAll("_", " ")}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Received by {p.receivedByName} ·{" "}
                            <DateText
                              value={p.receivedAt}
                              timezone={timezone}
                              dateFormat={dateFormat}
                              withTime
                            />
                          </p>
                        </div>
                        <Money
                          amount={p.amount}
                          currency={shipment.currency}
                          className="font-semibold"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div id="payment-checkout" className="scroll-mt-20">
            <PaymentCheckoutPanel
              initialOptions={paymentOptions}
              shipmentId={shipment.id}
              compact
            />
          </div>
        </TabsContent>

        {/* TIMELINE */}
        <TabsContent value="timeline">
          <Card className="shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">
                Shipment Event History
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-4 border-l border-border pl-5">
                {shipment.events.map((ev, idx) => (
                  <li key={ev.id} className="relative text-[13px]">
                    <span
                      className={
                        idx === 0
                          ? "absolute top-1 -left-[25px] size-2.5 rounded-full bg-primary ring-4 ring-primary/15"
                          : "absolute top-1.5 -left-[24px] size-2 rounded-full bg-muted-foreground/60"
                      }
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={ev.status} label={ev.statusLabel} />
                      {!ev.isPublic ? (
                        <span className="rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                          Internal Only
                        </span>
                      ) : null}
                      <span className="text-xs text-muted-foreground">
                        <DateText
                          value={ev.createdAt}
                          timezone={timezone}
                          dateFormat={dateFormat}
                          withTime
                        />
                      </span>
                    </div>
                    <p className="mt-1 font-medium text-foreground">
                      {ev.location}
                    </p>
                    {ev.remarks ? (
                      <p className="text-xs text-muted-foreground">
                        {ev.remarks}
                      </p>
                    ) : null}
                    <p className="text-[11px] text-muted-foreground/80">
                      Updated by {ev.createdByName}
                    </p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </TabsContent>

        {/* DOCUMENTS */}
        <TabsContent value="documents">
          <Card className="shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">
                Attached Documents & Photographs
              </CardTitle>
            </CardHeader>
            <CardContent>
              {shipment.documents.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-muted-foreground">
                  No documents attached to this shipment.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {shipment.documents.map((doc) => (
                    <a
                      key={doc.id}
                      href={`/api/files/${doc.fileId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between rounded-md border border-border p-3 transition-colors hover:bg-muted/40"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FileText className="size-5 shrink-0 text-muted-foreground" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-foreground">
                            {doc.originalName}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {doc.type.replaceAll("_", " ")} ·{" "}
                            {(doc.size / 1024).toFixed(0)} KB
                          </p>
                        </div>
                      </div>
                      <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" />
                    </a>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* INTERNATIONAL */}
        <TabsContent value="international" className="space-y-4">
          <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Info className="size-4 shrink-0 text-[var(--brand-secondary)]" />
            <span>
              Manual tracking — no API integration configured. Record partner
              AWB numbers below and update shipment milestones through the
              standard status workflow.
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">
                  Customs Declaration & Items
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-[13px]">
                {shipment.customsDeclaration ? (
                  <div className="space-y-1">
                    <p>
                      <span className="text-muted-foreground">Purpose:</span>{" "}
                      <strong className="font-medium">
                        {shipment.customsDeclaration.purpose}
                      </strong>
                    </p>
                    <p>
                      <span className="text-muted-foreground">Declared:</span>{" "}
                      <Money
                        amount={shipment.customsDeclaration.declaredValue}
                        currency={shipment.customsDeclaration.currency}
                      />{" "}
                      {shipment.customsDeclaration.incoterm
                        ? `(${shipment.customsDeclaration.incoterm})`
                        : ""}
                    </p>
                    <p className="text-muted-foreground">
                      {shipment.customsDeclaration.contentsDescription}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No customs declaration recorded on this shipment.
                  </p>
                )}

                {shipment.items.length > 0 ? (
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Description</TableHead>
                        <TableHead>HS Code</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        <TableHead className="text-right">Unit Value</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shipment.items.map((it) => (
                        <TableRow key={it.id}>
                          <TableCell>{it.description}</TableCell>
                          <TableCell className="font-mono">
                            {it.hsCode ?? "—"}
                          </TableCell>
                          <TableCell className="text-right font-mono">
                            {it.quantity}
                          </TableCell>
                          <TableCell className="text-right">
                            <Money
                              amount={it.unitValue}
                              currency={shipment.currency}
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : null}
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">
                  Partner Handover & Airway Bill (AWB)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {shipment.partnerReferences.length > 0 ? (
                  <div className="divide-y divide-border rounded-md border border-border">
                    {shipment.partnerReferences.map((pr) => {
                      const extUrl = buildExternalTrackingUrl(
                        pr.trackingUrlTemplate,
                        pr.awbNumber
                      );
                      return (
                        <div key={pr.id} className="space-y-1 p-3 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-foreground">
                              {pr.partnerName} ({pr.partnerCode})
                            </span>
                            {extUrl ? (
                              <a
                                href={extUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-[var(--brand-secondary)] hover:underline"
                              >
                                External AWB link
                                <ExternalLink className="size-3" />
                              </a>
                            ) : null}
                          </div>
                          <p className="font-mono text-muted-foreground">
                            AWB: {pr.awbNumber ?? "Pending"}
                          </p>
                          {pr.notes ? (
                            <p className="text-muted-foreground">{pr.notes}</p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {partners.length > 0 ? (
                  <form onSubmit={handleSavePartnerRef} className="space-y-3">
                    <FormField label="Assign / Update Courier Partner">
                      <Select
                        value={refPartnerId}
                        onValueChange={setRefPartnerId}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue placeholder="Select partner" />
                        </SelectTrigger>
                        <SelectContent>
                          {partners.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.name} ({p.code})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormField>
                    <FormField label="AWB Number">
                      <Input
                        value={refAwb}
                        onChange={(e) => setRefAwb(e.target.value)}
                        placeholder="e.g. AWB-9920182"
                        className="h-8 text-xs"
                      />
                    </FormField>
                    <FormField label="Handover Notes">
                      <Input
                        value={refNotes}
                        onChange={(e) => setRefNotes(e.target.value)}
                        placeholder="Optional handover remarks"
                        className="h-8 text-xs"
                      />
                    </FormField>
                    <Button
                      type="submit"
                      size="sm"
                      variant="secondary"
                      disabled={savingRef || !refPartnerId}
                    >
                      {savingRef ? (
                        <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                      ) : null}
                      Record Partner Reference
                    </Button>
                  </form>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* DELIVERY & POD */}
        <TabsContent value="delivery">
          <Card className="shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">
                Delivery Assignments & Proof of Delivery
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {shipment.deliveryAssignments.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-muted-foreground">
                  No delivery assignments created for this shipment yet.
                </p>
              ) : (
                shipment.deliveryAssignments.map((da) => (
                  <div
                    key={da.id}
                    className="space-y-3 rounded-lg border border-border p-4 text-[13px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold">
                          Rider: {da.agentName}{" "}
                          {da.agentPhone ? `(${da.agentPhone})` : ""}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Branch: {da.branchName} · Attempts: {da.attemptCount}
                        </p>
                      </div>
                      <StatusBadge status={da.status} />
                    </div>

                    {da.proof ? (
                      <div className="space-y-2 rounded-md border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                        <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                          Proof of Delivery — Received by{" "}
                          {da.proof.recipientName}
                          {da.proof.relationship
                            ? ` (${da.proof.relationship})`
                            : ""}
                        </p>
                        {da.proof.collectedAmount ? (
                          <p className="text-xs">
                            Cash collected:{" "}
                            <Money
                              amount={da.proof.collectedAmount}
                              currency={shipment.currency}
                            />
                          </p>
                        ) : null}
                        {da.proof.remarks ? (
                          <p className="text-xs text-muted-foreground">
                            {da.proof.remarks}
                          </p>
                        ) : null}
                        <div className="flex flex-wrap gap-3 pt-1">
                          {da.proof.signatureFileId ? (
                            <a
                              href={`/api/files/${da.proof.signatureFileId}`}
                              target="_blank"
                              rel="noreferrer"
                              className="block overflow-hidden rounded border border-border bg-white p-1"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={`/api/files/${da.proof.signatureFileId}`}
                                alt="Recipient signature"
                                className="h-16 w-40 object-contain"
                              />
                            </a>
                          ) : null}
                          {da.proof.photoFileIds.map((pid) => (
                            <a
                              key={pid}
                              href={`/api/files/${pid}`}
                              target="_blank"
                              rel="noreferrer"
                              className="block overflow-hidden rounded border border-border"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={`/api/files/${pid}`}
                                alt="Delivery photo"
                                className="size-18 object-cover"
                              />
                            </a>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {da.attempts.length > 0 ? (
                      <div className="space-y-1 text-xs">
                        {da.attempts.map((att) => (
                          <p key={att.id} className="text-muted-foreground">
                            • {att.outcome}
                            {att.failureReason ? ` (${att.failureReason})` : ""}
                            {att.remarks ? ` — ${att.remarks}` : ""} ·{" "}
                            <DateText
                              value={att.createdAt}
                              timezone={timezone}
                              dateFormat={dateFormat}
                              withTime
                            />
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* AUDIT */}
        <TabsContent value="audit">
          <Card className="shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">
                Audit Trail
              </CardTitle>
            </CardHeader>
            <CardContent>
              {shipment.auditLogs.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No audit records yet.
                </p>
              ) : (
                <div className="divide-y divide-border text-xs">
                  {shipment.auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between py-2.5"
                    >
                      <div>
                        <p className="font-mono font-medium text-foreground">
                          {log.action}
                        </p>
                        <p className="text-muted-foreground">
                          Actor: {log.actorName}
                        </p>
                      </div>
                      <DateText
                        value={log.createdAt}
                        timezone={timezone}
                        dateFormat={dateFormat}
                        withTime
                        className="text-muted-foreground"
                      />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Update Status Dialog */}
      <Dialog open={statusOpen} onOpenChange={setStatusOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update Shipment Status</DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5 py-2">
            <FormField label="Next Status" required>
              <Select
                value={selectedNextStatus}
                onValueChange={setSelectedNextStatus}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose status" />
                </SelectTrigger>
                <SelectContent>
                  {nextStatuses.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Current Hub / Branch">
              <Select
                value={statusBranchId || "NONE"}
                onValueChange={(v) =>
                  setStatusBranchId(v === "NONE" ? "" : v)
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select branch" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Keep current branch</SelectItem>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name} ({b.city})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Location Override (Optional)">
              <Input
                value={statusLocation}
                onChange={(e) => setStatusLocation(e.target.value)}
                placeholder="Defaults to selected branch & city"
              />
            </FormField>

            <FormField label="Remarks">
              <Textarea
                rows={2}
                value={statusRemarks}
                onChange={(e) => setStatusRemarks(e.target.value)}
                placeholder="Operational notes..."
              />
            </FormField>

            <div className="flex items-center justify-between rounded-md border border-border p-2.5">
              <span className="text-xs font-medium">
                Show event on public tracking page
              </span>
              <Switch
                checked={statusPublic}
                onCheckedChange={setStatusPublic}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setStatusOpen(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              onClick={handleStatusUpdate}
              disabled={pending || !selectedNextStatus}
            >
              {pending ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              Save Status
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancel Shipment Dialog */}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel Shipment {shipment.trackingNumber}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-[13px] text-muted-foreground">
              Cancelling a shipment is permanent and records a public CANCELLED
              tracking event.
            </p>
            <FormField label="Cancellation Reason" required>
              <Textarea
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Explain why this shipment is being cancelled..."
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCancelOpen(false)}
              disabled={pending}
            >
              Back
            </Button>
            <Button
              variant="destructive"
              onClick={handleCancel}
              disabled={pending || !cancelReason.trim()}
            >
              {pending ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              Confirm Cancellation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
