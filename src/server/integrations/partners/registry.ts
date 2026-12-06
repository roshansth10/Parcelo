import type { IntegrationProvider } from "@prisma/client";
import { ManualTrackingProvider } from "./manual";
import type { PartnerTrackingProvider } from "./types";

const manualProvider = new ManualTrackingProvider();

const registry: Record<IntegrationProvider, PartnerTrackingProvider> = {
  MANUAL: manualProvider,
};

export function getPartnerTrackingProvider(
  provider: IntegrationProvider = "MANUAL"
): PartnerTrackingProvider {
  return registry[provider] ?? manualProvider;
}
