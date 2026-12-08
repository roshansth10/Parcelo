"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Eye,
  Loader2,
  RefreshCw,
  Search,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import type {
  BankTransferProofStatus,
  GatewayPaymentMethod,
  GatewayPaymentStatus,
} from "@prisma/client";
import {
  recheckPaymentStatusAction,
  reviewBankTransferAction,
} from "@/server/actions/payments";
import type {
  GatewayPaymentAdminItemDTO,
  VerificationQueueItemDTO,
} from "@/server/services/payments";
import { formatMoney, fromMinorUnits } from "@/lib/money";
import { DateText } from "@/components/app/money-date";
import { EmptyState } from "@/components/app/empty-state";
import { FormField } from "@/components/app/form-field";
import { StatusBadge } from "@/components/app/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

export function PaymentsQueueClient({
  activeTab,
  transactions,
  selectedTxStatus,
  selectedMethod,
  searchQuery,
  dateFrom,
  dateTo,
  items,
  selectedStatus,
  canVerify,
  timezone,
  dateFormat,
}: {
  activeTab: "transactions" | "bank-queue";
  transactions: GatewayPaymentAdminItemDTO[];
  selectedTxStatus: GatewayPaymentStatus | "ALL";
  selectedMethod: GatewayPaymentMethod | "ALL";
  searchQuery: string;
  dateFrom: string;
  dateTo: string;
  items: VerificationQueueItemDTO[];
  selectedStatus: BankTransferProofStatus | "ALL";
  canVerify: boolean;
  timezone: string;
  dateFormat: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [qInput, setQInput] = React.useState(searchQuery);
  const [recheckingId, setRecheckingId] = React.useState<string | null>(null);
  const [detailTargetId, setDetailTargetId] = React.useState<string | null>(null);
  const detailTarget = React.useMemo(
    () =>
      detailTargetId
        ? (transactions.find((t) => t.id === detailTargetId) ?? null)
        : null,
    [detailTargetId, transactions]
  );

  const [reviewTarget, setReviewTarget] = React.useState<{
    item: VerificationQueueItemDTO;
    decision: "APPROVE" | "REJECT";
  } | null>(null);
  const [reviewNote, setReviewNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const updateParams = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (!v || v === "ALL") next.delete(k);
      else next.set(k, v);
    }
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateParams({ q: qInput.trim() || null });
  };

  const handleRecheck = async (paymentId: string) => {
    setRecheckingId(paymentId);
    const res = await recheckPaymentStatusAction({
      paymentId,
      publicToken: "",
    });
    setRecheckingId(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Khalti lookup returned: ${res.data.status}`);
    router.refresh();
  };

  const handleConfirmReview = async () => {
    if (!reviewTarget) return;
    setSubmitting(true);
    const res = await reviewBankTransferAction({
      paymentId: reviewTarget.item.paymentId,
      decision: reviewTarget.decision,
      reviewNote,
    });
    setSubmitting(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      reviewTarget.decision === "APPROVE"
        ? `Approved — Receipt ${res.data.receiptNumber ?? ""} issued`
        : "Bank transfer rejected"
    );
    setReviewTarget(null);
    setReviewNote("");
    router.refresh();
  };

  const pendingBankCount = items.filter(
    (i) => i.proofStatus === "SUBMITTED"
  ).length;

  const hasTxFilters =
    selectedTxStatus !== "ALL" ||
    selectedMethod !== "ALL" ||
    Boolean(searchQuery) ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  return (
    <Tabs
      value={activeTab}
      onValueChange={(v) =>
        updateParams({ tab: v === "transactions" ? null : v })
      }
      className="space-y-4"
    >
      <TabsList>
        <TabsTrigger value="transactions">
          All Transactions ({transactions.length})
        </TabsTrigger>
        <TabsTrigger value="bank-queue">
          Bank Verification Queue
          {pendingBankCount > 0 ? (
            <Badge variant="secondary" className="ml-2 text-[10px]">
              {pendingBankCount}
            </Badge>
          ) : null}
        </TabsTrigger>
      </TabsList>

      {/* ALL GATEWAY / KHALTI / BANK TRANSACTIONS TAB */}
      <TabsContent value="transactions" className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={handleSearchSubmit}
            className="relative flex min-w-60 flex-1 items-center sm:max-w-sm"
          >
            <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
            <Input
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder="Search tracking #, pidx, order ID, txn ID..."
              className="h-9 pr-16 pl-8 text-xs"
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              className="absolute right-1 h-7 px-2 text-[11px]"
            >
              Search
            </Button>
          </form>

          <Select
            value={selectedTxStatus}
            onValueChange={(v) => updateParams({ txStatus: v })}
          >
            <SelectTrigger className="h-9 w-40 text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Statuses</SelectItem>
              <SelectItem value="PENDING">Pending / Initiated</SelectItem>
              <SelectItem value="PAID">Paid / Completed</SelectItem>
              <SelectItem value="REVIEW">Needs Review</SelectItem>
              <SelectItem value="AWAITING_VERIFICATION">
                Awaiting Slip Review
              </SelectItem>
              <SelectItem value="FAILED">Failed</SelectItem>
              <SelectItem value="CANCELLED">Cancelled</SelectItem>
              <SelectItem value="EXPIRED">Expired</SelectItem>
              <SelectItem value="REFUNDED">Refunded</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={selectedMethod}
            onValueChange={(v) => updateParams({ method: v })}
          >
            <SelectTrigger className="h-9 w-36 text-xs">
              <SelectValue placeholder="Method" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Methods</SelectItem>
              <SelectItem value="KHALTI">Khalti</SelectItem>
              <SelectItem value="BANK_TRANSFER">Bank Transfer</SelectItem>
            </SelectContent>
          </Select>

          <Input
            type="date"
            aria-label="Date from"
            value={dateFrom}
            onChange={(e) => updateParams({ dateFrom: e.target.value || null })}
            className="h-9 w-34 text-xs"
          />
          <Input
            type="date"
            aria-label="Date to"
            value={dateTo}
            onChange={(e) => updateParams({ dateTo: e.target.value || null })}
            className="h-9 w-34 text-xs"
          />

          {hasTxFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 px-2.5 text-xs"
              onClick={() => {
                setQInput("");
                updateParams({
                  q: null,
                  txStatus: null,
                  method: null,
                  dateFrom: null,
                  dateTo: null,
                });
              }}
            >
              <X className="mr-1 size-3.5" />
              Reset
            </Button>
          ) : null}
        </div>

        {transactions.length === 0 ? (
          <EmptyState
            icon={CreditCard}
            title="No payment transactions found"
            description="Adjust your search query or filters to inspect Khalti and bank transfer attempts."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-xs">
            <Table className="text-[13px]">
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead>Shipment</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>pidx / Order ID</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Recorded</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map((tx) => (
                  <TableRow key={tx.id}>
                    <TableCell>
                      <Link
                        href={`/shipments/${tx.shipmentId}`}
                        className="font-mono font-semibold text-[var(--brand-secondary)] hover:underline"
                      >
                        {tx.trackingNumber}
                      </Link>
                      <p className="text-[11px] text-muted-foreground">
                        {tx.originCity} → {tx.destinationCity}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[11px]">
                        {tx.method === "BANK_TRANSFER" ? "Bank Transfer" : tx.method}
                      </Badge>
                      {tx.receiptNumber ? (
                        <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                          {tx.receiptNumber}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="max-w-52">
                      <p className="truncate font-mono text-xs text-foreground">
                        {tx.pidx ?? tx.providerRef ?? "—"}
                      </p>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {tx.purchaseOrderId ?? tx.transactionUuid}
                      </p>
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold tabular-nums">
                      {formatMoney(fromMinorUnits(tx.amountPaisa), tx.currency)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1">
                        <StatusBadge status={tx.status} />
                        {tx.txStatus && tx.txStatus !== "COMPLETED" && tx.status === "PENDING" ? (
                          <Badge variant="secondary" className="text-[10px]">
                            {tx.txStatus}
                          </Badge>
                        ) : null}
                      </div>
                      {tx.failureReason ? (
                        <p className="mt-0.5 max-w-48 truncate text-[11px] text-destructive">
                          {tx.failureReason}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <DateText
                        value={tx.createdAt}
                        timezone={timezone}
                        dateFormat={dateFormat}
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {tx.method === "KHALTI" && tx.pidx ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            disabled={recheckingId === tx.id}
                            onClick={() => void handleRecheck(tx.id)}
                          >
                            {recheckingId === tx.id ? (
                              <Loader2 className="mr-1 size-3 animate-spin" />
                            ) : (
                              <RefreshCw className="mr-1 size-3" />
                            )}
                            Re-check status
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => setDetailTargetId(tx.id)}
                        >
                          <Eye className="mr-1 size-3" />
                          Details
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </TabsContent>

      {/* BANK VERIFICATION QUEUE TAB */}
      <TabsContent value="bank-queue" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <Select
            value={selectedStatus}
            onValueChange={(v) =>
              updateParams({ status: v, tab: "bank-queue" })
            }
          >
            <SelectTrigger className="h-9 w-52 text-xs">
              <SelectValue placeholder="Filter status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="SUBMITTED">Pending Verification</SelectItem>
              <SelectItem value="APPROVED">Approved (Paid)</SelectItem>
              <SelectItem value="REJECTED">Rejected</SelectItem>
              <SelectItem value="ALL">All Submissions</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {items.length === 0 ? (
          <EmptyState
            icon={CreditCard}
            title="No bank transfer proofs in this view"
            description="Submitted Nabil Bank and Global IME Bank deposit slips appear here for review."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-xs">
            <Table className="text-[13px]">
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead>Shipment</TableHead>
                  <TableHead>Bank & Reference</TableHead>
                  <TableHead>Depositor</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Deposit Date</TableHead>
                  <TableHead>Slip</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.proofId}>
                    <TableCell>
                      <Link
                        href={`/shipments/${item.shipmentId}`}
                        className="font-mono font-semibold text-[var(--brand-secondary)] hover:underline"
                      >
                        {item.trackingNumber}
                      </Link>
                      <p className="text-[11px] text-muted-foreground">
                        {item.senderName} → {item.receiverName}
                      </p>
                    </TableCell>
                    <TableCell>
                      <p className="font-medium">{item.bankLabel}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        Ref: {item.bankReferenceNo}
                      </p>
                    </TableCell>
                    <TableCell>{item.depositorName}</TableCell>
                    <TableCell className="text-right font-mono font-semibold tabular-nums">
                      {formatMoney(
                        fromMinorUnits(item.amountPaisa),
                        item.currency
                      )}
                    </TableCell>
                    <TableCell>
                      <DateText
                        value={item.depositDate}
                        timezone={timezone}
                        dateFormat={dateFormat}
                      />
                    </TableCell>
                    <TableCell>
                      <a
                        href={`/api/payments/proofs/${item.proofId}/slip`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-secondary)] hover:underline"
                      >
                        View slip
                        <ExternalLink className="size-3" />
                      </a>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={item.proofStatus} />
                      {item.reviewNote ? (
                        <p className="mt-0.5 max-w-44 truncate text-[11px] text-muted-foreground">
                          {item.reviewNote}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right">
                      {canVerify && item.proofStatus === "SUBMITTED" ? (
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            className="h-7 px-2.5 text-xs"
                            onClick={() => {
                              setReviewNote("");
                              setReviewTarget({ item, decision: "APPROVE" });
                            }}
                          >
                            <CheckCircle2 className="mr-1 size-3.5" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2.5 text-xs text-destructive hover:text-destructive"
                            onClick={() => {
                              setReviewNote("");
                              setReviewTarget({ item, decision: "REJECT" });
                            }}
                          >
                            <XCircle className="mr-1 size-3.5" />
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <Button
                          asChild
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs"
                        >
                          <Link href={`/pay/result/${item.transactionUuid}`}>
                            Receipt / Log
                          </Link>
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </TabsContent>

      {/* TRANSACTION DETAIL MODAL */}
      <Dialog
        open={Boolean(detailTarget)}
        onOpenChange={(open) => !open && setDetailTargetId(null)}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2 text-base">
              <span>Payment Transaction Details</span>
              {detailTarget ? <StatusBadge status={detailTarget.status} /> : null}
            </DialogTitle>
          </DialogHeader>
          {detailTarget ? (
            <div className="space-y-4 text-xs">
              <dl className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Tracking #</dt>
                  <dd className="font-mono font-semibold">
                    {detailTarget.trackingNumber}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Amount</dt>
                  <dd className="font-mono font-semibold">
                    {formatMoney(
                      fromMinorUnits(detailTarget.amountPaisa),
                      detailTarget.currency
                    )}{" "}
                    ({detailTarget.amountPaisa} paisa)
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">pidx</dt>
                  <dd className="font-mono break-all">
                    {detailTarget.pidx ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Purchase Order ID</dt>
                  <dd className="font-mono break-all">
                    {detailTarget.purchaseOrderId ?? detailTarget.id}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Khalti Transaction ID</dt>
                  <dd className="font-mono break-all">
                    {detailTarget.khaltiTransactionId ??
                      detailTarget.providerRef ??
                      "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    Khalti Status / Fee / Mobile
                  </dt>
                  <dd className="font-mono">
                    {detailTarget.txStatus ?? "—"} · Fee:{" "}
                    {detailTarget.fee ?? 0} · Mobile:{" "}
                    {detailTarget.payerMobile ?? "—"}
                  </dd>
                </div>
              </dl>

              {detailTarget.failureReason ? (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-destructive">
                  {detailTarget.failureReason}
                </div>
              ) : null}

              {detailTarget.rawLookupJson ? (
                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    Sanitized Lookup JSON
                  </p>
                  <pre className="max-h-40 overflow-auto rounded-md border border-border bg-muted/40 p-2 font-mono text-[11px]">
                    {JSON.stringify(detailTarget.rawLookupJson, null, 2)}
                  </pre>
                </div>
              ) : null}

              {detailTarget.events.length > 0 ? (
                <div className="space-y-1.5">
                  <p className="font-semibold text-foreground">Event Log</p>
                  <div className="divide-y divide-border rounded-md border border-border">
                    {detailTarget.events.map((ev) => (
                      <div key={ev.id} className="px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-medium">
                            {ev.eventType}
                          </span>
                          <span className="text-muted-foreground">
                            {new Date(ev.createdAt).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
          <DialogFooter className="gap-2">
            {detailTarget?.method === "KHALTI" && detailTarget.pidx ? (
              <Button
                type="button"
                variant="outline"
                disabled={recheckingId === detailTarget.id}
                onClick={() => void handleRecheck(detailTarget.id)}
              >
                {recheckingId === detailTarget.id ? (
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="mr-1.5 size-3.5" />
                )}
                Re-check status
              </Button>
            ) : null}
            {detailTarget ? (
              <Button asChild variant="secondary">
                <Link href={`/pay/result/${detailTarget.transactionUuid}`}>
                  Open Result / Receipt Page
                </Link>
              </Button>
            ) : null}
            <Button type="button" onClick={() => setDetailTargetId(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* BANK PROOF REVIEW DIALOG */}
      <Dialog
        open={Boolean(reviewTarget)}
        onOpenChange={(open) => !open && setReviewTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {reviewTarget?.decision === "APPROVE"
                ? "Approve Bank Transfer & Mark PAID"
                : "Reject Bank Transfer Proof"}
            </DialogTitle>
          </DialogHeader>
          {reviewTarget ? (
            <div className="space-y-3 py-2 text-xs">
              <div className="rounded-md border border-border bg-muted/30 p-3">
                <p>
                  Shipment:{" "}
                  <strong className="font-mono">
                    {reviewTarget.item.trackingNumber}
                  </strong>
                </p>
                <p>
                  Amount:{" "}
                  <strong className="font-mono">
                    {formatMoney(
                      fromMinorUnits(reviewTarget.item.amountPaisa),
                      reviewTarget.item.currency
                    )}
                  </strong>{" "}
                  via <strong>{reviewTarget.item.bankLabel}</strong> (Ref{" "}
                  <span className="font-mono">
                    {reviewTarget.item.bankReferenceNo}
                  </span>
                  )
                </p>
              </div>
              <FormField
                label={
                  reviewTarget.decision === "REJECT"
                    ? "Rejection Reason (shown to customer)"
                    : "Verification Note (optional)"
                }
                required={reviewTarget.decision === "REJECT"}
              >
                <Textarea
                  rows={3}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder={
                    reviewTarget.decision === "REJECT"
                      ? "Explain why the slip could not be verified..."
                      : "Optional internal verification note..."
                  }
                />
              </FormField>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewTarget(null)}>
              Cancel
            </Button>
            <Button
              variant={
                reviewTarget?.decision === "REJECT" ? "destructive" : "default"
              }
              disabled={submitting}
              onClick={() => void handleConfirmReview()}
            >
              {submitting ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : null}
              {reviewTarget?.decision === "APPROVE"
                ? "Confirm Approval (Mark PAID)"
                : "Confirm Rejection"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Tabs>
  );
}
