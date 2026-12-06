import { requireSuperAdmin } from "@/server/auth/context";
import {
  getPlatformMetrics,
  listCompanies,
} from "@/server/services/companies";
import { PlatformClient } from "./platform-client";

export const metadata = {
  title: "SaaS Platform Administration",
};

export default async function PlatformPage() {
  const ctx = await requireSuperAdmin();
  const [metrics, companies] = await Promise.all([
    getPlatformMetrics(ctx),
    listCompanies(ctx),
  ]);

  let timezones: string[] = ["UTC", "Asia/Kathmandu", "Australia/Sydney"];
  try {
    timezones = Intl.supportedValuesOf("timeZone");
  } catch {
    // fallback
  }

  return (
    <PlatformClient
      metrics={metrics}
      companies={companies}
      timezones={timezones}
    />
  );
}
