"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  DollarSign,
  Edit,
  Loader2,
  MapPin,
  Package,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import type { getCustomerById } from "@/server/services/customers";
import {
  addCustomerAddressAction,
  addCustomerNoteAction,
  updateCustomerAction,
} from "@/server/actions/customers";
import { COUNTRIES } from "@/lib/constants";
import { formatMoney } from "@/lib/money";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText, Money } from "@/components/app/money-date";
import { FormField } from "@/components/app/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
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

type CustomerDetail = Awaited<ReturnType<typeof getCustomerById>>;

interface CustomerDetailClientProps {
  customer: CustomerDetail;
  canManage: boolean;
  canViewFinance: boolean;
  currency: string;
  defaultCountry: string;
  timezone: string;
  dateFormat: string;
}

export function CustomerDetailClient({
  customer,
  canManage,
  canViewFinance,
  currency,
  defaultCountry,
  timezone,
  dateFormat,
}: CustomerDetailClientProps) {
  const router = useRouter();
  const [editOpen, setEditOpen] = React.useState(false);
  const [addrOpen, setAddrOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  // Edit profile state
  const [type, setType] = React.useState(customer.type);
  const [name, setName] = React.useState(customer.name);
  const [businessName, setBusinessName] = React.useState(
    customer.businessName ?? ""
  );
  const [phone, setPhone] = React.useState(customer.phone);
  const [email, setEmail] = React.useState(customer.email ?? "");
  const [taxId, setTaxId] = React.useState(customer.taxId ?? "");

  // New address state
  const [addrLabel, setAddrLabel] = React.useState("Office");
  const [addrLine1, setAddrLine1] = React.useState("");
  const [addrCity, setAddrCity] = React.useState("");
  const [addrPostal, setAddrPostal] = React.useState("");
  const [addrCountry, setAddrCountry] = React.useState(defaultCountry);
  const [addrDefault, setAddrDefault] = React.useState(false);

  // Note state
  const [noteBody, setNoteBody] = React.useState("");
  const [addingNote, setAddingNote] = React.useState(false);

  const handleUpdateCustomer = async () => {
    setSaving(true);
    const res = await updateCustomerAction(customer.id, {
      type,
      name,
      businessName,
      phone,
      email,
      taxId,
      forceCreate: true,
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Customer updated");
    setEditOpen(false);
    router.refresh();
  };

  const handleAddAddress = async () => {
    setSaving(true);
    const res = await addCustomerAddressAction(customer.id, {
      label: addrLabel,
      line1: addrLine1,
      city: addrCity,
      postalCode: addrPostal,
      country: addrCountry,
      isDefault: addrDefault,
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Address added");
    setAddrOpen(false);
    setAddrLine1("");
    setAddrCity("");
    router.refresh();
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteBody.trim()) return;
    setAddingNote(true);
    const res = await addCustomerNoteAction({
      customerId: customer.id,
      body: noteBody,
    });
    setAddingNote(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Note saved");
    setNoteBody("");
    router.refresh();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={customer.name}
        backHref="/customers"
        backLabel="Customers"
        description={`${customer.type} · ${customer.phone}${
          customer.email ? ` · ${customer.email}` : ""
        }`}
        actions={
          canManage ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditOpen(true)}
            >
              <Edit className="mr-1.5 size-3.5" />
              Edit Customer
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Shipments Sent"
          value={customer.totalShipments}
          icon={Package}
        />
        {canViewFinance ? (
          <>
            <StatCard
              label="Total Spend"
              value={formatMoney(customer.totalSpend, currency)}
              icon={DollarSign}
              mono
            />
            <StatCard
              label="Outstanding Balance"
              value={formatMoney(customer.outstanding, currency)}
              icon={AlertCircle}
              mono
            />
          </>
        ) : null}
      </div>

      <Tabs defaultValue="shipments" className="space-y-4">
        <TabsList>
          <TabsTrigger value="shipments">
            Shipments ({customer.shipments.length})
          </TabsTrigger>
          <TabsTrigger value="addresses">
            Addresses ({customer.addresses.length})
          </TabsTrigger>
          <TabsTrigger value="notes">
            Notes ({customer.customerNotes.length})
          </TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="shipments">
          <Card className="shadow-xs">
            <CardContent className="p-0">
              {customer.shipments.length === 0 ? (
                <p className="p-8 text-center text-xs text-muted-foreground">
                  No shipments recorded for this customer yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table className="text-[13px]">
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead className="pl-4">Tracking #</TableHead>
                        <TableHead>Receiver</TableHead>
                        <TableHead>Destination</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Payment</TableHead>
                        <TableHead className="pr-4 text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {customer.shipments.map((s) => (
                        <TableRow key={s.id}>
                          <TableCell className="pl-4 font-mono font-semibold">
                            <Link
                              href={`/shipments/${s.id}`}
                              className="text-[var(--brand-secondary)] hover:underline"
                            >
                              {s.trackingNumber}
                            </Link>
                          </TableCell>
                          <TableCell>{s.partyName}</TableCell>
                          <TableCell>
                            {s.destinationCity}, {s.destinationCountry}
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={s.currentStatus} />
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={s.paymentStatus} />
                          </TableCell>
                          <TableCell className="pr-4 text-right">
                            <Money amount={s.totalAmount} currency={s.currency} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="addresses" className="space-y-3">
          {canManage ? (
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={() => setAddrOpen(true)}>
                <Plus className="mr-1.5 size-3.5" />
                Add Address
              </Button>
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {customer.addresses.map((a) => (
              <Card key={a.id} className="shadow-xs">
                <CardContent className="p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                      <MapPin className="size-3.5 text-muted-foreground" />
                      {a.label}
                    </span>
                    {a.isDefault ? (
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                        Default
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-muted-foreground">
                    {a.line1}
                    {a.line2 ? `, ${a.line2}` : ""}
                  </p>
                  <p className="text-muted-foreground">
                    {a.city}
                    {a.postalCode ? ` ${a.postalCode}` : ""}, {a.country}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="notes" className="space-y-4">
          {canManage ? (
            <Card className="shadow-xs">
              <CardContent className="p-4">
                <form onSubmit={handleAddNote} className="space-y-2.5">
                  <Textarea
                    rows={2}
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder="Add an internal account note..."
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={addingNote || !noteBody.trim()}
                  >
                    {addingNote ? (
                      <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                    ) : null}
                    Add Note
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <div className="space-y-2.5">
            {customer.customerNotes.map((n) => (
              <Card key={n.id} className="shadow-xs">
                <CardContent className="p-3.5 text-xs">
                  <p className="whitespace-pre-wrap text-foreground">{n.body}</p>
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    {n.authorName} ·{" "}
                    <DateText
                      value={n.createdAt}
                      timezone={timezone}
                      dateFormat={dateFormat}
                      withTime
                    />
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="activity">
          <Card className="shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">
                Account Activity
              </CardTitle>
            </CardHeader>
            <CardContent>
              {customer.auditLogs.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No audit activity recorded.
                </p>
              ) : (
                <ul className="divide-y divide-border text-xs">
                  {customer.auditLogs.map((l) => (
                    <li
                      key={l.id}
                      className="flex items-center justify-between py-2"
                    >
                      <span>
                        <strong className="font-mono">{l.action}</strong> by{" "}
                        {l.actorName}
                      </span>
                      <DateText
                        value={l.createdAt}
                        timezone={timezone}
                        dateFormat={dateFormat}
                        withTime
                        className="text-muted-foreground"
                      />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Edit Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Customer</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 py-2 sm:grid-cols-2">
            <FormField label="Type">
              <Select
                value={type}
                onValueChange={(v) => setType(v as "INDIVIDUAL" | "BUSINESS")}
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
            <FormField label="Name" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </FormField>
            <FormField label="Business Name">
              <Input
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
              />
            </FormField>
            <FormField label="Tax ID">
              <Input value={taxId} onChange={(e) => setTaxId(e.target.value)} />
            </FormField>
            <FormField label="Phone" required>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </FormField>
            <FormField label="Email">
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleUpdateCustomer} disabled={saving}>
              {saving ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Address Dialog */}
      <Dialog open={addrOpen} onOpenChange={setAddrOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Customer Address</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 py-2 sm:grid-cols-2">
            <FormField label="Label" required>
              <Input
                value={addrLabel}
                onChange={(e) => setAddrLabel(e.target.value)}
              />
            </FormField>
            <FormField label="City" required>
              <Input
                value={addrCity}
                onChange={(e) => setAddrCity(e.target.value)}
              />
            </FormField>
            <FormField label="Street Address" required className="sm:col-span-2">
              <Input
                value={addrLine1}
                onChange={(e) => setAddrLine1(e.target.value)}
              />
            </FormField>
            <FormField label="Postal Code">
              <Input
                value={addrPostal}
                onChange={(e) => setAddrPostal(e.target.value)}
              />
            </FormField>
            <FormField label="Country" required>
              <Select value={addrCountry} onValueChange={setAddrCountry}>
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
            <div className="flex items-center justify-between rounded border border-border p-2.5 sm:col-span-2">
              <span className="text-xs">Set as default address</span>
              <Switch checked={addrDefault} onCheckedChange={setAddrDefault} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddrOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleAddAddress}
              disabled={saving || !addrLine1.trim() || !addrCity.trim()}
            >
              Add Address
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
