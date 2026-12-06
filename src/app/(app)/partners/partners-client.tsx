"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Edit, Handshake, Info, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import type { listPartners } from "@/server/services/partners";
import {
  createPartnerAction,
  updatePartnerAction,
} from "@/server/actions/partners";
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

type PartnerRow = Awaited<ReturnType<typeof listPartners>>[number];

export function PartnersClient({
  partners,
  canManage,
}: {
  partners: PartnerRow[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<PartnerRow | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [name, setName] = React.useState("");
  const [code, setCode] = React.useState("");
  const [type, setType] = React.useState<"DOMESTIC" | "INTERNATIONAL" | "BOTH">(
    "INTERNATIONAL"
  );
  const [contactPerson, setContactPerson] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [accountNumber, setAccountNumber] = React.useState("");
  const [trackingUrlTemplate, setTrackingUrlTemplate] = React.useState("");
  const [apiKey, setApiKey] = React.useState("");
  const [isActive, setIsActive] = React.useState(true);

  const openCreate = () => {
    setEditing(null);
    setName("");
    setCode("");
    setType("INTERNATIONAL");
    setContactPerson("");
    setEmail("");
    setPhone("");
    setAccountNumber("");
    setTrackingUrlTemplate("");
    setApiKey("");
    setIsActive(true);
    setOpen(true);
  };

  const openEdit = (p: PartnerRow) => {
    setEditing(p);
    setName(p.name);
    setCode(p.code);
    setType(p.type);
    setContactPerson(p.contactPerson ?? "");
    setEmail(p.email ?? "");
    setPhone(p.phone ?? "");
    setAccountNumber(p.accountNumber ?? "");
    setTrackingUrlTemplate(p.trackingUrlTemplate ?? "");
    setApiKey("");
    setIsActive(p.isActive);
    setOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    const payload = {
      name,
      code,
      type,
      contactPerson,
      email,
      phone,
      accountNumber,
      trackingUrlTemplate,
      apiKey,
      isActive,
    };
    const res = editing
      ? await updatePartnerAction(editing.id, payload)
      : await createPartnerAction(payload);
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(editing ? "Partner updated" : "Partner created");
    setOpen(false);
    router.refresh();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Courier Partners"
        description="Configure domestic linehaul and international carrier partners, tracking URL templates, and encrypted API credentials."
        actions={
          canManage ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="mr-1.5 size-4" />
              Add Partner
            </Button>
          ) : null
        }
      />

      {partners.length === 0 ? (
        <EmptyState
          icon={Handshake}
          title="No courier partners configured"
          description="Add international or domestic partners to record handover manifests and airway bills."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {partners.map((p) => (
            <Card key={p.id} className="shadow-xs">
              <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/partners/${p.id}`}
                      className="text-base font-semibold hover:underline"
                    >
                      {p.name}
                    </Link>
                    <span className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold">
                      {p.code}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {p.type} · Account: {p.accountNumber ?? "—"}
                  </p>
                </div>
                <StatusBadge status={p.isActive ? "ACTIVE" : "INACTIVE"} />
              </CardHeader>
              <CardContent className="space-y-3 pt-2 text-xs">
                <div className="flex items-center gap-1.5 rounded border border-border bg-muted/40 px-2.5 py-1.5 text-muted-foreground">
                  <Info className="size-3.5 shrink-0 text-[var(--brand-secondary)]" />
                  <span>{p.integrationLabel}</span>
                </div>

                {p.hasApiCredentials ? (
                  <p className="font-mono text-[11px] text-muted-foreground">
                    Stored API key: {p.maskedApiCredentials} (AES-256-GCM)
                  </p>
                ) : null}

                <div className="flex items-center justify-between border-t border-border pt-2.5">
                  <span className="text-muted-foreground">
                    {p.shipmentCount} shipments · {p.manifestCount} manifests
                  </span>
                  <div className="flex items-center gap-1.5">
                    {canManage ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => openEdit(p)}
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
                      <Link href={`/partners/${p.id}`}>View</Link>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit ${editing.name}` : "Add Courier Partner"}
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 py-2 sm:grid-cols-2">
            <FormField label="Partner Name" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </FormField>
            <FormField label="Partner Code" required>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. AEROLINK"
                className="font-mono"
              />
            </FormField>
            <FormField label="Coverage Type">
              <Select
                value={type}
                onValueChange={(v) =>
                  setType(v as "DOMESTIC" | "INTERNATIONAL" | "BOTH")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="INTERNATIONAL">International</SelectItem>
                  <SelectItem value="DOMESTIC">Domestic</SelectItem>
                  <SelectItem value="BOTH">Both</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Account Number">
              <Input
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
              />
            </FormField>
            <FormField label="Contact Person">
              <Input
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
              />
            </FormField>
            <FormField label="Phone">
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </FormField>
            <FormField
              label="External Tracking URL Template"
              description="Include {awb} placeholder, e.g. https://carrier.example/track/{awb}"
              className="sm:col-span-2"
            >
              <Input
                value={trackingUrlTemplate}
                onChange={(e) => setTrackingUrlTemplate(e.target.value)}
                placeholder="https://track.partner.example/awb/{awb}"
              />
            </FormField>
            <FormField
              label="Optional API Key (Encrypted at rest)"
              description={
                editing?.hasApiCredentials
                  ? `Leave blank to keep existing (${editing.maskedApiCredentials})`
                  : "Stored encrypted for future carrier adapter integration"
              }
              className="sm:col-span-2"
            >
              <Input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="••••••••••••"
              />
            </FormField>
            <div className="flex items-center justify-between rounded border border-border p-2.5 sm:col-span-2">
              <span className="text-xs font-medium">Partner Active</span>
              <Switch checked={isActive} onCheckedChange={setIsActive} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={saving || !name.trim() || !code.trim()}
            >
              {saving ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              Save Partner
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
