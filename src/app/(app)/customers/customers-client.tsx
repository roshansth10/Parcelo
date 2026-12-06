"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Building, Loader2, Plus, User, Users } from "lucide-react";
import { toast } from "sonner";
import type { listCustomers } from "@/server/services/customers";
import {
  checkDuplicateCustomersAction,
  createCustomerAction,
} from "@/server/actions/customers";
import { COUNTRIES } from "@/lib/constants";
import { PageHeader } from "@/components/app/page-header";
import { DataTable, type DataTableColumn } from "@/components/app/data-table";
import { DateText, Money } from "@/components/app/money-date";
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

type CustomerRow = Awaited<ReturnType<typeof listCustomers>>["items"][number];

interface CustomersClientProps {
  result: Awaited<ReturnType<typeof listCustomers>>;
  canManage: boolean;
  canViewFinance: boolean;
  currency: string;
  defaultCountry: string;
  blockDuplicates: boolean;
  openNewInitially: boolean;
  timezone: string;
  dateFormat: string;
}

export function CustomersClient({
  result,
  canManage,
  canViewFinance,
  currency,
  defaultCountry,
  blockDuplicates,
  openNewInitially,
  timezone,
  dateFormat,
}: CustomersClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [dialogOpen, setDialogOpen] = React.useState(openNewInitially && canManage);
  const [custType, setCustType] = React.useState<"INDIVIDUAL" | "BUSINESS">(
    "INDIVIDUAL"
  );
  const [name, setName] = React.useState("");
  const [businessName, setBusinessName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [taxId, setTaxId] = React.useState("");
  const [line1, setLine1] = React.useState("");
  const [city, setCity] = React.useState("");
  const [country, setCountry] = React.useState(defaultCountry);
  const [notes, setNotes] = React.useState("");
  const [duplicates, setDuplicates] = React.useState<
    Array<{
      id: string;
      name: string;
      businessName: string | null;
      phone: string;
      email: string | null;
    }>
  >([]);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!dialogOpen || phone.trim().length < 5) {
      setDuplicates([]);
      return;
    }
    let active = true;
    const t = setTimeout(async () => {
      const res = await checkDuplicateCustomersAction(phone, email);
      if (active && res.ok) setDuplicates(res.data);
    }, 300);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [dialogOpen, phone, email]);

  const submitCreate = async (forceCreate: boolean) => {
    setSaving(true);
    const res = await createCustomerAction({
      type: custType,
      name,
      businessName,
      phone,
      email,
      taxId,
      notes,
      forceCreate,
      address:
        line1.trim() && city.trim()
          ? {
              label: "Primary",
              line1,
              city,
              country,
              isDefault: true,
            }
          : undefined,
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Customer created");
    setDialogOpen(false);
    router.push(`/customers/${res.data.id}`);
    router.refresh();
  };

  const updateTypeFilter = (v: string) => {
    const next = new URLSearchParams(searchParams.toString());
    if (v === "ALL") next.delete("type");
    else next.set("type", v);
    next.set("page", "1");
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const columns: DataTableColumn<CustomerRow>[] = [
    {
      key: "name",
      header: "Customer",
      sortKey: "name",
      cell: (row) => (
        <div className="flex items-center gap-2">
          <div className="flex size-7 shrink-0 items-center justify-center rounded border border-border bg-muted/50 text-muted-foreground">
            {row.type === "BUSINESS" ? (
              <Building className="size-3.5" />
            ) : (
              <User className="size-3.5" />
            )}
          </div>
          <div>
            <Link
              href={`/customers/${row.id}`}
              className="font-semibold text-[var(--brand-secondary)] hover:underline"
            >
              {row.name}
            </Link>
            <p className="text-[11px] text-muted-foreground">
              {row.type === "BUSINESS" ? row.businessName ?? "Business" : "Individual"}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "contact",
      header: "Contact",
      cell: (row) => (
        <div>
          <p className="font-mono text-xs">{row.phone}</p>
          {row.email ? (
            <p className="text-[11px] text-muted-foreground">{row.email}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "location",
      header: "Location",
      cell: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.city ? `${row.city}, ${row.country}` : "—"}
        </span>
      ),
    },
    {
      key: "totalShipments",
      header: "Shipments",
      sortKey: "shipments",
      className: "text-right",
      cell: (row) => (
        <span className="font-mono font-medium tabular-nums">
          {row.totalShipments}
        </span>
      ),
    },
    ...(canViewFinance
      ? ([
          {
            key: "totalSpend",
            header: "Total Spend",
            sortKey: "spend",
            className: "text-right",
            cell: (row: CustomerRow) => (
              <Money amount={row.totalSpend} currency={currency} />
            ),
          },
          {
            key: "outstanding",
            header: "Outstanding",
            className: "text-right",
            cell: (row: CustomerRow) => (
              <Money
                amount={row.outstanding}
                currency={currency}
                className={row.outstanding > 0 ? "text-destructive font-medium" : ""}
              />
            ),
          },
        ] as DataTableColumn<CustomerRow>[])
      : []),
    {
      key: "createdAt",
      header: "Added",
      sortKey: "createdAt",
      cell: (row) => (
        <DateText
          value={row.createdAt}
          timezone={timezone}
          dateFormat={dateFormat}
        />
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customers"
        description="Manage individual and business accounts, shipment history, and balances."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setDialogOpen(true)}>
              <Plus className="mr-1.5 size-4" />
              New Customer
            </Button>
          ) : null
        }
      />

      <DataTable
        columns={columns}
        data={result.items}
        getRowKey={(r) => r.id}
        total={result.total}
        page={result.page}
        pageSize={result.pageSize}
        totalPages={result.totalPages}
        searchPlaceholder="Search customer name, business, phone, email..."
        filtersSlot={
          <Select
            value={searchParams.get("type") ?? "ALL"}
            onValueChange={updateTypeFilter}
          >
            <SelectTrigger className="h-9 w-40 text-xs">
              <SelectValue placeholder="Account type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Types</SelectItem>
              <SelectItem value="INDIVIDUAL">Individual</SelectItem>
              <SelectItem value="BUSINESS">Business</SelectItem>
            </SelectContent>
          </Select>
        }
        emptySlot={
          <EmptyState
            icon={Users}
            title="No customers found"
            description="Create a customer profile or book a shipment to populate your directory."
          />
        }
        renderMobileCard={(row) => (
          <div className="rounded-lg border border-border bg-card p-3.5 shadow-xs">
            <div className="flex items-center justify-between">
              <Link
                href={`/customers/${row.id}`}
                className="font-semibold text-[var(--brand-secondary)] hover:underline"
              >
                {row.name}
              </Link>
              <span className="rounded bg-muted px-2 py-0.5 text-[10px] font-medium">
                {row.type}
              </span>
            </div>
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              {row.phone} {row.city ? `· ${row.city}` : ""}
            </p>
            <div className="mt-2 flex items-center justify-between border-t border-border pt-2 text-xs">
              <span>{row.totalShipments} shipments</span>
              {canViewFinance ? (
                <Money amount={row.totalSpend} currency={currency} />
              ) : null}
            </div>
          </div>
        )}
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Customer</DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5 py-2">
            {duplicates.length > 0 ? (
              <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50/80 p-3 text-xs dark:border-amber-800 dark:bg-amber-950/40">
                <div className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="size-4" />
                  <span>Potential duplicate customer detected</span>
                </div>
                {duplicates.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between rounded bg-card p-2"
                  >
                    <div>
                      <p className="font-medium">{d.name}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {d.phone} {d.email ? `· ${d.email}` : ""}
                      </p>
                    </div>
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                    >
                      <Link href={`/customers/${d.id}`}>Use Existing</Link>
                    </Button>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="Account Type" required>
                <Select
                  value={custType}
                  onValueChange={(v) =>
                    setCustType(v as "INDIVIDUAL" | "BUSINESS")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INDIVIDUAL">Individual</SelectItem>
                    <SelectItem value="BUSINESS">Business</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>

              <FormField label="Contact Name" required>
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </FormField>

              {custType === "BUSINESS" ? (
                <>
                  <FormField label="Business Name">
                    <Input
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Tax / Registration ID">
                    <Input
                      value={taxId}
                      onChange={(e) => setTaxId(e.target.value)}
                    />
                  </FormField>
                </>
              ) : null}

              <FormField label="Phone" required>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </FormField>

              <FormField label="Email">
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </FormField>

              <FormField label="Primary Street Address" className="sm:col-span-2">
                <Input
                  value={line1}
                  onChange={(e) => setLine1(e.target.value)}
                />
              </FormField>

              <FormField label="City">
                <Input value={city} onChange={(e) => setCity(e.target.value)} />
              </FormField>

              <FormField label="Country">
                <Select value={country} onValueChange={setCountry}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COUNTRIES.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        {c.name} ({c.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField label="Notes" className="sm:col-span-2">
                <Textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </FormField>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            {duplicates.length > 0 ? (
              <Button
                disabled={saving || blockDuplicates || !name.trim() || !phone.trim()}
                onClick={() => submitCreate(true)}
              >
                {saving ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : null}
                {blockDuplicates ? "Duplicates Blocked" : "Create Anyway"}
              </Button>
            ) : (
              <Button
                disabled={saving || !name.trim() || !phone.trim()}
                onClick={() => submitCreate(false)}
              >
                {saving ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : null}
                Create Customer
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
