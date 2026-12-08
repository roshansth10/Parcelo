"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  CreditCard,
  Download,
  Eye,
  FileSpreadsheet,
  Package,
  Printer,
  Tag,
  X,
} from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText, Money } from "@/components/app/money-date";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ShipmentListItemDTO } from "@/server/services/shipments";

interface ShipmentsTableProps {
  result: {
    items: ShipmentListItemDTO[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
  branches: Array<{ id: string; name: string; code: string }>;
  statusOptions: Array<{ value: string; label: string }>;
  weightUnit: string;
  timezone: string;
  dateFormat: string;
  canExport: boolean;
}

export function ShipmentsTable({
  result,
  branches,
  statusOptions,
  weightUnit,
  timezone,
  dateFormat,
  canExport,
}: ShipmentsTableProps) {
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

  const hasActiveFilters =
    searchParams.has("status") ||
    searchParams.has("scope") ||
    searchParams.has("paymentStatus") ||
    searchParams.has("branchId") ||
    searchParams.has("destination") ||
    searchParams.has("dateFrom") ||
    searchParams.has("dateTo");

  const exportQuery = searchParams.toString();

  const columns: DataTableColumn<ShipmentListItemDTO>[] = [
    {
      key: "trackingNumber",
      header: "Tracking #",
      sortKey: "trackingNumber",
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
      key: "createdAt",
      header: "Booked",
      sortKey: "createdAt",
      cell: (row) => (
        <DateText
          value={row.createdAt}
          timezone={timezone}
          dateFormat={dateFormat}
        />
      ),
    },
    {
      key: "sender",
      header: "Sender",
      sortKey: "senderName",
      cell: (row) => (
        <div className="max-w-36">
          <p className="truncate font-medium">{row.senderName}</p>
          <p className="truncate font-mono text-[11px] text-muted-foreground">
            {row.senderPhone}
          </p>
        </div>
      ),
    },
    {
      key: "receiver",
      header: "Receiver",
      sortKey: "receiverName",
      cell: (row) => (
        <div className="max-w-36">
          <p className="truncate font-medium">{row.receiverName}</p>
          <p className="truncate font-mono text-[11px] text-muted-foreground">
            {row.receiverPhone}
          </p>
        </div>
      ),
    },
    {
      key: "route",
      header: "Origin → Destination",
      sortKey: "destinationCity",
      cell: (row) => (
        <div>
          <p className="font-medium">
            {row.originCity} → {row.destinationCity}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {row.scope === "INTERNATIONAL"
              ? `Intl (${row.destinationCountry})`
              : "Domestic"}{" "}
            · {row.contentType.toLowerCase()}
          </p>
        </div>
      ),
    },
    {
      key: "weight",
      header: "Weight",
      sortKey: "weight",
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
      sortKey: "totalAmount",
      className: "text-right",
      cell: (row) => <Money amount={row.totalAmount} currency={row.currency} />,
    },
    {
      key: "paymentStatus",
      header: "Payment",
      sortKey: "paymentStatus",
      cell: (row) => (
        <StatusBadge
          status={
            row.paymentStatus === "UNPAID" &&
            row.onlinePaymentStatus === "PENDING"
              ? "PENDING"
              : row.paymentStatus
          }
        />
      ),
    },
    {
      key: "currentStatus",
      header: "Status",
      sortKey: "currentStatus",
      cell: (row) => {
        if (
          row.bookingConfirmation !== "CONFIRMED" &&
          row.currentStatus !== "CANCELLED"
        ) {
          return <StatusBadge status={row.bookingConfirmation} />;
        }
        return (
          <StatusBadge status={row.currentStatus} label={row.statusLabel} />
        );
      },
    },
    {
      key: "branch",
      header: "Branch",
      cell: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.currentBranchName ?? row.originBranchName}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      cell: (row) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs">
              Actions
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {row.bookingConfirmation === "PENDING_PAYMENT" &&
            row.currentStatus !== "CANCELLED" ? (
              <DropdownMenuItem asChild>
                <Link
                  href={`/shipments/${row.id}#payment-checkout`}
                  className="font-medium text-[#5C2D91] focus:text-[#5C2D91] dark:text-[#D8B4FE]"
                >
                  <CreditCard className="mr-2 size-3.5" />
                  Continue payment
                </Link>
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem asChild>
              <Link href={`/shipments/${row.id}`}>
                <Eye className="mr-2 size-3.5" />
                View details
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link
                href={`/print/shipments/${row.id}/receipt`}
                target="_blank"
              >
                <Printer className="mr-2 size-3.5" />
                Print receipt
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`/print/shipments/${row.id}/label`} target="_blank">
                <Tag className="mr-2 size-3.5" />
                Print 4×6 label
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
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
      searchPlaceholder="Search tracking #, sender, receiver, phone..."
      filtersSlot={
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={searchParams.get("status") ?? "ALL"}
            onValueChange={(v) => updateFilter({ status: v })}
          >
            <SelectTrigger className="h-9 w-40 text-[12px]">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Statuses</SelectItem>
              {statusOptions.map((st) => (
                <SelectItem key={st.value} value={st.value}>
                  {st.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={searchParams.get("scope") ?? "ALL"}
            onValueChange={(v) => updateFilter({ scope: v })}
          >
            <SelectTrigger className="h-9 w-34 text-[12px]">
              <SelectValue placeholder="Scope" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Scopes</SelectItem>
              <SelectItem value="DOMESTIC">Domestic</SelectItem>
              <SelectItem value="INTERNATIONAL">International</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={searchParams.get("paymentStatus") ?? "ALL"}
            onValueChange={(v) => updateFilter({ paymentStatus: v })}
          >
            <SelectTrigger className="h-9 w-32 text-[12px]">
              <SelectValue placeholder="Payment" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Payments</SelectItem>
              <SelectItem value="PAID">Paid</SelectItem>
              <SelectItem value="PARTIAL">Partial</SelectItem>
              <SelectItem value="UNPAID">Unpaid</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={searchParams.get("branchId") ?? "ALL"}
            onValueChange={(v) => updateFilter({ branchId: v })}
          >
            <SelectTrigger className="h-9 w-38 text-[12px]">
              <SelectValue placeholder="Branch" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Branches</SelectItem>
              {branches.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input
            type="date"
            aria-label="Date from"
            value={searchParams.get("dateFrom") ?? ""}
            onChange={(e) => updateFilter({ dateFrom: e.target.value || null })}
            className="h-9 w-34 text-[12px]"
          />
          <Input
            type="date"
            aria-label="Date to"
            value={searchParams.get("dateTo") ?? ""}
            onChange={(e) => updateFilter({ dateTo: e.target.value || null })}
            className="h-9 w-34 text-[12px]"
          />

          {hasActiveFilters ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-9 px-2.5 text-xs"
              onClick={() =>
                updateFilter({
                  status: null,
                  scope: null,
                  paymentStatus: null,
                  branchId: null,
                  destination: null,
                  dateFrom: null,
                  dateTo: null,
                })
              }
            >
              <X className="mr-1 size-3.5" />
              Reset
            </Button>
          ) : null}
        </div>
      }
      actionsSlot={
        canExport ? (
          <div className="flex items-center gap-1.5">
            <Button asChild variant="outline" size="sm" className="h-9 text-xs">
              <a
                href={`/api/export/shipments?${exportQuery}${
                  exportQuery ? "&" : ""
                }format=csv`}
              >
                <Download className="mr-1.5 size-3.5" />
                CSV
              </a>
            </Button>
            <Button asChild variant="outline" size="sm" className="h-9 text-xs">
              <a
                href={`/api/export/shipments?${exportQuery}${
                  exportQuery ? "&" : ""
                }format=xlsx`}
              >
                <FileSpreadsheet className="mr-1.5 size-3.5" />
                Excel
              </a>
            </Button>
          </div>
        ) : null
      }
      emptySlot={
        <EmptyState
          icon={Package}
          title="No shipments found"
          description="Adjust your search or filters, or create a new shipment booking."
        />
      }
      renderMobileCard={(row) => (
        <div className="rounded-lg border border-border bg-card p-3.5 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <Link
                href={`/shipments/${row.id}`}
                className="font-mono text-sm font-semibold text-[var(--brand-secondary)] hover:underline"
              >
                {row.trackingNumber}
              </Link>
              <p className="text-[12px] text-muted-foreground">
                {row.originCity} → {row.destinationCity} ({row.destinationCountry})
              </p>
            </div>
            {row.bookingConfirmation !== "CONFIRMED" &&
            row.currentStatus !== "CANCELLED" ? (
              <StatusBadge status={row.bookingConfirmation} />
            ) : (
              <StatusBadge status={row.currentStatus} label={row.statusLabel} />
            )}
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-border pt-2.5 text-[12px]">
            <div>
              <p className="text-muted-foreground">Sender</p>
              <p className="truncate font-medium">{row.senderName}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Receiver</p>
              <p className="truncate font-medium">{row.receiverName}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Weight / Charge</p>
              <p className="font-mono font-medium tabular-nums">
                {row.weight} {weightUnit} ·{" "}
                <Money amount={row.totalAmount} currency={row.currency} />
              </p>
            </div>
            <div className="flex flex-wrap items-end justify-end gap-1.5">
              <StatusBadge status={row.paymentStatus} />
              {row.bookingConfirmation === "PENDING_PAYMENT" &&
              row.currentStatus !== "CANCELLED" ? (
                <Button
                  asChild
                  size="sm"
                  className="h-7 bg-[#5C2D91] px-2.5 text-xs text-white hover:bg-[#4A2277]"
                >
                  <Link href={`/shipments/${row.id}#payment-checkout`}>
                    Continue payment
                  </Link>
                </Button>
              ) : (
                <Button asChild variant="outline" size="sm" className="h-7 px-2 text-xs">
                  <Link href={`/shipments/${row.id}`}>Open</Link>
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    />
  );
}
