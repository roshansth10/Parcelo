import { requireStaff } from "@/server/auth/context";
import { listOwnSessions, listServiceTypes } from "@/server/services/settings";
import { prisma } from "@/server/db";
import { SettingsClient } from "./settings-client";

export const metadata = {
  title: "Settings & Branding",
};

export default async function SettingsPage() {
  const ctx = await requireStaff();
  const canViewSettings = ctx.permissions.has("settings.view");
  const canManageSettings = ctx.permissions.has("settings.manage");

  const [userRecord, sessions, serviceTypes] = await Promise.all([
    prisma.user.findUnique({
      where: { id: ctx.userId },
      select: { name: true, email: true, phone: true },
    }),
    listOwnSessions(ctx),
    canViewSettings ? listServiceTypes(ctx) : Promise.resolve([]),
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
      timezones={timezones}
      canViewSettings={canViewSettings}
      canManageSettings={canManageSettings}
    />
  );
}
