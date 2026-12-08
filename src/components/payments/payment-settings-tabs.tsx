"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  CheckCircle2,
  Edit,
  KeyRound,
  Loader2,
  Plus,
  PlugZap,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { PaymentGatewayMode } from "@prisma/client";
import {
  deleteBankAccountAction,
  testKhaltiConnectionAction,
  updatePaymentSettingsAction,
  upsertBankAccountAction,
} from "@/server/actions/payments";
import type {
  AdminPaymentSettingsDTO,
  BankAccountDTO,
} from "@/server/services/payments";
import {
  NEPAL_BANK_LABELS,
  SUPPORTED_NEPAL_BANKS,
  type SupportedNepalBankCode,
} from "@/lib/validators/payment";
import { FormField } from "@/components/app/form-field";
import {
  FileUploader,
  type UploadedFileItem,
} from "@/components/app/file-uploader";
import { StatusBadge } from "@/components/app/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { TabsContent } from "@/components/ui/tabs";

export interface PaymentSettingsTabsProps {
  paymentSettings: AdminPaymentSettingsDTO;
  bankAccounts: BankAccountDTO[];
  canManageSettings: boolean;
}

export function PaymentSettingsTabs({
  paymentSettings,
  bankAccounts,
  canManageSettings,
}: PaymentSettingsTabsProps) {
  const router = useRouter();

  // Gateway settings state
  const [mode, setMode] = React.useState<PaymentGatewayMode>(
    paymentSettings.mode
  );
  const [khaltiEnabled, setKhaltiEnabled] = React.useState(
    paymentSettings.khaltiEnabled
  );
  const [bankTransferEnabled, setBankTransferEnabled] = React.useState(
    paymentSettings.bankTransferEnabled
  );
  const [khaltiSecretInput, setKhaltiSecretInput] = React.useState("");
  const [khaltiProbeResult, setKhaltiProbeResult] = React.useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [ttlHours, setTtlHours] = React.useState(
    String(paymentSettings.paymentLinkTtlHours)
  );
  const [requirePaymentBeforeConfirm, setRequirePaymentBeforeConfirm] =
    React.useState(paymentSettings.requirePaymentBeforeConfirm);
  const [pendingPaymentExpiryMinutes, setPendingPaymentExpiryMinutes] =
    React.useState(String(paymentSettings.pendingPaymentExpiryMinutes));
  const [savingSettings, setSavingSettings] = React.useState(false);
  const [testingKhalti, setTestingKhalti] = React.useState(false);

  // Bank account dialog state
  const [bankDialogOpen, setBankDialogOpen] = React.useState(false);
  const [editingBankId, setEditingBankId] = React.useState<string | undefined>(
    undefined
  );
  const [bankCode, setBankCode] =
    React.useState<SupportedNepalBankCode>("NABIL_BANK");
  const [accountName, setAccountName] = React.useState("");
  const [accountNumber, setAccountNumber] = React.useState("");
  const [branch, setBranch] = React.useState("");
  const [qrFiles, setQrFiles] = React.useState<UploadedFileItem[]>([]);
  const [bankActive, setBankActive] = React.useState(true);
  const [savingBank, setSavingBank] = React.useState(false);

  const handleSavePaymentSettings = async (clearKhaltiSecret = false) => {
    setSavingSettings(true);
    const res = await updatePaymentSettingsAction({
      mode,
      khaltiEnabled,
      bankTransferEnabled,
      khaltiSecretKey: clearKhaltiSecret ? "" : khaltiSecretInput,
      clearKhaltiSecret,
      paymentLinkTtlHours: Number(ttlHours) || 168,
      requirePaymentBeforeConfirm,
      pendingPaymentExpiryMinutes: Number(pendingPaymentExpiryMinutes) || 60,
    });
    setSavingSettings(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setKhaltiSecretInput("");
    toast.success("Payment gateway settings saved");
    router.refresh();
  };

  const handleTestKhalti = async () => {
    setTestingKhalti(true);
    setKhaltiProbeResult(null);
    const res = await testKhaltiConnectionAction({
      mode,
      unsavedSecretKey: khaltiSecretInput.trim() || undefined,
    });
    setTestingKhalti(false);
    if (!res.ok) {
      setKhaltiProbeResult({ ok: false, message: res.error });
      toast.error(res.error);
      return;
    }
    const msg = `${res.data.statusLabel} (${res.data.mode}: ${res.data.endpoint})`;
    setKhaltiProbeResult({ ok: true, message: msg });
    toast.success(msg);
  };

  const openBankModal = (acc?: BankAccountDTO) => {
    if (acc) {
      setEditingBankId(acc.id);
      setBankCode(acc.bank);
      setAccountName(acc.accountName);
      setAccountNumber(acc.accountNumber);
      setBranch(acc.branch);
      setBankActive(acc.isActive);
      setQrFiles(
        acc.qrFileId
          ? [
              {
                id: acc.qrFileId,
                originalName: "bank-qr.png",
                mimeType: "image/png",
                size: 1024,
              },
            ]
          : []
      );
    } else {
      setEditingBankId(undefined);
      setBankCode("NABIL_BANK");
      setAccountName("");
      setAccountNumber("");
      setBranch("");
      setBankActive(true);
      setQrFiles([]);
    }
    setBankDialogOpen(true);
  };

  const handleSaveBank = async () => {
    setSavingBank(true);
    const res = await upsertBankAccountAction({
      id: editingBankId,
      bank: bankCode,
      accountName,
      accountNumber,
      branch,
      qrFileId: qrFiles[0]?.id ?? null,
      isActive: bankActive,
    });
    setSavingBank(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      editingBankId ? "Bank account updated" : "Bank account added"
    );
    setBankDialogOpen(false);
    router.refresh();
  };

  const handleDeleteBank = async (id: string) => {
    const res = await deleteBankAccountAction(id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      res.data.deactivated
        ? "Bank account has payment history and was marked inactive"
        : "Bank account removed"
    );
    router.refresh();
  };

  return (
    <>
      {/* PAYMENTS TAB */}
      <TabsContent value="payments">
        <Card className="shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="text-sm font-semibold">
                Online Payment Gateways & Checkout Links
              </CardTitle>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Configure Khalti ePayment (KPG-2) and Bank Transfer collection
                for NPR shipments. Secrets are encrypted at rest with
                AES-256-GCM.
              </p>
            </div>
            <Badge
              variant="outline"
              className={
                mode === "LIVE"
                  ? "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                  : "border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
              }
            >
              {mode === "LIVE" ? "LIVE MODE" : "SANDBOX MODE"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label="Gateway Environment Mode">
                <Select
                  disabled={!canManageSettings}
                  value={mode}
                  onValueChange={(v) => setMode(v as PaymentGatewayMode)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SANDBOX">
                      Sandbox / Test (dev.khalti.com)
                    </SelectItem>
                    <SelectItem value="LIVE">
                      Live / Production (khalti.com)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </FormField>

              <FormField label="Public Payment Link Expiry (Hours)">
                <Input
                  type="number"
                  min={1}
                  max={720}
                  disabled={!canManageSettings}
                  value={ttlHours}
                  onChange={(e) => setTtlHours(e.target.value)}
                />
              </FormField>
            </div>

            <div className="space-y-4 rounded-lg border border-border p-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold">
                    Khalti Digital Wallet & ePayment (KPG-2)
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Accept Khalti Wallet, Mobile Banking, eBanking, connectIPS,
                    and SCT/VISA cards.
                  </p>
                </div>
                <Switch
                  disabled={!canManageSettings}
                  checked={khaltiEnabled}
                  onCheckedChange={setKhaltiEnabled}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField
                  label="Khalti Secret Key (live_secret_key)"
                  description={
                    paymentSettings.khaltiSecretMasked
                      ? `Configured: ${paymentSettings.khaltiSecretMasked} (${paymentSettings.hasKhaltiSecretInDb ? "encrypted workspace key" : "env KHALTI_SECRET_KEY"})`
                      : "Not configured yet"
                  }
                >
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      type="password"
                      autoComplete="new-password"
                      disabled={!canManageSettings}
                      value={khaltiSecretInput}
                      onChange={(e) => setKhaltiSecretInput(e.target.value)}
                      placeholder={
                        paymentSettings.khaltiSecretMasked
                          ? "Leave blank to keep existing encrypted key"
                          : "Paste Khalti secret key..."
                      }
                      className="pl-8 font-mono text-xs"
                    />
                  </div>
                </FormField>

                <div className="flex flex-wrap items-end gap-2">
                  {canManageSettings ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={testingKhalti}
                        onClick={() => void handleTestKhalti()}
                      >
                        {testingKhalti ? (
                          <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                        ) : (
                          <PlugZap className="mr-1.5 size-3.5" />
                        )}
                        Test Connection
                      </Button>
                      {paymentSettings.hasKhaltiSecretInDb ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={savingSettings}
                          className="text-xs text-destructive"
                          onClick={() => void handleSavePaymentSettings(true)}
                        >
                          Clear Stored Key
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </div>

              {khaltiProbeResult ? (
                <div
                  role="status"
                  className={
                    khaltiProbeResult.ok
                      ? "rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                      : "rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                  }
                >
                  {khaltiProbeResult.message}
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
              <div>
                <p className="text-sm font-semibold">
                  Nepal Bank Transfer (Deposit Slip Verification)
                </p>
                <p className="text-xs text-muted-foreground">
                  Allow customers to transfer to your configured Nabil Bank or
                  Global IME Bank accounts and upload their deposit slip.
                </p>
              </div>
              <Switch
                disabled={!canManageSettings}
                checked={bankTransferEnabled}
                onCheckedChange={setBankTransferEnabled}
              />
            </div>

            <div className="space-y-4 rounded-lg border border-border p-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold">
                    Require online payment before booking is confirmed
                  </p>
                  <p className="text-xs text-muted-foreground">
                    When enabled for NPR bookings, online bookings stay awaiting
                    payment until Khalti verification succeeds. Cash at counter
                    and COD bookings still confirm immediately.
                  </p>
                </div>
                <Switch
                  aria-label="Require online payment before booking is confirmed"
                  disabled={!canManageSettings}
                  checked={requirePaymentBeforeConfirm}
                  onCheckedChange={setRequirePaymentBeforeConfirm}
                />
              </div>

              {requirePaymentBeforeConfirm ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    label="Pending Payment Expiry (Minutes)"
                    description="Unpaid online bookings expire automatically after this window (5 to 10,080 minutes). Note: production Khalti payment links expire in 60 minutes by default."
                  >
                    <Input
                      type="number"
                      min={5}
                      max={10080}
                      disabled={!canManageSettings}
                      value={pendingPaymentExpiryMinutes}
                      onChange={(e) =>
                        setPendingPaymentExpiryMinutes(e.target.value)
                      }
                    />
                  </FormField>
                </div>
              ) : null}
            </div>

            {canManageSettings ? (
              <Button
                type="button"
                disabled={savingSettings}
                onClick={() => void handleSavePaymentSettings(false)}
              >
                {savingSettings ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="mr-2 size-4" />
                )}
                Save Payment Settings
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </TabsContent>

      {/* BANK ACCOUNTS TAB */}
      <TabsContent value="bank-accounts">
        <Card className="shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="text-sm font-semibold">
                Bank Accounts (Nabil Bank & Global IME Bank)
              </CardTitle>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Active accounts are displayed to customers when Bank Transfer is
                enabled.
              </p>
            </div>

            {canManageSettings ? (
              <Button size="sm" onClick={() => openBankModal()}>
                <Plus className="mr-1.5 size-4" />
                Add Bank Account
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            {bankAccounts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border py-10 text-center text-xs text-muted-foreground">
                <Building2 className="mx-auto mb-2 size-6 text-muted-foreground/70" />
                <p>No bank accounts configured yet.</p>
                <p className="mt-0.5">
                  Add your official Nabil Bank or Global IME Bank account to
                  accept bank transfers.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {bankAccounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex flex-col justify-between gap-3 rounded-lg border border-border p-4 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {acc.bankLabel}
                        </span>
                        <StatusBadge
                          status={acc.isActive ? "ACTIVE" : "INACTIVE"}
                        />
                      </div>
                      <p className="font-medium text-foreground">
                        {acc.accountName}
                      </p>
                      <p className="font-mono text-muted-foreground">
                        A/C: {acc.accountNumber} · Branch: {acc.branch}
                      </p>
                    </div>
                    {canManageSettings ? (
                      <div className="flex items-center justify-end gap-2 border-t border-border pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => openBankModal(acc)}
                        >
                          <Edit className="mr-1 size-3" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs text-destructive"
                          onClick={() => void handleDeleteBank(acc.id)}
                        >
                          <Trash2 className="mr-1 size-3" />
                          Remove
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Dialog open={bankDialogOpen} onOpenChange={setBankDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {editingBankId ? "Edit Bank Account" : "Add Bank Account"}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <FormField label="Bank" required>
                <Select
                  value={bankCode}
                  onValueChange={(v) =>
                    setBankCode(v as SupportedNepalBankCode)
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPPORTED_NEPAL_BANKS.map((b) => (
                      <SelectItem key={b} value={b}>
                        {NEPAL_BANK_LABELS[b]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Account Holder Name" required>
                <Input
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder="Company legal account name"
                />
              </FormField>
              <FormField label="Account Number" required>
                <Input
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="Official account number"
                  className="font-mono"
                />
              </FormField>
              <FormField label="Branch" required>
                <Input
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="e.g. Teendhara Branch, Kathmandu"
                />
              </FormField>
              <FormField label="Optional Fonepay / Bank QR Image">
                <FileUploader
                  value={qrFiles}
                  onChange={(items) => setQrFiles(items.slice(-1))}
                  imagesOnly
                  visibility="PUBLIC"
                  label="Upload QR code image"
                />
              </FormField>
              <div className="flex items-center justify-between rounded border border-border p-2.5">
                <span className="text-xs font-medium">Active for checkout</span>
                <Switch checked={bankActive} onCheckedChange={setBankActive} />
              </div>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setBankDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button disabled={savingBank} onClick={() => void handleSaveBank()}>
                {savingBank ? (
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                ) : null}
                Save Bank Account
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </TabsContent>
    </>
  );
}
