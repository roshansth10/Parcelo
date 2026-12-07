"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Loader2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import type { BankTransferProofStatus } from "@prisma/client";
import { reviewBankTransferAction } from "@/server/actions/payments";
import type { VerificationQueueItemDTO } from "@/server/services/payments";
import { formatMoney, fromMinorUnits } from "@/lib/money";
import { DateText } from "@/components/app/money-date";
import { EmptyState } from "@/components/app/empty-state";
import { FormField } from "@/components/app/form-field";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";

export function PaymentsQueueClient({
  items,
  selectedStatus,
  canVerify,
  timezone,
  dateFormat,
}: {
  items: VerificationQueueItemDTO[];
  selectedStatus: BankTransferProofStatus | "ALL";
  canVerify: boolean;
  timezone: string;
  dateFormat: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [reviewTarget, setReviewTarget] = React.useState<{
    item: VerificationQueueItemDTO;
    decision: "APPROVE" | "REJECT";
  } | null>(null);
  const [reviewNote, setReviewNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const handleStatusFilter = (nextStatus: string) => {
    const next = new URLSearchParams(searchParams.toString());
    next.set("status", nextStatus);
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Select value={selectedStatus} onValueChange={handleStatusFilter}>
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
    </div>
  );
}
