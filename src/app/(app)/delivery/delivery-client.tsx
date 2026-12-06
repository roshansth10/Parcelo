"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Ban,
  CheckCircle2,
  Loader2,
  MapPin,
  RefreshCw,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import type { listDeliveryBoard } from "@/server/services/delivery";
import {
  assignDeliveriesAction,
  cancelDeliveryAssignmentAction,
  reassignDeliveryAction,
} from "@/server/actions/delivery";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText, Money } from "@/components/app/money-date";
import { EmptyState } from "@/components/app/empty-state";
import { FormField } from "@/components/app/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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

type DeliveryBoard = Awaited<ReturnType<typeof listDeliveryBoard>>;

export function DeliveryClient({
  board,
  completedDate,
  canAssign,
  timezone,
  dateFormat,
}: {
  board: DeliveryBoard;
  completedDate: string;
  canAssign: boolean;
  timezone: string;
  dateFormat: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [selectedAgentId, setSelectedAgentId] = React.useState<string>(
    board.agents[0]?.id ?? ""
  );
  const [assigning, setAssigning] = React.useState(false);

  const [reassignTarget, setReassignTarget] = React.useState<{
    id: string;
    trackingNumber: string;
    currentAgentId: string;
  } | null>(null);
  const [newAgentId, setNewAgentId] = React.useState("");

  const [podModal, setPodModal] = React.useState<
    DeliveryBoard["completed"][number] | null
  >(null);

  const handleBulkAssign = async () => {
    if (selectedIds.size === 0 || !selectedAgentId) return;
    setAssigning(true);
    const res = await assignDeliveriesAction({
      shipmentIds: Array.from(selectedIds),
      agentId: selectedAgentId,
    });
    setAssigning(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Assigned ${selectedIds.size} shipments to agent`);
    setSelectedIds(new Set());
    router.refresh();
  };

  const handleReassign = async () => {
    if (!reassignTarget || !newAgentId) return;
    setAssigning(true);
    const res = await reassignDeliveryAction({
      assignmentId: reassignTarget.id,
      agentId: newAgentId,
    });
    setAssigning(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Delivery reassigned");
    setReassignTarget(null);
    router.refresh();
  };

  const handleCancelAssignment = async (assignmentId: string) => {
    const res = await cancelDeliveryAssignmentAction(assignmentId);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Assignment cancelled");
    router.refresh();
  };

  const updateCompletedDate = (val: string) => {
    const next = new URLSearchParams(searchParams.toString());
    if (!val) next.delete("completedDate");
    else next.set("completedDate", val);
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Delivery Operations"
        description="Assign arrived shipments to last-mile riders, monitor active runs, and inspect proofs of delivery."
      />

      {/* Agent Workload Today */}
      {board.agents.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {board.agents.map((ag) => (
            <Card key={ag.id} className="shadow-xs">
              <CardContent className="p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">
                    {ag.name}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {ag.branchName ?? "All"}
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-4 gap-1 text-center">
                  <div className="rounded bg-muted/50 py-1">
                    <p className="font-mono font-semibold">{ag.assigned}</p>
                    <p className="text-[10px] text-muted-foreground">Queued</p>
                  </div>
                  <div className="rounded bg-amber-50 py-1 dark:bg-amber-950/40">
                    <p className="font-mono font-semibold">
                      {ag.outForDelivery}
                    </p>
                    <p className="text-[10px] text-muted-foreground">Out</p>
                  </div>
                  <div className="rounded bg-emerald-50 py-1 dark:bg-emerald-950/40">
                    <p className="font-mono font-semibold">
                      {ag.deliveredToday}
                    </p>
                    <p className="text-[10px] text-muted-foreground">Done</p>
                  </div>
                  <div className="rounded bg-red-50 py-1 dark:bg-red-950/40">
                    <p className="font-mono font-semibold">{ag.failedToday}</p>
                    <p className="text-[10px] text-muted-foreground">Failed</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      <Tabs defaultValue="toAssign" className="space-y-4">
        <TabsList>
          <TabsTrigger value="toAssign">
            To Assign ({board.toAssign.length})
          </TabsTrigger>
          <TabsTrigger value="active">
            Active Runs ({board.active.length})
          </TabsTrigger>
          <TabsTrigger value="completed">
            Completed ({board.completed.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="toAssign" className="space-y-3">
          {canAssign && board.agents.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3">
              <Select
                value={selectedAgentId}
                onValueChange={setSelectedAgentId}
              >
                <SelectTrigger className="h-9 w-56 text-xs">
                  <SelectValue placeholder="Choose delivery agent" />
                </SelectTrigger>
                <SelectContent>
                  {board.agents.map((ag) => (
                    <SelectItem key={ag.id} value={ag.id}>
                      {ag.name} ({ag.branchName ?? "All"})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                disabled={
                  assigning || selectedIds.size === 0 || !selectedAgentId
                }
                onClick={handleBulkAssign}
              >
                {assigning ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : (
                  <UserCheck className="mr-1.5 size-4" />
                )}
                Assign Selected ({selectedIds.size})
              </Button>
            </div>
          ) : null}

          {board.toAssign.length === 0 ? (
            <EmptyState
              icon={MapPin}
              title="No shipments awaiting assignment"
              description="Shipments in ARRIVED AT HUB or DELIVERY FAILED status appear here."
            />
          ) : (
            <Card className="shadow-xs">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table className="text-[13px]">
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        {canAssign ? (
                          <TableHead className="w-10 pl-4">
                            <input
                              type="checkbox"
                              checked={
                                board.toAssign.length > 0 &&
                                selectedIds.size === board.toAssign.length
                              }
                              onChange={() => {
                                if (selectedIds.size === board.toAssign.length) {
                                  setSelectedIds(new Set());
                                } else {
                                  setSelectedIds(
                                    new Set(board.toAssign.map((s) => s.id))
                                  );
                                }
                              }}
                              className="size-4 accent-primary"
                            />
                          </TableHead>
                        ) : null}
                        <TableHead>Tracking #</TableHead>
                        <TableHead>Receiver & Address</TableHead>
                        <TableHead>Hub</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="pr-4 text-right">
                          COD Balance
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {board.toAssign.map((s) => {
                        const cod = Math.max(0, s.totalAmount - s.amountPaid);
                        return (
                          <TableRow key={s.id}>
                            {canAssign ? (
                              <TableCell className="pl-4">
                                <input
                                  type="checkbox"
                                  checked={selectedIds.has(s.id)}
                                  onChange={() => {
                                    const next = new Set(selectedIds);
                                    if (next.has(s.id)) next.delete(s.id);
                                    else next.add(s.id);
                                    setSelectedIds(next);
                                  }}
                                  className="size-4 accent-primary"
                                />
                              </TableCell>
                            ) : null}
                            <TableCell className="font-mono font-semibold">
                              <Link
                                href={`/shipments/${s.id}`}
                                className="text-[var(--brand-secondary)] hover:underline"
                              >
                                {s.trackingNumber}
                              </Link>
                            </TableCell>
                            <TableCell>
                              <p className="font-medium">
                                {s.receiverName} ({s.receiverPhone})
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {s.receiverAddress}, {s.receiverCity}
                              </p>
                            </TableCell>
                            <TableCell className="text-xs">
                              {s.branchName}
                            </TableCell>
                            <TableCell>
                              <StatusBadge status={s.currentStatus} />
                            </TableCell>
                            <TableCell className="pr-4 text-right">
                              <Money amount={cod} currency={s.currency} />
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="active">
          {board.active.length === 0 ? (
            <EmptyState
              icon={MapPin}
              title="No active delivery assignments"
              description="Assign parcels from the queue to start last-mile runs."
            />
          ) : (
            <Card className="shadow-xs">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table className="text-[13px]">
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead className="pl-4">Tracking #</TableHead>
                        <TableHead>Receiver</TableHead>
                        <TableHead>Delivery Agent</TableHead>
                        <TableHead>Status</TableHead>
                        {canAssign ? (
                          <TableHead className="pr-4 text-right">
                            Actions
                          </TableHead>
                        ) : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {board.active.map((a) => (
                        <TableRow key={a.id}>
                          <TableCell className="pl-4 font-mono font-semibold">
                            <Link
                              href={`/shipments/${a.shipment.id}`}
                              className="text-[var(--brand-secondary)] hover:underline"
                            >
                              {a.shipment.trackingNumber}
                            </Link>
                          </TableCell>
                          <TableCell>
                            <p className="font-medium">
                              {a.shipment.receiverName}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {a.shipment.receiverAddress},{" "}
                              {a.shipment.receiverCity}
                            </p>
                          </TableCell>
                          <TableCell>
                            <p className="font-medium">{a.agentName}</p>
                            <p className="font-mono text-xs text-muted-foreground">
                              {a.agentPhone}
                            </p>
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={a.status} />
                          </TableCell>
                          {canAssign ? (
                            <TableCell className="pr-4 text-right">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => {
                                    setReassignTarget({
                                      id: a.id,
                                      trackingNumber: a.shipment.trackingNumber,
                                      currentAgentId: a.agentId,
                                    });
                                    setNewAgentId(a.agentId);
                                  }}
                                >
                                  <RefreshCw className="mr-1 size-3" />
                                  Reassign
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                                  onClick={() => handleCancelAssignment(a.id)}
                                >
                                  <Ban className="mr-1 size-3" />
                                  Cancel
                                </Button>
                              </div>
                            </TableCell>
                          ) : null}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="completed" className="space-y-3">
          <div className="flex items-center gap-2">
            <Input
              type="date"
              value={completedDate}
              onChange={(e) => updateCompletedDate(e.target.value)}
              className="h-9 w-40 text-xs"
            />
            {completedDate ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-9 text-xs"
                onClick={() => updateCompletedDate("")}
              >
                All Dates
              </Button>
            ) : null}
          </div>

          {board.completed.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="No completed deliveries found"
              description="Completed runs with proofs of delivery appear here."
            />
          ) : (
            <Card className="shadow-xs">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table className="text-[13px]">
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead className="pl-4">Tracking #</TableHead>
                        <TableHead>Receiver</TableHead>
                        <TableHead>Agent</TableHead>
                        <TableHead>Completed</TableHead>
                        <TableHead className="pr-4 text-right">POD</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {board.completed.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="pl-4 font-mono font-semibold">
                            <Link
                              href={`/shipments/${c.shipment.id}`}
                              className="text-[var(--brand-secondary)] hover:underline"
                            >
                              {c.shipment.trackingNumber}
                            </Link>
                          </TableCell>
                          <TableCell>{c.shipment.receiverName}</TableCell>
                          <TableCell>{c.agentName}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            <DateText
                              value={c.completedAt}
                              timezone={timezone}
                              dateFormat={dateFormat}
                              withTime
                            />
                          </TableCell>
                          <TableCell className="pr-4 text-right">
                            {c.proof ? (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 px-2.5 text-xs"
                                onClick={() => setPodModal(c)}
                              >
                                View POD
                              </Button>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Reassign Dialog */}
      <Dialog
        open={Boolean(reassignTarget)}
        onOpenChange={(o) => !o && setReassignTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Reassign {reassignTarget?.trackingNumber}
            </DialogTitle>
          </DialogHeader>
          <div className="py-2">
            <FormField label="New Delivery Agent" required>
              <Select value={newAgentId} onValueChange={setNewAgentId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {board.agents.map((ag) => (
                    <SelectItem key={ag.id} value={ag.id}>
                      {ag.name} ({ag.branchName ?? "All"})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReassignTarget(null)}>
              Cancel
            </Button>
            <Button onClick={handleReassign} disabled={assigning}>
              Reassign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* POD Modal */}
      <Dialog open={Boolean(podModal)} onOpenChange={(o) => !o && setPodModal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Proof of Delivery — {podModal?.shipment.trackingNumber}
            </DialogTitle>
          </DialogHeader>
          {podModal?.proof ? (
            <div className="space-y-3 py-2 text-xs">
              <p>
                <span className="text-muted-foreground">Received by:</span>{" "}
                <strong>{podModal.proof.recipientName}</strong>{" "}
                {podModal.proof.relationship
                  ? `(${podModal.proof.relationship})`
                  : ""}
              </p>
              {podModal.proof.collectedAmount ? (
                <p>
                  <span className="text-muted-foreground">Cash collected:</span>{" "}
                  <Money
                    amount={podModal.proof.collectedAmount}
                    currency={podModal.shipment.currency}
                    className="font-semibold"
                  />
                </p>
              ) : null}
              {podModal.proof.remarks ? (
                <p className="text-muted-foreground">
                  {podModal.proof.remarks}
                </p>
              ) : null}
              {podModal.proof.signatureFileId ? (
                <div className="rounded border border-border bg-white p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/files/${podModal.proof.signatureFileId}`}
                    alt="Signature"
                    className="h-24 w-full object-contain"
                  />
                </div>
              ) : null}
              {podModal.proof.photoFileIds.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {podModal.proof.photoFileIds.map((fid) => (
                    <a
                      key={fid}
                      href={`/api/files/${fid}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/files/${fid}`}
                        alt="POD"
                        className="size-24 rounded border border-border object-cover"
                      />
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
