"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarClock, Edit, Loader2, PackagePlus, Search } from "lucide-react";
import { toast } from "sonner";
import type { PickupStatus } from "@prisma/client";
import type { listPickupRequests } from "@/server/services/pickups";
import { updatePickupRequestAction } from "@/server/actions/pickups";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText } from "@/components/app/money-date";
import { EmptyState } from "@/components/app/empty-state";
import { FormField } from "@/components/app/form-field";
import { Button } from "@/components/ui/button";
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

type PickupRow = Awaited<ReturnType<typeof listPickupRequests>>[number];

interface BookingsClientProps {
  requests: PickupRow[];
  staff: Array<{ id: string; name: string; role: string }>;
  canManage: boolean;
  canCreateShipment: boolean;
  weightUnit: string;
  timezone: string;
  dateFormat: string;
}

export function BookingsClient({
  requests,
  staff,
  canManage,
  canCreateShipment,
  weightUnit,
  timezone,
  dateFormat,
}: BookingsClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [q, setQ] = React.useState(searchParams.get("q") ?? "");
  const [editing, setEditing] = React.useState<PickupRow | null>(null);
  const [editStatus, setEditStatus] = React.useState<PickupStatus>("NEW");
  const [editAssignee, setEditAssignee] = React.useState<string>("");
  const [editNotes, setEditNotes] = React.useState<string>("");
  const [saving, setSaving] = React.useState(false);

  const pushFilter = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (!v || v === "ALL") next.delete(k);
      else next.set(k, v);
    }
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const openEdit = (row: PickupRow) => {
    setEditing(row);
    setEditStatus(row.status);
    setEditAssignee(row.assignedToId ?? "");
    setEditNotes(row.notes ?? "");
  };

  const handleSave = async () => {
    if (!editing) return;
    setSaving(true);
    const res = await updatePickupRequestAction({
      id: editing.id,
      status: editStatus,
      assignedToId: editAssignee || null,
      notes: editNotes,
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Pickup request updated");
    setEditing(null);
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            pushFilter({ q: q || null });
          }}
          className="relative w-full sm:w-72"
        >
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search request #, name, phone..."
            className="h-9 pl-8 text-xs"
          />
        </form>

        <Select
          value={searchParams.get("status") ?? "ALL"}
          onValueChange={(v) => pushFilter({ status: v })}
        >
          <SelectTrigger className="h-9 w-40 text-xs">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Statuses</SelectItem>
            <SelectItem value="NEW">New</SelectItem>
            <SelectItem value="CONFIRMED">Confirmed</SelectItem>
            <SelectItem value="COMPLETED">Completed</SelectItem>
            <SelectItem value="CANCELLED">Cancelled</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {requests.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No pickup requests"
          description="Customer pickup bookings submitted on your public portal appear here."
        />
      ) : (
        <>
          {/* Mobile cards */}
          <div className="grid grid-cols-1 gap-2.5 md:hidden">
            {requests.map((r) => (
              <div
                key={r.id}
                className="space-y-2 rounded-lg border border-border bg-card p-3.5 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-semibold">
                    {r.requestNumber}
                  </span>
                  <StatusBadge status={r.status} />
                </div>
                <div className="text-xs">
                  <p className="font-medium">
                    {r.name} · {r.phone}
                  </p>
                  <p className="text-muted-foreground">
                    Pickup: {r.pickupAddress}, {r.city} → {r.destinationCity} (
                    {r.destinationCountry})
                  </p>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  {canManage ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => openEdit(r)}
                    >
                      Manage
                    </Button>
                  ) : null}
                  {canCreateShipment &&
                  !r.shipmentId &&
                  r.status !== "CANCELLED" ? (
                    <Button asChild size="sm" className="h-7 text-xs">
                      <Link href={`/shipments/new?pickupId=${r.id}`}>
                        Book Shipment
                      </Link>
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-lg border border-border bg-card shadow-xs md:block">
            <Table className="text-[13px]">
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead>Request #</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Pickup Location</TableHead>
                  <TableHead>Destination</TableHead>
                  <TableHead>Parcel</TableHead>
                  <TableHead>Assigned</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {requests.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <p className="font-mono font-semibold">{r.requestNumber}</p>
                      <p className="text-[11px] text-muted-foreground">
                        <DateText
                          value={r.createdAt}
                          timezone={timezone}
                          dateFormat={dateFormat}
                        />
                      </p>
                    </TableCell>
                    <TableCell>
                      <p className="font-medium">{r.name}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {r.phone}
                      </p>
                    </TableCell>
                    <TableCell className="max-w-48">
                      <p className="truncate">{r.pickupAddress}</p>
                      <p className="text-xs text-muted-foreground">
                        {r.city} {r.timeWindow ? `· ${r.timeWindow}` : ""}
                      </p>
                    </TableCell>
                    <TableCell>
                      {r.destinationCity}, {r.destinationCountry}
                    </TableCell>
                    <TableCell className="max-w-40">
                      <p className="truncate">{r.parcelDescription}</p>
                      {r.approxWeight ? (
                        <p className="font-mono text-xs text-muted-foreground">
                          ~{r.approxWeight} {weightUnit}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-xs">
                      {r.assignedToName ?? "Unassigned"}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={r.status} />
                      {r.shipmentId && r.shipmentTrackingNumber ? (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/shipments/${r.shipmentId}`}
                            className="font-mono text-[11px] text-[var(--brand-secondary)] hover:underline"
                          >
                            {r.shipmentTrackingNumber}
                          </Link>
                          {r.shipmentPaymentStatus ? (
                            <StatusBadge
                              status={
                                r.shipmentPaymentStatus === "UNPAID" &&
                                r.shipmentOnlinePaymentStatus === "PENDING"
                                  ? "PENDING"
                                  : r.shipmentPaymentStatus
                              }
                            />
                          ) : null}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canManage ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => openEdit(r)}
                          >
                            <Edit className="mr-1 size-3" />
                            Manage
                          </Button>
                        ) : null}
                        {canCreateShipment &&
                        !r.shipmentId &&
                        r.status !== "CANCELLED" ? (
                          <Button
                            asChild
                            size="sm"
                            className="h-7 px-2 text-xs"
                          >
                            <Link href={`/shipments/new?pickupId=${r.id}`}>
                              <PackagePlus className="mr-1 size-3" />
                              Create Shipment
                            </Link>
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Manage Pickup {editing?.requestNumber}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5 py-2">
            <FormField label="Status">
              <Select
                value={editStatus}
                onValueChange={(v) => setEditStatus(v as PickupStatus)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NEW">New</SelectItem>
                  <SelectItem value="CONFIRMED">Confirmed</SelectItem>
                  <SelectItem value="COMPLETED">Completed</SelectItem>
                  <SelectItem value="CANCELLED">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Assigned Staff">
              <Select
                value={editAssignee || "NONE"}
                onValueChange={(v) => setEditAssignee(v === "NONE" ? "" : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Unassigned" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Unassigned</SelectItem>
                  {staff.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name} ({u.role.replaceAll("_", " ")})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Internal Notes">
              <Textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setEditing(null)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
