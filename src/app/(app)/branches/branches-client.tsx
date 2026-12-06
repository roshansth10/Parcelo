"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, Edit, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import type { listBranches } from "@/server/services/branches";
import { createBranchAction, updateBranchAction } from "@/server/actions/branches";
import { COUNTRIES } from "@/lib/constants";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { EmptyState } from "@/components/app/empty-state";
import { FormField } from "@/components/app/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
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

type BranchRow = Awaited<ReturnType<typeof listBranches>>[number];

export function BranchesClient({
  branches,
  managers,
  canManage,
  defaultCountry,
}: {
  branches: BranchRow[];
  managers: Array<{ id: string; name: string; role: string }>;
  canManage: boolean;
  defaultCountry: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<BranchRow | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [name, setName] = React.useState("");
  const [code, setCode] = React.useState("");
  const [isHub, setIsHub] = React.useState(false);
  const [addressLine, setAddressLine] = React.useState("");
  const [city, setCity] = React.useState("");
  const [country, setCountry] = React.useState(defaultCountry);
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [managerId, setManagerId] = React.useState("");
  const [isActive, setIsActive] = React.useState(true);

  const openCreate = () => {
    setEditing(null);
    setName("");
    setCode("");
    setIsHub(false);
    setAddressLine("");
    setCity("");
    setCountry(defaultCountry);
    setPhone("");
    setEmail("");
    setManagerId("");
    setIsActive(true);
    setOpen(true);
  };

  const openEdit = (b: BranchRow) => {
    setEditing(b);
    setName(b.name);
    setCode(b.code);
    setIsHub(b.isHub);
    setAddressLine(b.addressLine);
    setCity(b.city);
    setCountry(b.country);
    setPhone(b.phone ?? "");
    setEmail(b.email ?? "");
    setManagerId(b.managerId ?? "");
    setIsActive(b.isActive);
    setOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    const payload = {
      name,
      code,
      isHub,
      addressLine,
      city,
      country,
      phone,
      email,
      managerId: managerId || null,
      isActive,
    };
    const res = editing
      ? await updateBranchAction(editing.id, payload)
      : await createBranchAction(payload);
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(editing ? "Branch updated" : "Branch created");
    setOpen(false);
    router.refresh();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Branches & Hubs"
        description="Manage physical hubs, stations, assigned managers, and inter-branch routing."
        actions={
          canManage ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="mr-1.5 size-4" />
              New Branch
            </Button>
          ) : null
        }
      />

      {branches.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No branches configured"
          description="Create at least one branch to start booking shipments."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {branches.map((b) => (
            <Card key={b.id} className="shadow-xs">
              <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/branches/${b.id}`}
                      className="text-base font-semibold text-foreground hover:underline"
                    >
                      {b.name}
                    </Link>
                    <span className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold">
                      {b.code}
                    </span>
                    {b.isHub ? (
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                        HUB
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {b.addressLine}, {b.city}, {b.country}
                  </p>
                </div>
                <StatusBadge status={b.isActive ? "ACTIVE" : "INACTIVE"} />
              </CardHeader>
              <CardContent className="space-y-3 pt-2 text-xs">
                <div className="grid grid-cols-3 gap-2 rounded-md border border-border bg-muted/30 p-2.5 text-center">
                  <div>
                    <p className="font-mono text-sm font-semibold tabular-nums">
                      {b.employeeCount}
                    </p>
                    <p className="text-[11px] text-muted-foreground">Staff</p>
                  </div>
                  <div>
                    <p className="font-mono text-sm font-semibold tabular-nums">
                      {b.outgoingCount}
                    </p>
                    <p className="text-[11px] text-muted-foreground">Booked</p>
                  </div>
                  <div>
                    <p className="font-mono text-sm font-semibold tabular-nums">
                      {b.holdingCount}
                    </p>
                    <p className="text-[11px] text-muted-foreground">At Branch</p>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-muted-foreground">
                    Manager: {b.managerName ?? "Unassigned"}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {canManage ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => openEdit(b)}
                      >
                        <Edit className="mr-1 size-3" />
                        Edit
                      </Button>
                    ) : null}
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                    >
                      <Link href={`/branches/${b.id}`}>Open</Link>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit ${editing.name}` : "Create Branch"}
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 py-2 sm:grid-cols-2">
            <FormField label="Branch Name" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </FormField>
            <FormField label="Short Code" required>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. KTM"
                className="font-mono"
              />
            </FormField>
            <FormField label="Street Address" required className="sm:col-span-2">
              <Input
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
              />
            </FormField>
            <FormField label="City" required>
              <Input value={city} onChange={(e) => setCity(e.target.value)} />
            </FormField>
            <FormField label="Country" required>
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
            <FormField label="Phone">
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </FormField>
            <FormField label="Branch Manager">
              <Select
                value={managerId || "NONE"}
                onValueChange={(v) => setManagerId(v === "NONE" ? "" : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Unassigned" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Unassigned</SelectItem>
                  {managers.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <div className="flex items-center justify-between rounded border border-border p-2.5">
              <span className="text-xs font-medium">Sorting Hub</span>
              <Switch checked={isHub} onCheckedChange={setIsHub} />
            </div>
            <div className="flex items-center justify-between rounded border border-border p-2.5">
              <span className="text-xs font-medium">Active</span>
              <Switch checked={isActive} onCheckedChange={setIsActive} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={saving || !name.trim() || !code.trim() || !city.trim()}
            >
              {saving ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              Save Branch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
