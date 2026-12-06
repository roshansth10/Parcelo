"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  sortKey?: string;
  className?: string;
  cell: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  getRowKey: (row: T) => string;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  searchPlaceholder?: string;
  filtersSlot?: React.ReactNode;
  actionsSlot?: React.ReactNode;
  emptySlot?: React.ReactNode;
  renderMobileCard?: (row: T) => React.ReactNode;
}

export function DataTable<T>({
  columns,
  data,
  getRowKey,
  total,
  page,
  pageSize,
  totalPages,
  searchPlaceholder = "Search...",
  filtersSlot,
  actionsSlot,
  emptySlot,
  renderMobileCard,
}: DataTableProps<T>) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [, startTransition] = React.useTransition();

  const currentQ = searchParams.get("q") ?? "";
  const currentSort = searchParams.get("sort") ?? "";
  const currentDir = searchParams.get("dir") === "asc" ? "asc" : "desc";

  const [queryInput, setQueryInput] = React.useState(currentQ);

  React.useEffect(() => {
    setQueryInput(currentQ);
  }, [currentQ]);

  const updateParams = React.useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (v === null || v === "") {
          next.delete(k);
        } else {
          next.set(k, v);
        }
      }
      startTransition(() => {
        router.push(`${pathname}?${next.toString()}`, { scroll: false });
      });
    },
    [pathname, router, searchParams]
  );

  React.useEffect(() => {
    if (queryInput === currentQ) return;
    const timer = setTimeout(() => {
      updateParams({ q: queryInput || null, page: "1" });
    }, 300);
    return () => clearTimeout(timer);
  }, [queryInput, currentQ, updateParams]);

  const handleSort = (sortKey: string) => {
    if (currentSort === sortKey) {
      updateParams({
        dir: currentDir === "asc" ? "desc" : "asc",
        page: "1",
      });
    } else {
      updateParams({ sort: sortKey, dir: "desc", page: "1" });
    }
  };

  const fromIdx = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const toIdx = Math.min(total, page * pageSize);

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder={searchPlaceholder}
              className="h-9 pr-8 pl-8 text-[13px]"
            />
            {queryInput ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQueryInput("");
                  updateParams({ q: null, page: "1" });
                }}
                className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>
          {filtersSlot}
        </div>
        {actionsSlot ? (
          <div className="flex flex-wrap items-center gap-2">{actionsSlot}</div>
        ) : null}
      </div>

      {/* Empty state */}
      {data.length === 0 ? (
        emptySlot ?? (
          <div className="rounded-lg border border-border bg-card p-10 text-center text-[13px] text-muted-foreground">
            No matching records found.
          </div>
        )
      ) : (
        <>
          {/* Mobile card stack below md */}
          {renderMobileCard ? (
            <div className="grid grid-cols-1 gap-2.5 md:hidden">
              {data.map((row) => (
                <div key={getRowKey(row)}>{renderMobileCard(row)}</div>
              ))}
            </div>
          ) : null}

          {/* Desktop / tablet table */}
          <div
            className={cn(
              "overflow-x-auto rounded-lg border border-border bg-card shadow-xs",
              renderMobileCard ? "hidden md:block" : "block"
            )}
          >
            <Table className="text-[13px]">
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  {columns.map((col) => {
                    const isSorted = col.sortKey && currentSort === col.sortKey;
                    return (
                      <TableHead
                        key={col.key}
                        className={cn(
                          "h-9 text-[12px] font-semibold text-muted-foreground",
                          col.className
                        )}
                      >
                        {col.sortKey ? (
                          <button
                            type="button"
                            onClick={() => handleSort(col.sortKey!)}
                            className="inline-flex items-center gap-1 hover:text-foreground"
                          >
                            <span>{col.header}</span>
                            {isSorted ? (
                              currentDir === "asc" ? (
                                <ArrowUp className="size-3.5 text-foreground" />
                              ) : (
                                <ArrowDown className="size-3.5 text-foreground" />
                              )
                            ) : (
                              <ArrowUpDown className="size-3.5 opacity-50" />
                            )}
                          </button>
                        ) : (
                          col.header
                        )}
                      </TableHead>
                    );
                  })}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((row) => (
                  <TableRow
                    key={getRowKey(row)}
                    className="transition-colors hover:bg-muted/30"
                  >
                    {columns.map((col) => (
                      <TableCell
                        key={col.key}
                        className={cn("py-2.5 align-middle", col.className)}
                      >
                        {col.cell(row)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Pagination bar */}
          <div className="flex flex-col items-center justify-between gap-2 pt-1 text-[12px] text-muted-foreground sm:flex-row">
            <span className="tabular-nums">
              Showing {fromIdx}–{toIdx} of {total}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2.5"
                disabled={page <= 1}
                onClick={() => updateParams({ page: String(page - 1) })}
              >
                <ChevronLeft className="size-4" />
                <span className="sr-only sm:not-sr-only sm:ml-1">Previous</span>
              </Button>
              <span className="px-2 font-medium text-foreground tabular-nums">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2.5"
                disabled={page >= totalPages}
                onClick={() => updateParams({ page: String(page + 1) })}
              >
                <span className="sr-only sm:not-sr-only sm:mr-1">Next</span>
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
