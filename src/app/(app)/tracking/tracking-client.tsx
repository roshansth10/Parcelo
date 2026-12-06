"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, Search, XCircle } from "lucide-react";
import { toast } from "sonner";
import type { ShipmentStatus } from "@prisma/client";
import type { lookupInternalTracking } from "@/server/services/tracking";
import {
  bulkUpdateStatusAction,
  lookupTrackingAction,
} from "@/server/actions/tracking";
import { updateShipmentStatusAction } from "@/server/actions/shipments";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText } from "@/components/app/money-date";
import { FormField } from "@/components/app/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type LookupData = Awaited<ReturnType<typeof lookupInternalTracking>>;

interface TrackingClientProps {
  initialQuery: string;
  initialResult: LookupData | null;
  canUpdateStatus: boolean;
  bulkStatuses: Array<{ value: ShipmentStatus; label: string }>;
  timezone: string;
  dateFormat: string;
}

export function TrackingClient({
  initialQuery,
  initialResult,
  canUpdateStatus,
  bulkStatuses,
  timezone,
  dateFormat,
}: TrackingClientProps) {
  const [query, setQuery] = React.useState(initialQuery);
  const [result, setResult] = React.useState<LookupData | null>(initialResult);
  const [searching, setSearching] = React.useState(false);
  const [notFoundMsg, setNotFoundMsg] = React.useState<string | null>(
    initialQuery && !initialResult
      ? `No shipment found for "${initialQuery}"`
      : null
  );

  // Single update state
  const [nextStatus, setNextStatus] = React.useState<string>(
    initialResult?.availableNextStatuses[0]?.status ?? ""
  );
  const [location, setLocation] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [isPublic, setIsPublic] = React.useState(true);
  const [updatingSingle, setUpdatingSingle] = React.useState(false);

  // Bulk update state
  const [bulkText, setBulkText] = React.useState("");
  const [bulkStatus, setBulkStatus] = React.useState<string>(
    bulkStatuses[0]?.value ?? ""
  );
  const [bulkLocation, setBulkLocation] = React.useState("");
  const [bulkRemarks, setBulkRemarks] = React.useState("");
  const [bulkPublic, setBulkPublic] = React.useState(true);
  const [bulkRunning, setBulkRunning] = React.useState(false);
  const [bulkResults, setBulkResults] = React.useState<
    Array<{ trackingNumber: string; ok: boolean; error?: string }>
  >([]);

  const handleLookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    setSearching(true);
    setNotFoundMsg(null);
    const res = await lookupTrackingAction(trimmed);
    setSearching(false);

    if (!res.ok) {
      setResult(null);
      setNotFoundMsg(res.error);
      return;
    }
    setResult(res.data);
    setNextStatus(res.data.availableNextStatuses[0]?.status ?? "");
  };

  const handleSingleStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result || !nextStatus) return;

    setUpdatingSingle(true);
    const res = await updateShipmentStatusAction({
      shipmentId: result.id,
      toStatus: nextStatus as ShipmentStatus,
      location,
      remarks,
      isPublic,
    });
    setUpdatingSingle(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("Status updated");
    setRemarks("");
    const refreshed = await lookupTrackingAction(result.trackingNumber);
    if (refreshed.ok) {
      setResult(refreshed.data);
      setNextStatus(refreshed.data.availableNextStatuses[0]?.status ?? "");
    }
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = bulkText
      .split(/[\n,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.length === 0) {
      toast.error("Paste at least one tracking number");
      return;
    }
    if (!bulkStatus) return;

    setBulkRunning(true);
    const res = await bulkUpdateStatusAction({
      trackingNumbers: list,
      toStatus: bulkStatus as ShipmentStatus,
      location: bulkLocation,
      remarks: bulkRemarks,
      isPublic: bulkPublic,
    });
    setBulkRunning(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    setBulkResults(res.data);
    const okCount = res.data.filter((r) => r.ok).length;
    toast.success(`Updated ${okCount} of ${res.data.length} shipments`);
  };

  return (
    <Tabs defaultValue="single" className="space-y-4">
      <TabsList>
        <TabsTrigger value="single">Single Lookup</TabsTrigger>
        {canUpdateStatus && bulkStatuses.length > 0 ? (
          <TabsTrigger value="bulk">Bulk Status Update</TabsTrigger>
        ) : null}
      </TabsList>

      <TabsContent value="single" className="space-y-4">
        <Card className="shadow-xs">
          <CardContent className="p-4">
            <form
              onSubmit={handleLookup}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Enter tracking number (e.g. SWR2612000001)"
                  className="pl-9 font-mono"
                />
              </div>
              <Button type="submit" disabled={searching}>
                {searching ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : null}
                Track Shipment
              </Button>
            </form>
          </CardContent>
        </Card>

        {notFoundMsg ? (
          <div className="rounded-lg border border-border bg-card p-8 text-center text-[13px] text-muted-foreground">
            {notFoundMsg}
          </div>
        ) : null}

        {result ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <Card className="shadow-xs">
                <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-3">
                  <div>
                    <Link
                      href={`/shipments/${result.id}`}
                      className="font-mono text-lg font-bold text-[var(--brand-secondary)] hover:underline"
                    >
                      {result.trackingNumber}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {result.originCity}, {result.originCountry} →{" "}
                      {result.destinationCity}, {result.destinationCountry} ·{" "}
                      {result.serviceTypeName}
                    </p>
                  </div>
                  <StatusBadge
                    status={result.currentStatus}
                    label={result.statusLabel}
                  />
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-3 border-t border-border pt-3 text-xs sm:grid-cols-4">
                  <div>
                    <p className="text-muted-foreground">Sender</p>
                    <p className="font-medium">{result.senderName}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Receiver</p>
                    <p className="font-medium">{result.receiverName}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Current Hub</p>
                    <p className="font-medium">
                      {result.currentBranchName ?? "In Transit"}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Est. Delivery</p>
                    <DateText
                      value={result.estimatedDeliveryDate}
                      timezone={timezone}
                      dateFormat={dateFormat}
                    />
                  </div>
                </CardContent>
              </Card>

              <Card className="shadow-xs">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold">
                    Tracking Timeline
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ol className="space-y-4 border-l border-border pl-5">
                    {result.events.map((ev, idx) => (
                      <li key={ev.id} className="relative text-[13px]">
                        <span
                          className={
                            idx === 0
                              ? "absolute top-1 -left-[25px] size-2.5 rounded-full bg-primary"
                              : "absolute top-1.5 -left-[24px] size-2 rounded-full bg-muted-foreground/60"
                          }
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge
                            status={ev.status}
                            label={ev.statusLabel}
                          />
                          {!ev.isPublic ? (
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              Internal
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
                        <p className="mt-1 font-medium">{ev.location}</p>
                        {ev.remarks ? (
                          <p className="text-xs text-muted-foreground">
                            {ev.remarks}
                          </p>
                        ) : null}
                        <p className="text-[11px] text-muted-foreground/80">
                          By {ev.createdByName}
                        </p>
                      </li>
                    ))}
                  </ol>
                </CardContent>
              </Card>
            </div>

            {canUpdateStatus ? (
              <Card className="h-fit shadow-xs">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold">
                    Update Status
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {result.availableNextStatuses.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No further status transitions are available for your role
                      or this shipment&apos;s terminal state.
                    </p>
                  ) : (
                    <form
                      onSubmit={handleSingleStatusUpdate}
                      className="space-y-3"
                    >
                      <FormField label="Next Milestone" required>
                        <Select
                          value={nextStatus}
                          onValueChange={setNextStatus}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {result.availableNextStatuses.map((s) => (
                              <SelectItem key={s.status} value={s.status}>
                                {s.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </FormField>

                      <FormField label="Location (Optional)">
                        <Input
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                          placeholder="Defaults to your branch"
                        />
                      </FormField>

                      <FormField label="Remarks">
                        <Textarea
                          rows={2}
                          value={remarks}
                          onChange={(e) => setRemarks(e.target.value)}
                          placeholder="Scan or handling remarks"
                        />
                      </FormField>

                      <div className="flex items-center justify-between rounded border border-border p-2">
                        <span className="text-xs">Publicly visible</span>
                        <Switch
                          checked={isPublic}
                          onCheckedChange={setIsPublic}
                        />
                      </div>

                      <Button
                        type="submit"
                        className="w-full"
                        disabled={updatingSingle || !nextStatus}
                      >
                        {updatingSingle ? (
                          <Loader2 className="mr-1.5 size-4 animate-spin" />
                        ) : null}
                        Record Status Update
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>
            ) : null}
          </div>
        ) : null}
      </TabsContent>

      <TabsContent value="bulk" className="space-y-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">
                Batch Scan / Paste Tracking Numbers
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleBulkSubmit} className="space-y-3.5">
                <FormField
                  label="Tracking Numbers"
                  required
                  description="Separate by new lines or commas (up to 100 at once)"
                >
                  <Textarea
                    rows={6}
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    className="font-mono text-xs"
                    placeholder={"SWR2612000001\nSWR2612000002"}
                  />
                </FormField>

                <FormField label="Target Status" required>
                  <Select value={bulkStatus} onValueChange={setBulkStatus}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {bulkStatuses.map((s) => (
                        <SelectItem key={s.value} value={s.value}>
                          {s.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>

                <FormField label="Location (Optional)">
                  <Input
                    value={bulkLocation}
                    onChange={(e) => setBulkLocation(e.target.value)}
                    placeholder="Defaults to your branch"
                  />
                </FormField>

                <FormField label="Remarks">
                  <Input
                    value={bulkRemarks}
                    onChange={(e) => setBulkRemarks(e.target.value)}
                    placeholder="Batch scan note"
                  />
                </FormField>

                <div className="flex items-center justify-between rounded border border-border p-2">
                  <span className="text-xs">Show on public tracking</span>
                  <Switch
                    checked={bulkPublic}
                    onCheckedChange={setBulkPublic}
                  />
                </div>

                <Button type="submit" disabled={bulkRunning} className="w-full">
                  {bulkRunning ? (
                    <Loader2 className="mr-1.5 size-4 animate-spin" />
                  ) : null}
                  Apply Bulk Update
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">
                Batch Execution Results
              </CardTitle>
            </CardHeader>
            <CardContent>
              {bulkResults.length === 0 ? (
                <p className="py-12 text-center text-xs text-muted-foreground">
                  Results will appear here after running a batch update.
                </p>
              ) : (
                <ul className="max-h-96 divide-y divide-border overflow-y-auto text-xs">
                  {bulkResults.map((r, i) => (
                    <li
                      key={`${r.trackingNumber}-${i}`}
                      className="flex items-center justify-between gap-2 py-2"
                    >
                      <span className="font-mono font-semibold">
                        {r.trackingNumber}
                      </span>
                      {r.ok ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600">
                          <CheckCircle2 className="size-3.5" />
                          Updated
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-destructive">
                          <XCircle className="size-3.5" />
                          {r.error}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </TabsContent>
    </Tabs>
  );
}
