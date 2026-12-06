"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Loader2,
  Plus,
  Printer,
  Send,
  Trash2,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import type {
  getManifestById,
  listDispatchBoard,
} from "@/server/services/dispatch";
import {
  addManifestItemsAction,
  dispatchManifestAction,
  markManifestInTransitAction,
  receiveManifestAction,
  removeManifestItemAction,
} from "@/server/actions/dispatch";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText } from "@/components/app/money-date";
import { FormField } from "@/components/app/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type ManifestDetail = Awaited<ReturnType<typeof getManifestById>>;
type ReadyRow = Awaited<
  ReturnType<typeof listDispatchBoard>
>["readyShipments"][number];

export function ManifestDetailClient({
  manifest,
  readyShipments,
  canManage,
  currentUserName,
  weightUnit,
  timezone,
  dateFormat,
}: {
  manifest: ManifestDetail;
  readyShipments: ReadyRow[];
  canManage: boolean;
  currentUserName: string;
  weightUnit: string;
  timezone: string;
  dateFormat: string;
}) {
  const router = useRouter();
  const [dispatchOpen, setDispatchOpen] = React.useState(false);
  const [receiveOpen, setReceiveOpen] = React.useState(false);
  const [addOpen, setAddOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);

  // Add items state
  const [addSelected, setAddSelected] = React.useState<Set<string>>(new Set());

  // Dispatch state
  const [receivedByName, setReceivedByName] = React.useState(
    manifest.driverName ?? ""
  );
  const [dispatchRemarks, setDispatchRemarks] = React.useState("");
  const [awbInputs, setAwbInputs] = React.useState<Record<string, string>>({});

  // Receive state
  const [receiverStaffName, setReceiverStaffName] =
    React.useState(currentUserName);
  const [receiveRemarks, setReceiveRemarks] = React.useState("");
  const [receivedChecks, setReceivedChecks] = React.useState<
    Record<string, { received: boolean; remarks: string }>
  >(() => {
    const init: Record<string, { received: boolean; remarks: string }> = {};
    for (const it of manifest.items) {
      init[it.id] = { received: true, remarks: "" };
    }
    return init;
  });

  const handleAddItems = async () => {
    if (addSelected.size === 0) return;
    setPending(true);
    const res = await addManifestItemsAction({
      manifestId: manifest.id,
      shipmentIds: Array.from(addSelected),
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Shipments added to manifest");
    setAddSelected(new Set());
    setAddOpen(false);
    router.refresh();
  };

  const handleRemoveItem = async (shipmentId: string) => {
    const res = await removeManifestItemAction(manifest.id, shipmentId);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Removed from manifest");
    router.refresh();
  };

  const handleDispatch = async () => {
    setPending(true);
    const res = await dispatchManifestAction({
      manifestId: manifest.id,
      receivedByName,
      remarks: dispatchRemarks,
      awbs: Object.entries(awbInputs).map(([shipmentId, awbNumber]) => ({
        shipmentId,
        awbNumber,
      })),
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Manifest dispatched and handover recorded");
    setDispatchOpen(false);
    router.refresh();
  };

  const handleMarkInTransit = async () => {
    setPending(true);
    const res = await markManifestInTransitAction(manifest.id);
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Manifest marked in transit");
    router.refresh();
  };

  const handleReceive = async () => {
    setPending(true);
    const res = await receiveManifestAction({
      manifestId: manifest.id,
      receivedByName: receiverStaffName,
      remarks: receiveRemarks,
      items: manifest.items.map((it) => ({
        manifestItemId: it.id,
        received: receivedChecks[it.id]?.received ?? true,
        remarks: receivedChecks[it.id]?.remarks ?? "",
      })),
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Manifest received at hub");
    setReceiveOpen(false);
    router.refresh();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={manifest.manifestNumber}
        backHref="/dispatch"
        backLabel="Dispatch"
        badge={<StatusBadge status={manifest.status} />}
        description={`${manifest.type.replaceAll("_", " ")} · ${
          manifest.originBranchName
        } → ${
          manifest.destinationBranchName ?? manifest.courierPartnerName ?? "—"
        }`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`/print/manifests/${manifest.id}`} target="_blank">
                <Printer className="mr-1.5 size-3.5" />
                Print Manifest
              </Link>
            </Button>
            {canManage && manifest.status === "DRAFT" ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAddOpen(true)}
                >
                  <Plus className="mr-1.5 size-3.5" />
                  Add Shipments
                </Button>
                <Button
                  size="sm"
                  disabled={manifest.items.length === 0}
                  onClick={() => setDispatchOpen(true)}
                >
                  <Send className="mr-1.5 size-3.5" />
                  Dispatch & Handover
                </Button>
              </>
            ) : null}
            {canManage && manifest.status === "DISPATCHED" ? (
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={handleMarkInTransit}
              >
                <Truck className="mr-1.5 size-3.5" />
                Mark In Transit
              </Button>
            ) : null}
            {canManage &&
            manifest.type === "BRANCH_TRANSFER" &&
            ["DISPATCHED", "IN_TRANSIT"].includes(manifest.status) ? (
              <Button size="sm" onClick={() => setReceiveOpen(true)}>
                <CheckCircle2 className="mr-1.5 size-3.5" />
                Receive at Hub
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="shadow-xs lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Manifest Shipments ({manifest.items.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {manifest.items.length === 0 ? (
              <p className="p-8 text-center text-xs text-muted-foreground">
                No shipments attached yet. Click &quot;Add Shipments&quot; to
                select ready parcels.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table className="text-[13px]">
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead className="pl-4">Tracking #</TableHead>
                      <TableHead>Destination</TableHead>
                      <TableHead>Weight</TableHead>
                      {manifest.type === "PARTNER_HANDOVER" ? (
                        <TableHead>Partner AWB</TableHead>
                      ) : null}
                      <TableHead>Status</TableHead>
                      <TableHead className="pr-4 text-right">
                        {manifest.status === "DRAFT" ? "Remove" : "Receipt"}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {manifest.items.map((it) => (
                      <TableRow key={it.id}>
                        <TableCell className="pl-4">
                          <Link
                            href={`/shipments/${it.shipmentId}`}
                            className="font-mono font-semibold text-[var(--brand-secondary)] hover:underline"
                          >
                            {it.trackingNumber}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            {it.receiverName}
                          </p>
                        </TableCell>
                        <TableCell className="text-xs">
                          {it.destinationCity}, {it.destinationCountry}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {it.weight} {weightUnit} ({it.pieces} pcs)
                        </TableCell>
                        {manifest.type === "PARTNER_HANDOVER" ? (
                          <TableCell>
                            {manifest.status === "DRAFT" && canManage ? (
                              <Input
                                value={awbInputs[it.shipmentId] ?? ""}
                                onChange={(e) =>
                                  setAwbInputs((prev) => ({
                                    ...prev,
                                    [it.shipmentId]: e.target.value,
                                  }))
                                }
                                placeholder="Enter AWB..."
                                className="h-7 w-36 font-mono text-xs"
                              />
                            ) : (
                              <span className="font-mono text-xs">
                                {it.awbNumber ?? "—"}
                              </span>
                            )}
                          </TableCell>
                        ) : null}
                        <TableCell>
                          <StatusBadge status={it.currentStatus} />
                        </TableCell>
                        <TableCell className="pr-4 text-right">
                          {manifest.status === "DRAFT" && canManage ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 text-muted-foreground hover:text-destructive"
                              onClick={() => handleRemoveItem(it.shipmentId)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          ) : it.received === true ? (
                            <span className="text-xs font-medium text-emerald-600">
                              Received
                            </span>
                          ) : it.received === false ? (
                            <span className="text-xs font-medium text-destructive">
                              Missing ({it.remarks})
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              —
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="h-fit shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Transport & Handover Log
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="space-y-1 rounded border border-border bg-muted/30 p-3">
              <p>
                <span className="text-muted-foreground">Vehicle:</span>{" "}
                <strong>{manifest.vehicleNumber ?? "—"}</strong>
              </p>
              <p>
                <span className="text-muted-foreground">Driver:</span>{" "}
                <strong>{manifest.driverName ?? "—"}</strong>{" "}
                {manifest.driverPhone ? `(${manifest.driverPhone})` : ""}
              </p>
              {manifest.notes ? (
                <p className="pt-1 text-muted-foreground">{manifest.notes}</p>
              ) : null}
            </div>

            <div className="space-y-2 pt-1">
              <p className="font-semibold">Recorded Handovers</p>
              {manifest.handovers.length === 0 ? (
                <p className="text-muted-foreground">
                  No handover recorded yet.
                </p>
              ) : (
                manifest.handovers.map((h) => (
                  <div
                    key={h.id}
                    className="rounded border border-border p-2.5"
                  >
                    <p className="font-semibold">{h.type} HANDOVER</p>
                    <p className="text-muted-foreground">
                      Handed by {h.handedByName} → Received by{" "}
                      {h.receivedByName}
                    </p>
                    {h.remarks ? (
                      <p className="text-muted-foreground">{h.remarks}</p>
                    ) : null}
                    <p className="mt-1 text-[11px] text-muted-foreground/80">
                      <DateText
                        value={h.createdAt}
                        timezone={timezone}
                        dateFormat={dateFormat}
                        withTime
                      />
                    </p>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Add Shipments Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Ready Shipments</DialogTitle>
          </DialogHeader>
          <div className="max-h-80 divide-y divide-border overflow-y-auto py-2 text-xs">
            {readyShipments.length === 0 ? (
              <p className="py-6 text-center text-muted-foreground">
                No other READY FOR DISPATCH shipments available.
              </p>
            ) : (
              readyShipments.map((s) => (
                <label
                  key={s.id}
                  className="flex cursor-pointer items-center justify-between py-2"
                >
                  <div>
                    <p className="font-mono font-semibold">{s.trackingNumber}</p>
                    <p className="text-muted-foreground">
                      {s.receiverName} · {s.destinationCity} ({s.weight}{" "}
                      {weightUnit})
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={addSelected.has(s.id)}
                    onChange={() => {
                      const next = new Set(addSelected);
                      if (next.has(s.id)) next.delete(s.id);
                      else next.add(s.id);
                      setAddSelected(next);
                    }}
                    className="size-4 accent-primary"
                  />
                </label>
              ))
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleAddItems}
              disabled={pending || addSelected.size === 0}
            >
              Add ({addSelected.size})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dispatch Confirmation Dialog */}
      <Dialog open={dispatchOpen} onOpenChange={setDispatchOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Dispatch & Handover</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <FormField label="Driver / Partner Receiver Name" required>
              <Input
                value={receivedByName}
                onChange={(e) => setReceivedByName(e.target.value)}
                placeholder="Name of person accepting custody"
              />
            </FormField>
            <FormField label="Handover Remarks">
              <Textarea
                rows={2}
                value={dispatchRemarks}
                onChange={(e) => setDispatchRemarks(e.target.value)}
                placeholder="Seal number or dispatch remarks..."
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDispatchOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleDispatch}
              disabled={pending || receivedByName.trim().length < 2}
            >
              {pending ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              Dispatch {manifest.items.length} Shipments
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Receive Manifest Dialog */}
      <Dialog open={receiveOpen} onOpenChange={setReceiveOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Receive Manifest at Hub</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <FormField label="Receiving Hub Officer" required>
              <Input
                value={receiverStaffName}
                onChange={(e) => setReceiverStaffName(e.target.value)}
              />
            </FormField>
            <div className="max-h-64 space-y-2 overflow-y-auto rounded border border-border p-2.5 text-xs">
              {manifest.items.map((it) => {
                const state = receivedChecks[it.id] ?? {
                  received: true,
                  remarks: "",
                };
                return (
                  <div
                    key={it.id}
                    className="space-y-1.5 border-b border-border pb-2 last:border-b-0 last:pb-0"
                  >
                    <label className="flex items-center justify-between">
                      <span className="font-mono font-semibold">
                        {it.trackingNumber} — {it.receiverName}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={state.received}
                          onChange={(e) =>
                            setReceivedChecks((prev) => ({
                              ...prev,
                              [it.id]: {
                                ...state,
                                received: e.target.checked,
                              },
                            }))
                          }
                          className="size-4 accent-primary"
                        />
                        <span>Received</span>
                      </span>
                    </label>
                    {!state.received ? (
                      <Input
                        value={state.remarks}
                        onChange={(e) =>
                          setReceivedChecks((prev) => ({
                            ...prev,
                            [it.id]: { ...state, remarks: e.target.value },
                          }))
                        }
                        placeholder="Discrepancy / missing parcel note..."
                        className="h-7 text-xs"
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>
            <FormField label="General Receipt Remarks">
              <Input
                value={receiveRemarks}
                onChange={(e) => setReceiveRemarks(e.target.value)}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReceiveOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleReceive}
              disabled={pending || receiverStaffName.trim().length < 2}
            >
              {pending ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              Complete Hub Receipt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
