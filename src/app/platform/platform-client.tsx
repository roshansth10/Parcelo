"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Package,
  Plus,
  Settings2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import type {
  getPlatformMetrics,
  listCompanies,
} from "@/server/services/companies";
import { createTenantAction, updateTenantAction } from "@/server/actions/platform";
import { COUNTRIES, SUPPORTED_CURRENCIES } from "@/lib/constants";
import { slugify } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { FormField } from "@/components/app/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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

type CompanyRow = Awaited<ReturnType<typeof listCompanies>>[number];

export function PlatformClient({
  metrics,
  companies,
  timezones,
}: {
  metrics: Awaited<ReturnType<typeof getPlatformMetrics>>;
  companies: CompanyRow[];
  timezones: string[];
}) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = React.useState(false);
  const [manageTarget, setManageTarget] = React.useState<CompanyRow | null>(
    null
  );
  const [saving, setSaving] = React.useState(false);

  // Create tenant fields
  const [name, setName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [country, setCountry] = React.useState("NP");
  const [currency, setCurrency] = React.useState("NPR");
  const [timezone, setTimezone] = React.useState("Asia/Kathmandu");
  const [plan, setPlan] = React.useState<"STARTER" | "GROWTH" | "ENTERPRISE">(
    "GROWTH"
  );
  const [headOfficeCity, setHeadOfficeCity] = React.useState("");
  const [headOfficeAddress, setHeadOfficeAddress] = React.useState("");
  const [adminName, setAdminName] = React.useState("");
  const [adminEmail, setAdminEmail] = React.useState("");
  const [adminPassword, setAdminPassword] = React.useState("");

  // Manage tenant fields
  const [editStatus, setEditStatus] = React.useState<
    "TRIAL" | "ACTIVE" | "SUSPENDED"
  >("ACTIVE");
  const [editPlan, setEditPlan] = React.useState<
    "STARTER" | "GROWTH" | "ENTERPRISE"
  >("STARTER");

  const handleCreate = async () => {
    setSaving(true);
    const res = await createTenantAction({
      name,
      slug,
      country,
      currency,
      timezone,
      plan,
      headOfficeCity,
      headOfficeAddress,
      adminName,
      adminEmail,
      adminPassword,
    });
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Tenant "${name}" provisioned`);
    setCreateOpen(false);
    router.refresh();
  };

  const handleUpdateTenant = async () => {
    if (!manageTarget) return;
    setSaving(true);
    const res = await updateTenantAction({
      companyId: manageTarget.id,
      status: editStatus,
      plan: editPlan,
    });
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Tenant updated");
    setManageTarget(null);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Courier Companies & Workspaces"
        description="Provision isolated courier company workspaces, manage status, and assign tier labels."
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="mr-1.5 size-4" />
            Provision New Tenant
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Registered Companies"
          value={metrics.totalCompanies}
          icon={Building2}
        />
        <StatCard
          label="Active Workspaces"
          value={metrics.activeCompanies}
          icon={CheckCircle2}
        />
        <StatCard
          label="Tenant Users"
          value={metrics.totalUsers}
          icon={Users}
        />
        <StatCard
          label="Platform Shipments"
          value={metrics.totalShipments}
          icon={Package}
        />
      </div>

      <Card className="shadow-xs">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table className="text-[13px]">
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="pl-4">Company</TableHead>
                  <TableHead>Portal Slug</TableHead>
                  <TableHead>Locale</TableHead>
                  <TableHead className="text-right">Branches</TableHead>
                  <TableHead className="text-right">Users</TableHead>
                  <TableHead className="text-right">Shipments</TableHead>
                  <TableHead>Plan Label</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-4 text-right">Manage</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {companies.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="pl-4 font-semibold">
                      {c.name}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/c/${c.slug}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 font-mono text-xs text-[var(--brand-secondary)] hover:underline"
                      >
                        /c/{c.slug}
                        <ExternalLink className="size-3" />
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {c.country} · {c.currency}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {c.branchCount}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {c.userCount}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {c.shipmentCount}
                    </TableCell>
                    <TableCell>
                      <span className="rounded border border-border bg-muted px-2 py-0.5 text-[11px] font-medium">
                        {c.plan}
                      </span>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={c.status} />
                    </TableCell>
                    <TableCell className="pr-4 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => {
                          setManageTarget(c);
                          setEditStatus(c.status);
                          setEditPlan(c.plan);
                        }}
                      >
                        <Settings2 className="mr-1 size-3.5" />
                        Manage
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Provision Tenant Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Provision New Courier Company</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 py-2 sm:grid-cols-2">
            <FormField label="Company Name" required>
              <Input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setSlug(slugify(e.target.value));
                }}
              />
            </FormField>
            <FormField label="Portal Slug" required>
              <Input
                value={slug}
                onChange={(e) => setSlug(slugify(e.target.value))}
                className="font-mono"
              />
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
            <FormField label="Currency" required>
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code} — {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Timezone" required>
              <Select value={timezone} onValueChange={setTimezone}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  {timezones.map((tz) => (
                    <SelectItem key={tz} value={tz}>
                      {tz}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Plan Tier Label">
              <Select
                value={plan}
                onValueChange={(v) => setPlan(v as typeof plan)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="STARTER">Starter</SelectItem>
                  <SelectItem value="GROWTH">Growth</SelectItem>
                  <SelectItem value="ENTERPRISE">Enterprise</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Head Office City" required>
              <Input
                value={headOfficeCity}
                onChange={(e) => setHeadOfficeCity(e.target.value)}
              />
            </FormField>
            <FormField label="Head Office Address" required>
              <Input
                value={headOfficeAddress}
                onChange={(e) => setHeadOfficeAddress(e.target.value)}
              />
            </FormField>
            <FormField label="Initial Company Admin Name" required>
              <Input
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
              />
            </FormField>
            <FormField label="Initial Admin Email" required>
              <Input
                type="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
              />
            </FormField>
            <FormField
              label="Initial Admin Password (min 8 chars)"
              required
              className="sm:col-span-2"
            >
              <Input
                type="password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={
                saving ||
                !name.trim() ||
                !slug.trim() ||
                !adminEmail.trim() ||
                adminPassword.length < 8
              }
            >
              {saving ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              Provision Workspace
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manage Tenant Dialog */}
      <Dialog
        open={Boolean(manageTarget)}
        onOpenChange={(o) => !o && setManageTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Manage {manageTarget?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <FormField label="Workspace Status">
              <Select
                value={editStatus}
                onValueChange={(v) => setEditStatus(v as typeof editStatus)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="TRIAL">Trial</SelectItem>
                  <SelectItem value="SUSPENDED">
                    Suspended (Revokes all active sessions)
                  </SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Plan Tier Label">
              <Select
                value={editPlan}
                onValueChange={(v) => setEditPlan(v as typeof editPlan)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="STARTER">Starter</SelectItem>
                  <SelectItem value="GROWTH">Growth</SelectItem>
                  <SelectItem value="ENTERPRISE">Enterprise</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setManageTarget(null)}>
              Cancel
            </Button>
            <Button onClick={handleUpdateTenant} disabled={saving}>
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
