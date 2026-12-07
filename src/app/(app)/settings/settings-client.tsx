"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Edit, Loader2, Plus, RotateCcw, Shield, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type {
  CompanyContextDTO,
  CompanySettingsContextDTO,
} from "@/server/auth/context";
import type { StatusWorkflowMap } from "@/server/rbac/workflow";
import { validateStatusWorkflow } from "@/server/rbac/workflow";
import {
  changeOwnPasswordAction,
  resetWorkflowAction,
  revokeOwnSessionAction,
  updateBrandingAction,
  updateCompanyInfoAction,
  updateOperationsSettingsAction,
  updateProfileAction,
  updateWorkflowAction,
  upsertServiceTypeAction,
} from "@/server/actions/settings";
import {
  COUNTRIES,
  DATE_FORMAT_OPTIONS,
  SHIPMENT_STATUS_ORDER,
  SUPPORTED_CURRENCIES,
  TERMINAL_STATUSES,
} from "@/lib/constants";
import { formatSequenceString } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { FormField } from "@/components/app/form-field";
import { DateText, Money } from "@/components/app/money-date";
import { StatusBadge } from "@/components/app/status-badge";
import {
  FileUploader,
  type UploadedFileItem,
} from "@/components/app/file-uploader";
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
import type {
  listOwnSessions,
  listServiceTypes,
} from "@/server/services/settings";
import type {
  AdminPaymentSettingsDTO,
  BankAccountDTO,
} from "@/server/services/payments";
import { PaymentSettingsTabs } from "@/components/payments/payment-settings-tabs";

type SessionRow = Awaited<ReturnType<typeof listOwnSessions>>[number];
type ServiceRow = Awaited<ReturnType<typeof listServiceTypes>>[number];

export function SettingsClient({
  company,
  settings,
  profile,
  sessions,
  serviceTypes,
  paymentSettings,
  bankAccounts,
  timezones,
  canViewSettings,
  canManageSettings,
}: {
  company: CompanyContextDTO;
  settings: CompanySettingsContextDTO;
  profile: { name: string; email: string; phone: string };
  sessions: SessionRow[];
  serviceTypes: ServiceRow[];
  paymentSettings: AdminPaymentSettingsDTO;
  bankAccounts: BankAccountDTO[];
  timezones: string[];
  canViewSettings: boolean;
  canManageSettings: boolean;
}) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [saving, setSaving] = React.useState(false);

  // Company state
  const [compName, setCompName] = React.useState(company.name);
  const [legalName, setLegalName] = React.useState(company.legalName ?? "");
  const [regNo, setRegNo] = React.useState(company.registrationNo ?? "");
  const [taxId, setTaxId] = React.useState(company.taxId ?? "");
  const [compEmail, setCompEmail] = React.useState(company.email ?? "");
  const [compPhone, setCompPhone] = React.useState(company.phone ?? "");
  const [compWeb, setCompWeb] = React.useState(company.website ?? "");
  const [compAddr, setCompAddr] = React.useState(company.addressLine ?? "");
  const [compCity, setCompCity] = React.useState(company.city ?? "");
  const [compCountry, setCompCountry] = React.useState(company.country);

  // Branding state
  const [brandPrimary, setBrandPrimary] = React.useState(settings.brandPrimary);
  const [brandSecondary, setBrandSecondary] = React.useState(
    settings.brandSecondary
  );
  const [logoFiles, setLogoFiles] = React.useState<UploadedFileItem[]>(
    settings.logoFileId
      ? [
          {
            id: settings.logoFileId,
            originalName: "current-logo",
            mimeType: "image/png",
            size: 1024,
          },
        ]
      : []
  );
  const [faviconFiles, setFaviconFiles] = React.useState<UploadedFileItem[]>(
    settings.faviconFileId
      ? [
          {
            id: settings.faviconFileId,
            originalName: "current-favicon",
            mimeType: "image/png",
            size: 1024,
          },
        ]
      : []
  );
  const [portalHeadline, setPortalHeadline] = React.useState(
    settings.portalHeadline ?? ""
  );
  const [portalTagline, setPortalTagline] = React.useState(
    settings.portalTagline ?? ""
  );
  const [receiptFooter, setReceiptFooter] = React.useState(
    settings.receiptFooter ?? ""
  );

  // Operations state
  const [currency, setCurrency] = React.useState(settings.currency);
  const [timezone, setTimezone] = React.useState(settings.timezone);
  const [dateFormat, setDateFormat] = React.useState<
    "dd MMM yyyy" | "yyyy-MM-dd" | "MM/dd/yyyy" | "dd/MM/yyyy"
  >(settings.dateFormat as "dd MMM yyyy");
  const [weightUnit, setWeightUnit] = React.useState<"kg" | "lb">(
    settings.weightUnit as "kg" | "lb"
  );
  const [dimensionUnit, setDimensionUnit] = React.useState<"cm" | "in">(
    settings.dimensionUnit as "cm" | "in"
  );
  const [volumetricDivisor, setVolumetricDivisor] = React.useState(
    String(settings.volumetricDivisor)
  );
  const [trackingPrefix, setTrackingPrefix] = React.useState(
    settings.trackingPrefix
  );
  const [trackingFormat, setTrackingFormat] = React.useState(
    settings.trackingFormat
  );
  const [taxEnabled, setTaxEnabled] = React.useState(settings.taxEnabled);
  const [taxLabel, setTaxLabel] = React.useState(settings.taxLabel);
  const [taxRate, setTaxRate] = React.useState(String(settings.taxRate));
  const [customerMatchRule, setCustomerMatchRule] = React.useState(
    settings.customerMatchRule
  );
  const [blockDuplicates, setBlockDuplicates] = React.useState(
    settings.blockDuplicateCustomers
  );

  // Service Type modal state
  const [svcOpen, setSvcOpen] = React.useState(false);
  const [svcId, setSvcId] = React.useState<string | undefined>(undefined);
  const [svcName, setSvcName] = React.useState("");
  const [svcCode, setSvcCode] = React.useState("");
  const [svcScope, setSvcScope] = React.useState<"DOMESTIC" | "INTERNATIONAL">(
    "DOMESTIC"
  );
  const [svcDesc, setSvcDesc] = React.useState("");
  const [svcMin, setSvcMin] = React.useState("1");
  const [svcMax, setSvcMax] = React.useState("3");
  const [svcFee, setSvcFee] = React.useState("0");
  const [svcActive, setSvcActive] = React.useState(true);

  // Workflow state
  const [workflow, setWorkflow] = React.useState<StatusWorkflowMap>(
    settings.statusWorkflow
  );
  const workflowErrors = React.useMemo(
    () => validateStatusWorkflow(workflow),
    [workflow]
  );

  // Profile & Security state
  const [profName, setProfName] = React.useState(profile.name);
  const [profPhone, setProfPhone] = React.useState(profile.phone);
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");

  const trackingPreview = React.useMemo(() => {
    try {
      return formatSequenceString(trackingFormat, {
        prefix: trackingPrefix || "PRC",
        branchCode: "HQ",
        seq: 42,
      });
    } catch {
      return "—";
    }
  }, [trackingFormat, trackingPrefix]);

  const handleSaveCompany = async () => {
    setSaving(true);
    const res = await updateCompanyInfoAction({
      name: compName,
      legalName,
      registrationNo: regNo,
      taxId,
      email: compEmail,
      phone: compPhone,
      website: compWeb,
      addressLine: compAddr,
      city: compCity,
      country: compCountry,
    });
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Company profile updated");
    router.refresh();
  };

  const handleSaveBranding = async () => {
    setSaving(true);
    const res = await updateBrandingAction({
      brandPrimary,
      brandSecondary,
      logoFileId: logoFiles[0]?.id ?? null,
      faviconFileId: faviconFiles[0]?.id ?? null,
      portalHeadline,
      portalTagline,
      receiptFooter,
    });
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Branding updated");
    router.refresh();
  };

  const handleSaveOperations = async () => {
    setSaving(true);
    const res = await updateOperationsSettingsAction({
      currency,
      timezone,
      dateFormat,
      weightUnit,
      dimensionUnit,
      volumetricDivisor: Number(volumetricDivisor),
      trackingPrefix,
      trackingFormat,
      taxEnabled,
      taxLabel,
      taxRate: Number(taxRate),
      customerMatchRule,
      blockDuplicateCustomers: blockDuplicates,
    });
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Operational settings saved");
    router.refresh();
  };

  const openSvcModal = (svc?: ServiceRow) => {
    if (svc) {
      setSvcId(svc.id);
      setSvcName(svc.name);
      setSvcCode(svc.code);
      setSvcScope(svc.scope);
      setSvcDesc(svc.description ?? "");
      setSvcMin(String(svc.estimatedDaysMin));
      setSvcMax(String(svc.estimatedDaysMax));
      setSvcFee(String(svc.handlingFee));
      setSvcActive(svc.isActive);
    } else {
      setSvcId(undefined);
      setSvcName("");
      setSvcCode("");
      setSvcScope("DOMESTIC");
      setSvcDesc("");
      setSvcMin("1");
      setSvcMax("3");
      setSvcFee("0");
      setSvcActive(true);
    }
    setSvcOpen(true);
  };

  const handleSaveSvc = async () => {
    setSaving(true);
    const res = await upsertServiceTypeAction({
      id: svcId,
      name: svcName,
      code: svcCode,
      scope: svcScope,
      description: svcDesc,
      estimatedDaysMin: Number(svcMin),
      estimatedDaysMax: Number(svcMax),
      handlingFee: Number(svcFee),
      isActive: svcActive,
    });
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Service type saved");
    setSvcOpen(false);
    router.refresh();
  };

  const handleSaveWorkflow = async () => {
    setSaving(true);
    const res = await updateWorkflowAction(workflow);
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Status workflow updated");
    router.refresh();
  };

  const handleResetWorkflow = async () => {
    setSaving(true);
    const res = await resetWorkflowAction();
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Workflow restored to defaults");
    router.refresh();
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    const res = await updateProfileAction({
      name: profName,
      phone: profPhone,
    });
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Profile saved");
    router.refresh();
  };

  const handleChangePassword = async () => {
    setSaving(true);
    const res = await changeOwnPasswordAction({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Password updated");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    router.refresh();
  };

  const defaultTab = canViewSettings ? "company" : "profile";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Workspace & Account Settings"
        description="Configure company branding, tracking formats, service types, status workflow, and personal security."
      />

      <Tabs defaultValue={defaultTab} className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          {canViewSettings ? (
            <>
              <TabsTrigger value="company">Company</TabsTrigger>
              <TabsTrigger value="branding">Branding</TabsTrigger>
              <TabsTrigger value="operations">Operations</TabsTrigger>
              <TabsTrigger value="services">Service Types</TabsTrigger>
              <TabsTrigger value="workflow">Workflow</TabsTrigger>
              <TabsTrigger value="payments">Payments</TabsTrigger>
              <TabsTrigger value="bank-accounts">Bank Accounts</TabsTrigger>
            </>
          ) : null}
          <TabsTrigger value="profile">Profile & Theme</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
        </TabsList>

        {canViewSettings ? (
          <>
            {/* COMPANY */}
            <TabsContent value="company">
              <Card className="shadow-xs">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold">
                    Company Information & Registration
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField label="Company Name" required>
                    <Input
                      disabled={!canManageSettings}
                      value={compName}
                      onChange={(e) => setCompName(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Legal Entity Name">
                    <Input
                      disabled={!canManageSettings}
                      value={legalName}
                      onChange={(e) => setLegalName(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Registration Number">
                    <Input
                      disabled={!canManageSettings}
                      value={regNo}
                      onChange={(e) => setRegNo(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Tax / VAT / PAN Number">
                    <Input
                      disabled={!canManageSettings}
                      value={taxId}
                      onChange={(e) => setTaxId(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Public Support Email">
                    <Input
                      type="email"
                      disabled={!canManageSettings}
                      value={compEmail}
                      onChange={(e) => setCompEmail(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Phone">
                    <Input
                      disabled={!canManageSettings}
                      value={compPhone}
                      onChange={(e) => setCompPhone(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Website URL">
                    <Input
                      disabled={!canManageSettings}
                      value={compWeb}
                      onChange={(e) => setCompWeb(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Country" required>
                    <Select
                      disabled={!canManageSettings}
                      value={compCountry}
                      onValueChange={setCompCountry}
                    >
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
                  <FormField label="Street Address">
                    <Input
                      disabled={!canManageSettings}
                      value={compAddr}
                      onChange={(e) => setCompAddr(e.target.value)}
                    />
                  </FormField>
                  <FormField label="City">
                    <Input
                      disabled={!canManageSettings}
                      value={compCity}
                      onChange={(e) => setCompCity(e.target.value)}
                    />
                  </FormField>
                  {canManageSettings ? (
                    <div className="sm:col-span-2">
                      <Button onClick={handleSaveCompany} disabled={saving}>
                        {saving ? (
                          <Loader2 className="mr-1.5 size-4 animate-spin" />
                        ) : null}
                        Save Company Info
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            </TabsContent>

            {/* BRANDING */}
            <TabsContent value="branding">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <Card className="shadow-xs lg:col-span-2">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-semibold">
                      Workspace & Portal Branding
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <FormField label="Primary Brand Color (#RRGGBB)">
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            disabled={!canManageSettings}
                            value={brandPrimary}
                            onChange={(e) =>
                              setBrandPrimary(e.target.value.toUpperCase())
                            }
                            className="h-9 w-12 cursor-pointer rounded border border-border bg-card p-1"
                          />
                          <Input
                            disabled={!canManageSettings}
                            value={brandPrimary}
                            onChange={(e) => setBrandPrimary(e.target.value)}
                            className="font-mono"
                          />
                        </div>
                      </FormField>

                      <FormField label="Secondary Accent Color (#RRGGBB)">
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            disabled={!canManageSettings}
                            value={brandSecondary}
                            onChange={(e) =>
                              setBrandSecondary(e.target.value.toUpperCase())
                            }
                            className="h-9 w-12 cursor-pointer rounded border border-border bg-card p-1"
                          />
                          <Input
                            disabled={!canManageSettings}
                            value={brandSecondary}
                            onChange={(e) => setBrandSecondary(e.target.value)}
                            className="font-mono"
                          />
                        </div>
                      </FormField>
                    </div>

                    {canManageSettings ? (
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <FormField label="Company Logo">
                          <FileUploader
                            value={logoFiles}
                            onChange={setLogoFiles}
                            visibility="PUBLIC"
                            imagesOnly
                            multiple={false}
                            maxFiles={1}
                            label="Upload Logo"
                          />
                        </FormField>
                        <FormField label="Portal Favicon">
                          <FileUploader
                            value={faviconFiles}
                            onChange={setFaviconFiles}
                            visibility="PUBLIC"
                            imagesOnly
                            multiple={false}
                            maxFiles={1}
                            label="Upload Favicon"
                          />
                        </FormField>
                      </div>
                    ) : null}

                    <FormField label="Public Tracking Portal Headline">
                      <Input
                        disabled={!canManageSettings}
                        value={portalHeadline}
                        onChange={(e) => setPortalHeadline(e.target.value)}
                      />
                    </FormField>

                    <FormField label="Public Tracking Portal Tagline">
                      <Textarea
                        rows={2}
                        disabled={!canManageSettings}
                        value={portalTagline}
                        onChange={(e) => setPortalTagline(e.target.value)}
                      />
                    </FormField>

                    <FormField label="Booking Receipt Footer Text">
                      <Input
                        disabled={!canManageSettings}
                        value={receiptFooter}
                        onChange={(e) => setReceiptFooter(e.target.value)}
                      />
                    </FormField>

                    {canManageSettings ? (
                      <Button onClick={handleSaveBranding} disabled={saving}>
                        Save Branding
                      </Button>
                    ) : null}
                  </CardContent>
                </Card>

                <Card className="h-fit shadow-xs">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold">
                      Live Theme Preview
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4 text-xs">
                    <div className="space-y-2 rounded-lg border border-border p-4">
                      <button
                        type="button"
                        style={{ backgroundColor: brandPrimary }}
                        className="rounded-md px-3.5 py-2 text-xs font-semibold text-white"
                      >
                        Primary Action Button
                      </button>
                      <div
                        style={{
                          backgroundColor: `${brandPrimary}18`,
                          color: brandPrimary,
                        }}
                        className="rounded-md px-3 py-1.5 font-medium"
                      >
                        Active Sidebar Navigation Item
                      </div>
                      <p
                        style={{ color: brandSecondary }}
                        className="font-mono font-semibold underline"
                      >
                        SWR2612000042 (Secondary Link)
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            {/* OPERATIONS */}
            <TabsContent value="operations">
              <Card className="shadow-xs">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold">
                    Locale, Units, Tracking Format & Tax Rules
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField label="Default Currency">
                    <Select
                      disabled={!canManageSettings}
                      value={currency}
                      onValueChange={setCurrency}
                    >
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

                  <FormField label="Workspace Timezone">
                    <Select
                      disabled={!canManageSettings}
                      value={timezone}
                      onValueChange={setTimezone}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-72">
                        {timezones.map((tz) => (
                          <SelectItem key={tz} value={tz}>
                            {tz}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>

                  <FormField label="Date Format">
                    <Select
                      disabled={!canManageSettings}
                      value={dateFormat}
                      onValueChange={(v) =>
                        setDateFormat(v as typeof dateFormat)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DATE_FORMAT_OPTIONS.map((d) => (
                          <SelectItem key={d.value} value={d.value}>
                            {d.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>

                  <div className="grid grid-cols-3 gap-2">
                    <FormField label="Weight Unit">
                      <Select
                        disabled={!canManageSettings}
                        value={weightUnit}
                        onValueChange={(v) => setWeightUnit(v as "kg" | "lb")}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="kg">kg</SelectItem>
                          <SelectItem value="lb">lb</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormField>
                    <FormField label="Dim Unit">
                      <Select
                        disabled={!canManageSettings}
                        value={dimensionUnit}
                        onValueChange={(v) =>
                          setDimensionUnit(v as "cm" | "in")
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="cm">cm</SelectItem>
                          <SelectItem value="in">in</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormField>
                    <FormField label="Vol. Divisor">
                      <Input
                        type="number"
                        disabled={!canManageSettings}
                        value={volumetricDivisor}
                        onChange={(e) => setVolumetricDivisor(e.target.value)}
                      />
                    </FormField>
                  </div>

                  <FormField label="Tracking Prefix">
                    <Input
                      disabled={!canManageSettings}
                      value={trackingPrefix}
                      onChange={(e) =>
                        setTrackingPrefix(e.target.value.toUpperCase())
                      }
                      className="font-mono"
                    />
                  </FormField>

                  <FormField
                    label="Tracking Format Pattern"
                    description={`Preview: ${trackingPreview} · Tokens: {PREFIX} {BRANCH} {YYYY} {YY} {MM} {DD} {SEQ:6}`}
                  >
                    <Input
                      disabled={!canManageSettings}
                      value={trackingFormat}
                      onChange={(e) => setTrackingFormat(e.target.value)}
                      className="font-mono"
                    />
                  </FormField>

                  <div className="flex items-center justify-between rounded border border-border p-3">
                    <div>
                      <p className="text-xs font-medium">Enable Tax</p>
                      <p className="text-[11px] text-muted-foreground">
                        Applies tax rate on shipment subtotal
                      </p>
                    </div>
                    <Switch
                      disabled={!canManageSettings}
                      checked={taxEnabled}
                      onCheckedChange={setTaxEnabled}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <FormField label="Tax Label">
                      <Input
                        disabled={!canManageSettings || !taxEnabled}
                        value={taxLabel}
                        onChange={(e) => setTaxLabel(e.target.value)}
                      />
                    </FormField>
                    <FormField label="Tax Rate (%)">
                      <Input
                        type="number"
                        step="0.01"
                        disabled={!canManageSettings || !taxEnabled}
                        value={taxRate}
                        onChange={(e) => setTaxRate(e.target.value)}
                      />
                    </FormField>
                  </div>

                  <FormField label="Customer Duplicate Matching Rule">
                    <Select
                      disabled={!canManageSettings}
                      value={customerMatchRule}
                      onValueChange={(v) =>
                        setCustomerMatchRule(v as typeof customerMatchRule)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PHONE_OR_EMAIL">
                          Phone or Email
                        </SelectItem>
                        <SelectItem value="PHONE">Phone Only</SelectItem>
                        <SelectItem value="EMAIL">Email Only</SelectItem>
                        <SelectItem value="NONE">Disabled</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormField>

                  <div className="flex items-center justify-between rounded border border-border p-3">
                    <div>
                      <p className="text-xs font-medium">
                        Block Duplicate Customer Creation
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Strictly prevent duplicate accounts
                      </p>
                    </div>
                    <Switch
                      disabled={!canManageSettings}
                      checked={blockDuplicates}
                      onCheckedChange={setBlockDuplicates}
                    />
                  </div>

                  {canManageSettings ? (
                    <div className="sm:col-span-2">
                      <Button onClick={handleSaveOperations} disabled={saving}>
                        Save Operational Settings
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            </TabsContent>

            {/* SERVICE TYPES */}
            <TabsContent value="services" className="space-y-3">
              {canManageSettings ? (
                <div className="flex justify-end">
                  <Button size="sm" onClick={() => openSvcModal()}>
                    <Plus className="mr-1.5 size-4" />
                    Add Service Type
                  </Button>
                </div>
              ) : null}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {serviceTypes.map((svc) => (
                  <Card key={svc.id} className="shadow-xs">
                    <CardContent className="flex items-start justify-between p-4 text-xs">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold">
                            {svc.name}
                          </span>
                          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                            {svc.code}
                          </span>
                          <StatusBadge
                            status={svc.isActive ? "ACTIVE" : "INACTIVE"}
                          />
                        </div>
                        <p className="text-muted-foreground">
                          {svc.scope} · {svc.estimatedDaysMin}–
                          {svc.estimatedDaysMax} days · Handling:{" "}
                          <Money
                            amount={svc.handlingFee}
                            currency={settings.currency}
                          />
                        </p>
                      </div>
                      {canManageSettings ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => openSvcModal(svc)}
                        >
                          <Edit className="mr-1 size-3" />
                          Edit
                        </Button>
                      ) : null}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </TabsContent>

            {/* WORKFLOW */}
            <TabsContent value="workflow" className="space-y-4">
              {workflowErrors.length > 0 ? (
                <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  {workflowErrors.map((e) => (
                    <p key={e}>• {e}</p>
                  ))}
                </div>
              ) : null}

              <div className="space-y-3">
                {SHIPMENT_STATUS_ORDER.map((status) => {
                  const node = workflow[status];
                  const isTerminal = TERMINAL_STATUSES.includes(status);
                  const isLockedEnabled =
                    status === "BOOKED" || status === "DELIVERED";

                  return (
                    <Card key={status} className="shadow-xs">
                      <CardContent className="space-y-3 p-4 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold">
                              {status}
                            </span>
                            <Input
                              disabled={!canManageSettings}
                              value={node.label}
                              onChange={(e) =>
                                setWorkflow((prev) => ({
                                  ...prev,
                                  [status]: {
                                    ...prev[status],
                                    label: e.target.value,
                                  },
                                }))
                              }
                              className="h-8 w-52 text-xs"
                            />
                          </div>

                          <div className="flex items-center gap-4">
                            <label className="flex items-center gap-1.5">
                              <span>Public</span>
                              <Switch
                                disabled={!canManageSettings}
                                checked={node.publicVisible}
                                onCheckedChange={(checked) =>
                                  setWorkflow((prev) => ({
                                    ...prev,
                                    [status]: {
                                      ...prev[status],
                                      publicVisible: checked,
                                    },
                                  }))
                                }
                              />
                            </label>
                            <label className="flex items-center gap-1.5">
                              <span>Enabled</span>
                              <Switch
                                disabled={!canManageSettings || isLockedEnabled}
                                checked={node.enabled}
                                onCheckedChange={(checked) =>
                                  setWorkflow((prev) => ({
                                    ...prev,
                                    [status]: {
                                      ...prev[status],
                                      enabled: checked,
                                    },
                                  }))
                                }
                              />
                            </label>
                          </div>
                        </div>

                        {!isTerminal && node.enabled ? (
                          <div className="border-t border-border pt-2.5">
                            <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                              Permitted Next Transitions:
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {SHIPMENT_STATUS_ORDER.filter(
                                (t) => t !== status && workflow[t]?.enabled
                              ).map((target) => {
                                const checked =
                                  node.transitions.includes(target);
                                return (
                                  <label
                                    key={target}
                                    className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-border bg-muted/30 px-2 py-1 text-[11px]"
                                  >
                                    <input
                                      type="checkbox"
                                      disabled={!canManageSettings}
                                      checked={checked}
                                      onChange={(e) => {
                                        const nextTransitions = e.target.checked
                                          ? [...node.transitions, target]
                                          : node.transitions.filter(
                                              (x) => x !== target
                                            );
                                        setWorkflow((prev) => ({
                                          ...prev,
                                          [status]: {
                                            ...prev[status],
                                            transitions: nextTransitions,
                                          },
                                        }));
                                      }}
                                      className="size-3.5 accent-primary"
                                    />
                                    <span>{workflow[target].label}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              {canManageSettings ? (
                <div className="flex items-center gap-2">
                  <Button
                    onClick={handleSaveWorkflow}
                    disabled={saving || workflowErrors.length > 0}
                  >
                    Save Workflow
                  </Button>
                  <Button
                    variant="outline"
                    onClick={handleResetWorkflow}
                    disabled={saving}
                  >
                    <RotateCcw className="mr-1.5 size-3.5" />
                    Reset Defaults
                  </Button>
                </div>
              ) : null}
            </TabsContent>

            <PaymentSettingsTabs
              paymentSettings={paymentSettings}
              bankAccounts={bankAccounts}
              canManageSettings={canManageSettings}
            />
          </>
        ) : null}

        {/* PROFILE & APPEARANCE */}
        <TabsContent value="profile">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card className="shadow-xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">
                  Personal Profile
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3.5">
                <FormField label="Email">
                  <Input value={profile.email} disabled />
                </FormField>
                <FormField label="Full Name" required>
                  <Input
                    value={profName}
                    onChange={(e) => setProfName(e.target.value)}
                  />
                </FormField>
                <FormField label="Phone">
                  <Input
                    value={profPhone}
                    onChange={(e) => setProfPhone(e.target.value)}
                  />
                </FormField>
                <Button onClick={handleSaveProfile} disabled={saving}>
                  Save Profile
                </Button>
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">
                  Interface Appearance
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <FormField label="Color Theme">
                  <Select
                    value={theme ?? "light"}
                    onValueChange={(v) => setTheme(v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="light">Light (Default)</SelectItem>
                      <SelectItem value="dark">Dark</SelectItem>
                      <SelectItem value="system">System Preference</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* SECURITY */}
        <TabsContent value="security">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="shadow-xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">
                  Change Password
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <FormField label="Current Password" required>
                  <Input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                </FormField>
                <FormField label="New Password (min 8 chars)" required>
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </FormField>
                <FormField label="Confirm New Password" required>
                  <Input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </FormField>
                <Button
                  onClick={handleChangePassword}
                  disabled={saving || newPassword.length < 8}
                >
                  Update Password
                </Button>
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">
                  Active Sessions
                </CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-border text-xs">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 font-medium">
                        <Shield className="size-3.5 text-muted-foreground" />
                        <span className="truncate">
                          {s.ip ?? "Local session"}
                        </span>
                        {s.isCurrent ? (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            Current
                          </span>
                        ) : null}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        Last active:{" "}
                        <DateText
                          value={s.lastSeenAt}
                          timezone={settings.timezone}
                          dateFormat={settings.dateFormat}
                          withTime
                        />
                      </p>
                    </div>
                    {!s.isCurrent ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-destructive"
                        onClick={async () => {
                          const res = await revokeOwnSessionAction(s.id);
                          if (res.ok) {
                            toast.success("Session revoked");
                            router.refresh();
                          }
                        }}
                      >
                        <Trash2 className="mr-1 size-3.5" />
                        Revoke
                      </Button>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* Service Type Dialog */}
      <Dialog open={svcOpen} onOpenChange={setSvcOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {svcId ? "Edit Service Type" : "Add Service Type"}
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 py-2 sm:grid-cols-2">
            <FormField label="Name" required>
              <Input
                value={svcName}
                onChange={(e) => setSvcName(e.target.value)}
              />
            </FormField>
            <FormField label="Code" required>
              <Input
                value={svcCode}
                onChange={(e) => setSvcCode(e.target.value.toUpperCase())}
                className="font-mono"
              />
            </FormField>
            <FormField label="Scope">
              <Select
                value={svcScope}
                onValueChange={(v) =>
                  setSvcScope(v as "DOMESTIC" | "INTERNATIONAL")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="DOMESTIC">Domestic</SelectItem>
                  <SelectItem value="INTERNATIONAL">International</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField label={`Handling Fee (${settings.currency})`}>
              <Input
                type="number"
                step="0.01"
                value={svcFee}
                onChange={(e) => setSvcFee(e.target.value)}
              />
            </FormField>
            <FormField label="Est. Min Days">
              <Input
                type="number"
                min="0"
                value={svcMin}
                onChange={(e) => setSvcMin(e.target.value)}
              />
            </FormField>
            <FormField label="Est. Max Days">
              <Input
                type="number"
                min="0"
                value={svcMax}
                onChange={(e) => setSvcMax(e.target.value)}
              />
            </FormField>
            <FormField label="Description" className="sm:col-span-2">
              <Input
                value={svcDesc}
                onChange={(e) => setSvcDesc(e.target.value)}
              />
            </FormField>
            <div className="flex items-center justify-between rounded border border-border p-2.5 sm:col-span-2">
              <span className="text-xs font-medium">Active</span>
              <Switch checked={svcActive} onCheckedChange={setSvcActive} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSvcOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveSvc} disabled={saving}>
              Save Service
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
