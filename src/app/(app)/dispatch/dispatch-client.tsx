"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileCheck2, Loader2, Plus, Printer, Truck } from "lucide-react";
import { toast } from "sonner";
import type { listDispatchBoard } from "@/server/services/dispatch";
import { createManifestAction } from "@/server/actions/dispatch";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText } from "@/components/app/money-date";
import { EmptyState } from "@/components/app/empty-state";
import { FormField } from "@/components/app/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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

type BoardData = Awaited<ReturnType<typeof listDispatchBoard>>;

export function DispatchClient({
  board,
  branches,
  partners,
  canManage,
  branchLocked,
  userBranchId,
  weightUnit,
  timezone,
  dateFormat,
}: {
  board: BoardData;
  branches: Array<{ id: string; name: string; code: string }>;
  partners: Array<{ id: string; name: string; code: string }>;
  canManage: boolean;
  branchLocked: boolean;
  userBranchId: string | null;
  weightUnit: string;
  timezone: string;
  dateFormat: string;
}) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [scopeFilter, setScopeFilter] = React.useState<string>("ALL");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const [manifestType, setManifestType] = React.useState<
    "BRANCH_TRANSFER" | "PARTNER_HANDOVER"
  >("BRANCH_TRANSFER");
  const [originBranchId, setOriginBranchId] = React.useState<string>(
    userBranchId || branches[0]?.id || ""
  );
  const [destinationBranchId, setDestinationBranchId] = React.useState<string>(
    branches.find((b) => b.id !== (userBranchId || branches[0]?.id))?.id ?? ""
  );
  const [courierPartnerId, setCourierPartnerId] = React.useState<string>(
    partners[0]?.id ?? ""
  );
  const [vehicleNumber, setVehicleNumber] = React.useState("");
  const [driverName, setDriverName] = React.useState("");
  const [driverPhone, setDriverPhone] = React.useState("");
  const [notes, setNotes] = React.useState("");

  const filteredReady = React.useMemo(() => {
    return board.readyShipments.filter((s) =>
      scopeFilter === "ALL" ? true : s.scope === scopeFilter
    );
  }, [board.readyShipments, scopeFilter]);

  const toggleSelect = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredReady.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredReady.map((s) => s.id)));
    }
  };

  const handleCreateManifest = async () => {
    setSaving(true);
    const res = await createManifestAction({
      type: manifestType,
      originBranchId,
      destinationBranchId:
        manifestType === "BRANCH_TRANSFER" ? destinationBranchId : null,
      courierPartnerId:
        manifestType === "PARTNER_HANDOVER" ? courierPartnerId : null,
      vehicleNumber,
      driverName,
      driverPhone,
      notes,
      shipmentIds: Array.from(selectedIds),
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(`Manifest ${res.data.manifestNumber} created`);
    setCreateOpen(false);
    setSelectedIds(new Set());
    router.push(`/dispatch/manifests/${res.data.id}`);
    router.refresh();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dispatch & Manifests"
        description="Group ready shipments into inter-branch linehaul transfers or external partner handovers."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1.5 size-4" />
              Create Manifest{" "}
              {selectedIds.size > 0 ? `(${selectedIds.size})` : ""}
            </Button>
          ) : null
        }
      />

      <Tabs defaultValue="ready" className="space-y-4">
        <TabsList>
          <TabsTrigger value="ready">
            Ready to Dispatch ({board.readyShipments.length})
          </TabsTrigger>
          <TabsTrigger value="manifests">
            Manifests ({board.manifests.length})
          </TabsTrigger>
          <TabsTrigger value="incoming">
            Incoming Transfers ({board.incomingManifests.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="ready" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Select value={scopeFilter} onValueChange={setScopeFilter}>
              <SelectTrigger className="h-9 w-44 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Scopes</SelectItem>
                <SelectItem value="DOMESTIC">Domestic</SelectItem>
                <SelectItem value="INTERNATIONAL">International</SelectItem>
              </SelectContent>
            </Select>

            {selectedIds.size > 0 && canManage ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                Bundle {selectedIds.size} Selected into Manifest
              </Button>
            ) : null}
          </div>

          {filteredReady.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No shipments ready for dispatch"
              description="Move booked or received shipments to READY FOR DISPATCH so they appear here."
            />
          ) : (
            <Card className="shadow-xs">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table className="text-[13px]">
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        {canManage ? (
                          <TableHead className="w-10 pl-4">
                            <input
                              type="checkbox"
                              checked={
                                filteredReady.length > 0 &&
                                selectedIds.size === filteredReady.length
                              }
                              onChange={toggleSelectAll}
                              className="size-4 accent-primary"
                            />
                          </TableHead>
                        ) : null}
                        <TableHead>Tracking #</TableHead>
                        <TableHead>Current Branch</TableHead>
                        <TableHead>Destination</TableHead>
                        <TableHead>Service</TableHead>
                        <TableHead className="pr-4 text-right">
                          Weight / Pcs
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredReady.map((s) => (
                        <TableRow key={s.id}>
                          {canManage ? (
                            <TableCell className="pl-4">
                              <input
                                type="checkbox"
                                checked={selectedIds.has(s.id)}
                                onChange={() => toggleSelect(s.id)}
                                className="size-4 accent-primary"
                              />
                            </TableCell>
                          ) : null}
                          <TableCell>
                            <Link
                              href={`/shipments/${s.id}`}
                              className="font-mono font-semibold text-[var(--brand-secondary)] hover:underline"
                            >
                              {s.trackingNumber}
                            </Link>
                            <p className="text-xs text-muted-foreground">
                              {s.receiverName}
                            </p>
                          </TableCell>
                          <TableCell className="text-xs">
                            {s.currentBranchName}
                          </TableCell>
                          <TableCell>
                            {s.destinationCity}, {s.destinationCountry}
                            {s.destinationBranchName ? (
                              <span className="block text-xs text-muted-foreground">
                                Hub: {s.destinationBranchName}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-xs">
                            {s.serviceTypeName} ({s.scope.toLowerCase()})
                          </TableCell>
                          <TableCell className="pr-4 text-right font-mono text-xs">
                            {s.weight} {weightUnit} · {s.pieces} pcs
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

        <TabsContent value="manifests">
          {board.manifests.length === 0 ? (
            <EmptyState
              icon={FileCheck2}
              title="No manifests yet"
              description="Create a manifest from ready shipments to record linehaul or partner handovers."
            />
          ) : (
            <Card className="shadow-xs">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table className="text-[13px]">
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead className="pl-4">Manifest #</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Route / Partner</TableHead>
                        <TableHead>Items</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="pr-4 text-right">
                          Actions
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {board.manifests.map((m) => (
                        <TableRow key={m.id}>
                          <TableCell className="pl-4">
                            <Link
                              href={`/dispatch/manifests/${m.id}`}
                              className="font-mono font-semibold text-[var(--brand-secondary)] hover:underline"
                            >
                              {m.manifestNumber}
                            </Link>
                            <p className="text-[11px] text-muted-foreground">
                              <DateText
                                value={m.createdAt}
                                timezone={timezone}
                                dateFormat={dateFormat}
                              />
                            </p>
                          </TableCell>
                          <TableCell className="text-xs">
                            {m.type.replaceAll("_", " ")}
                          </TableCell>
                          <TableCell className="text-xs">
                            {m.originBranchName} →{" "}
                            {m.destinationBranchName ??
                              m.courierPartnerName ??
                              "—"}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {m.itemCount}
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={m.status} />
                          </TableCell>
                          <TableCell className="pr-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                asChild
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs"
                              >
                                <Link
                                  href={`/print/manifests/${m.id}`}
                                  target="_blank"
                                >
                                  <Printer className="mr-1 size-3.5" />
                                  Print
                                </Link>
                              </Button>
                              <Button
                                asChild
                                variant="outline"
                                size="sm"
                                className="h-7 px-2.5 text-xs"
                              >
                                <Link href={`/dispatch/manifests/${m.id}`}>
                                  Open
                                </Link>
                              </Button>
                            </div>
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

        <TabsContent value="incoming">
          {board.incomingManifests.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No incoming manifests awaiting receipt"
              description="Dispatched inter-branch transfers destined to your hub appear here."
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {board.incomingManifests.map((m) => (
                <Card key={m.id} className="shadow-xs">
                  <CardContent className="flex items-center justify-between p-4 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold">
                          {m.manifestNumber}
                        </span>
                        <StatusBadge status={m.status} />
                      </div>
                      <p className="text-muted-foreground">
                        From {m.originBranchName} → {m.destinationBranchName} ·{" "}
                        {m.itemCount} shipments
                      </p>
                      {m.driverName ? (
                        <p className="text-muted-foreground">
                          Driver: {m.driverName}{" "}
                          {m.vehicleNumber ? `(${m.vehicleNumber})` : ""}
                        </p>
                      ) : null}
                    </div>
                    <Button asChild size="sm">
                      <Link href={`/dispatch/manifests/${m.id}`}>
                        Verify & Receive
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Create Manifest Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Dispatch Manifest</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 py-2 sm:grid-cols-2">
            <FormField label="Manifest Type" required>
              <Select
                value={manifestType}
                onValueChange={(v) =>
                  setManifestType(
                    v as "BRANCH_TRANSFER" | "PARTNER_HANDOVER"
                  )
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="BRANCH_TRANSFER">
                    Inter-Branch Transfer
                  </SelectItem>
                  <SelectItem value="PARTNER_HANDOVER">
                    Courier Partner Handover
                  </SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Origin Branch" required>
              <Select
                value={originBranchId}
                disabled={branchLocked}
                onValueChange={setOriginBranchId}
              >
                <SelectTrigger>
                  <SelectValue />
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

            {manifestType === "BRANCH_TRANSFER" ? (
              <FormField
                label="Destination Branch"
                required
                className="sm:col-span-2"
              >
                <Select
                  value={destinationBranchId}
                  onValueChange={setDestinationBranchId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose destination branch" />
                  </SelectTrigger>
                  <SelectContent>
                    {branches
                      .filter((b) => b.id !== originBranchId)
                      .map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.name} ({b.code})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </FormField>
            ) : (
              <FormField
                label="Courier Partner"
                required
                className="sm:col-span-2"
              >
                <Select
                  value={courierPartnerId}
                  onValueChange={setCourierPartnerId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose courier partner" />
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
            )}

            <FormField label="Vehicle / Flight #">
              <Input
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
                placeholder="e.g. BA-2-KHA-4821"
              />
            </FormField>

            <FormField label="Driver / Representative">
              <Input
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
              />
            </FormField>

            <FormField label="Driver Phone" className="sm:col-span-2">
              <Input
                value={driverPhone}
                onChange={(e) => setDriverPhone(e.target.value)}
              />
            </FormField>

            <FormField label="Manifest Notes" className="sm:col-span-2">
              <Textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateManifest} disabled={saving}>
              {saving ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              Create Manifest ({selectedIds.size} items)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
