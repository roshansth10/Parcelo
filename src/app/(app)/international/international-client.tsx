"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Globe } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { Money } from "@/components/app/money-date";
import { EmptyState } from "@/components/app/empty-state";
import { COUNTRIES } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ShipmentListItemDTO } from "@/server/services/shipments";

export function InternationalClient({
  result,
  partners,
  statusOptions,
  weightUnit,
}: {
  result: {
    items: ShipmentListItemDTO[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
  partners: Array<{ id: string; name: string; code: string }>;
  statusOptions: Array<{ value: string; label: string }>;
  weightUnit: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const updateFilter = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (!v || v === "ALL") next.delete(k);
      else next.set(k, v);
    }
    next.set("page", "1");
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const missingAwbActive = searchParams.get("missingAwb") === "1";

  const columns: DataTableColumn<ShipmentListItemDTO>[] = [
    {
      key: "trackingNumber",
      header: "Tracking #",
      cell: (row) => (
        <div>
          <Link
            href={`/shipments/${row.id}`}
            className="font-mono font-semibold text-[var(--brand-secondary)] hover:underline"
          >
            {row.trackingNumber}
          </Link>
          <p className="text-[11px] text-muted-foreground">
            {row.serviceTypeName}
          </p>
        </div>
      ),
    },
    {
      key: "destination",
      header: "Destination",
      cell: (row) => (
        <div>
          <p className="font-medium">
            {row.destinationCity}, {row.destinationCountry}
          </p>
          <p className="text-[11px] text-muted-foreground">
            Receiver: {row.receiverName}
          </p>
        </div>
      ),
    },
    {
      key: "partner",
      header: "Courier Partner",
      cell: (row) => (
        <span className="text-xs font-medium">
          {row.courierPartnerName ?? "Unassigned"}
        </span>
      ),
    },
    {
      key: "awb",
      header: "Partner AWB",
      cell: (row) =>
        row.awbNumber ? (
          <span className="font-mono text-xs">{row.awbNumber}</span>
        ) : (
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            Missing AWB
          </span>
        ),
    },
    {
      key: "customs",
      header: "Customs",
      cell: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.customsPurpose ?? "Not declared"}
        </span>
      ),
    },
    {
      key: "weight",
      header: "Weight",
      className: "text-right",
      cell: (row) => (
        <span className="font-mono tabular-nums">
          {row.weight} {weightUnit}
        </span>
      ),
    },
    {
      key: "totalAmount",
      header: "Charge",
      className: "text-right",
      cell: (row) => <Money amount={row.totalAmount} currency={row.currency} />,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <StatusBadge status={row.currentStatus} label={row.statusLabel} />
      ),
    },
  ];

  return (
    <DataTable
      columns={columns}
      data={result.items}
      getRowKey={(r) => r.id}
      total={result.total}
      page={result.page}
      pageSize={result.pageSize}
      totalPages={result.totalPages}
      searchPlaceholder="Search tracking #, receiver, city..."
      filtersSlot={
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={searchParams.get("destination") ?? "ALL"}
            onValueChange={(v) => updateFilter({ destination: v })}
          >
            <SelectTrigger className="h-9 w-40 text-xs">
              <SelectValue placeholder="Country" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Countries</SelectItem>
              {COUNTRIES.map((c) => (
                <SelectItem key={c.code} value={c.code}>
                  {c.name} ({c.code})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={searchParams.get("partnerId") ?? "ALL"}
            onValueChange={(v) => updateFilter({ partnerId: v })}
          >
            <SelectTrigger className="h-9 w-44 text-xs">
              <SelectValue placeholder="Partner" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Partners</SelectItem>
              {partners.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={searchParams.get("status") ?? "ALL"}
            onValueChange={(v) => updateFilter({ status: v })}
          >
            <SelectTrigger className="h-9 w-40 text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Statuses</SelectItem>
              {statusOptions.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant={missingAwbActive ? "default" : "outline"}
            size="sm"
            className="h-9 text-xs"
            onClick={() =>
              updateFilter({ missingAwb: missingAwbActive ? null : "1" })
            }
          >
            Missing AWB Only
          </Button>
        </div>
      }
      emptySlot={
        <EmptyState
          icon={Globe}
          title="No international shipments"
          description="No cross-border shipments match your current filters."
        />
      }
      renderMobileCard={(row) => (
        <div className="space-y-2 rounded-lg border border-border bg-card p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <Link
              href={`/shipments/${row.id}`}
              className="font-mono text-sm font-semibold text-[var(--brand-secondary)] hover:underline"
            >
              {row.trackingNumber}
            </Link>
            <StatusBadge status={row.currentStatus} label={row.statusLabel} />
          </div>
          <p className="text-xs text-muted-foreground">
            → {row.destinationCity}, {row.destinationCountry} ·{" "}
            {row.courierPartnerName ?? "No partner"}
          </p>
          <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
            <span className="font-mono">
              AWB: {row.awbNumber ?? "Missing"}
            </span>
            <Money amount={row.totalAmount} currency={row.currency} />
          </div>
        </div>
      )}
    />
  );
}
