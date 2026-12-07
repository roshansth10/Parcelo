import { requireStaff } from "@/server/auth/context";
import { listOwnSessions, listServiceTypes } from "@/server/services/settings";
import {
  getPaymentSettingsForAdmin,
  listTenantBankAccounts,
} from "@/server/services/payments";
import { prisma } from "@/server/db";
import { SettingsClient } from "./settings-client";

export const metadata = {
  title: "Settings & Branding",
};

export default async function SettingsPage() {
  const ctx = await requireStaff();
  const canViewSettings = ctx.permissions.has("settings.view");
  const canManageSettings = ctx.permissions.has("settings.manage");

  const [userRecord, sessions, serviceTypes, paymentSettings, bankAccounts] =
    await Promise.all([
      prisma.user.findUnique({
        where: { id: ctx.userId },
        select: { name: true, email: true, phone: true },
      }),
      listOwnSessions(ctx),
      canViewSettings ? listServiceTypes(ctx) : Promise.resolve([]),
      canViewSettings
        ? getPaymentSettingsForAdmin(ctx)
        : Promise.resolve({
            mode: "SANDBOX" as const,
            khaltiEnabled: false,
            bankTransferEnabled: false,
            hasKhaltiSecretInDb: false,
            hasKhaltiSecretInEnv: false,
            khaltiSecretMasked: "",
            paymentLinkTtlHours: 168,
            requirePaymentBeforeConfirm: false,
            pendingPaymentExpiryMinutes: 60,
          }),
      canViewSettings ? listTenantBankAccounts(ctx) : Promise.resolve([]),
    ]);

  let timezones: string[] = ["UTC", "Asia/Kathmandu", "Australia/Sydney"];
  try {
    timezones = Intl.supportedValuesOf("timeZone");
  } catch {
    // Fallback list
  }

  return (
    <SettingsClient
      company={ctx.company}
      settings={ctx.settings}
      profile={{
        name: userRecord?.name ?? ctx.userName,
        email: userRecord?.email ?? ctx.userEmail,
        phone: userRecord?.phone ?? "",
      }}
      sessions={sessions}
      serviceTypes={serviceTypes}
      paymentSettings={paymentSettings}
      bankAccounts={bankAccounts}
      timezones={timezones}
      canViewSettings={canViewSettings}
      canManageSettings={canManageSettings}
    />
  );
}
