"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Navigation,
  Phone,
  Play,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import type { getAgentAssignmentById } from "@/server/services/delivery";
import {
  completeDeliveryAction,
  failDeliveryAction,
  startDeliveryAction,
} from "@/server/actions/delivery";
import { StatusBadge } from "@/components/app/status-badge";
import { Money } from "@/components/app/money-date";
import { FormField } from "@/components/app/form-field";
import {
  FileUploader,
  type UploadedFileItem,
} from "@/components/app/file-uploader";
import { SignaturePad } from "@/components/app/signature-pad";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type AssignmentDetail = Awaited<ReturnType<typeof getAgentAssignmentById>>;

export function AgentDetailClient({
  assignment,
  weightUnit,
}: {
  assignment: AssignmentDetail;
  weightUnit: string;
}) {
  const router = useRouter();
  const [starting, setStarting] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  // POD fields
  const [recipientName, setRecipientName] = React.useState(
    assignment.shipment.receiverName
  );
  const [relationship, setRelationship] = React.useState("Self");
  const [collectedAmount, setCollectedAmount] = React.useState<string>(
    assignment.cashToCollect > 0 ? String(assignment.cashToCollect) : "0"
  );
  const [podPhotos, setPodPhotos] = React.useState<UploadedFileItem[]>([]);
  const [signatureFileId, setSignatureFileId] = React.useState<string | null>(
    null
  );
  const [podRemarks, setPodRemarks] = React.useState("");

  // Failed attempt fields
  const [failureReason, setFailureReason] = React.useState<
    | "RECIPIENT_UNAVAILABLE"
    | "WRONG_ADDRESS"
    | "REFUSED"
    | "PREMISES_CLOSED"
    | "PAYMENT_NOT_READY"
    | "OTHER"
  >("RECIPIENT_UNAVAILABLE");
  const [failRemarks, setFailRemarks] = React.useState("");

  const isOpen = ["ASSIGNED", "OUT_FOR_DELIVERY"].includes(assignment.status);

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${assignment.shipment.receiverAddress}, ${assignment.shipment.receiverCity}`
  )}`;

  const handleStart = async () => {
    setStarting(true);
    const res = await startDeliveryAction(assignment.id);
    setStarting(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Marked Out for Delivery");
    router.refresh();
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await completeDeliveryAction({
      assignmentId: assignment.id,
      recipientName,
      relationship,
      signatureFileId,
      photoFileIds: podPhotos.map((p) => p.id),
      collectedAmount: Number(collectedAmount) || 0,
      remarks: podRemarks,
    });
    setSubmitting(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Delivery completed and POD recorded");
    router.push("/agent");
    router.refresh();
  };

  const handleFail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await failDeliveryAction({
      assignmentId: assignment.id,
      failureReason,
      remarks: failRemarks,
    });
    setSubmitting(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Failed delivery attempt recorded");
    router.push("/agent");
    router.refresh();
  };

  return (
    <div className="space-y-4 pb-8">
      <Link
        href="/agent"
        className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Back to My Deliveries
      </Link>

      <Card className="shadow-xs">
        <CardContent className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-mono text-lg font-bold">
                {assignment.shipment.trackingNumber}
              </p>
              <p className="text-xs text-muted-foreground">
                {assignment.shipment.pieces} pcs · {assignment.shipment.weight}{" "}
                {weightUnit}
              </p>
            </div>
            <StatusBadge status={assignment.status} />
          </div>

          <div className="space-y-1 border-t border-border pt-3 text-sm">
            <p className="font-semibold">{assignment.shipment.receiverName}</p>
            <p className="text-xs text-muted-foreground">
              {assignment.shipment.receiverAddress},{" "}
              {assignment.shipment.receiverCity}
            </p>
            {assignment.shipment.specialInstructions ? (
              <p className="mt-1 rounded bg-muted/60 p-2 text-xs text-muted-foreground">
                Note: {assignment.shipment.specialInstructions}
              </p>
            ) : null}
          </div>

          {assignment.cashToCollect > 0 ? (
            <div className="flex items-center justify-between rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              <span>Collect Cash on Delivery</span>
              <Money
                amount={assignment.cashToCollect}
                currency={assignment.shipment.currency}
                className="text-base font-bold"
              />
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <Button asChild variant="outline" className="min-h-11 text-xs">
              <a href={`tel:${assignment.shipment.receiverPhone}`}>
                <Phone className="mr-1.5 size-4" />
                Call Receiver
              </a>
            </Button>
            <Button asChild variant="outline" className="min-h-11 text-xs">
              <a href={mapsUrl} target="_blank" rel="noreferrer">
                <Navigation className="mr-1.5 size-4" />
                Maps
              </a>
            </Button>
          </div>

          {assignment.status === "ASSIGNED" ? (
            <Button
              type="button"
              onClick={handleStart}
              disabled={starting}
              className="min-h-11 w-full"
            >
              {starting ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Play className="mr-2 size-4" />
              )}
              Start Delivery Run
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {isOpen ? (
        <Tabs defaultValue="delivered" className="space-y-3">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="delivered" className="min-h-11">
              <CheckCircle2 className="mr-1.5 size-4" />
              Delivered
            </TabsTrigger>
            <TabsTrigger value="failed" className="min-h-11">
              <XCircle className="mr-1.5 size-4" />
              Failed Attempt
            </TabsTrigger>
          </TabsList>

          <TabsContent value="delivered">
            <Card className="shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">
                  Proof of Delivery (POD)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleComplete} className="space-y-4">
                  <FormField label="Recipient Name" required>
                    <Input
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      className="min-h-11"
                      required
                    />
                  </FormField>

                  <FormField label="Relationship to Receiver">
                    <Input
                      value={relationship}
                      onChange={(e) => setRelationship(e.target.value)}
                      placeholder="Self, Receptionist, Family..."
                      className="min-h-11"
                    />
                  </FormField>

                  {assignment.cashToCollect > 0 ? (
                    <FormField
                      label={`Cash Collected (${assignment.shipment.currency})`}
                    >
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        max={assignment.cashToCollect}
                        value={collectedAmount}
                        onChange={(e) => setCollectedAmount(e.target.value)}
                        className="min-h-11 font-mono"
                      />
                    </FormField>
                  ) : null}

                  <FormField label="Proof Photographs">
                    <FileUploader
                      value={podPhotos}
                      onChange={setPodPhotos}
                      imagesOnly
                      captureEnvironment
                      label="Take / Upload Photo"
                    />
                  </FormField>

                  <FormField label="Recipient Signature">
                    <SignaturePad
                      uploadedFileId={signatureFileId}
                      onUploaded={setSignatureFileId}
                    />
                  </FormField>

                  <FormField label="Delivery Remarks">
                    <Textarea
                      rows={2}
                      value={podRemarks}
                      onChange={(e) => setPodRemarks(e.target.value)}
                      placeholder="Handed over at front gate..."
                    />
                  </FormField>

                  <Button
                    type="submit"
                    disabled={submitting || recipientName.trim().length < 2}
                    className="min-h-12 w-full text-sm font-semibold"
                  >
                    {submitting ? (
                      <Loader2 className="mr-2 size-4 animate-spin" />
                    ) : null}
                    Confirm Successful Delivery
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="failed">
            <Card className="shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">
                  Record Failed Delivery Attempt
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleFail} className="space-y-4">
                  <FormField label="Failure Reason" required>
                    <Select
                      value={failureReason}
                      onValueChange={(v) =>
                        setFailureReason(v as typeof failureReason)
                      }
                    >
                      <SelectTrigger className="min-h-11">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="RECIPIENT_UNAVAILABLE">
                          Recipient Unavailable
                        </SelectItem>
                        <SelectItem value="PREMISES_CLOSED">
                          Premises Closed
                        </SelectItem>
                        <SelectItem value="WRONG_ADDRESS">
                          Incorrect / Incomplete Address
                        </SelectItem>
                        <SelectItem value="PAYMENT_NOT_READY">
                          COD Payment Not Ready
                        </SelectItem>
                        <SelectItem value="REFUSED">
                          Refused by Recipient
                        </SelectItem>
                        <SelectItem value="OTHER">Other Reason</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormField>

                  <FormField label="Attempt Remarks" required>
                    <Textarea
                      rows={3}
                      value={failRemarks}
                      onChange={(e) => setFailRemarks(e.target.value)}
                      placeholder="Describe what happened at the address..."
                      required
                    />
                  </FormField>

                  <Button
                    type="submit"
                    variant="destructive"
                    disabled={submitting || failRemarks.trim().length < 2}
                    className="min-h-12 w-full text-sm font-semibold"
                  >
                    {submitting ? (
                      <Loader2 className="mr-2 size-4 animate-spin" />
                    ) : null}
                    Submit Failed Attempt
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      ) : assignment.proof ? (
        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Recorded Proof of Delivery
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <p>
              Received by <strong>{assignment.proof.recipientName}</strong>
            </p>
            {assignment.proof.remarks ? (
              <p className="text-muted-foreground">
                {assignment.proof.remarks}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
