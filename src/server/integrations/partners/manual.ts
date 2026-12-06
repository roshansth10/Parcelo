import { buildExternalTrackingUrl } from "@/lib/format";
import type { PartnerTrackingProvider, PartnerTrackingResult } from "./types";

export class ManualTrackingProvider implements PartnerTrackingProvider {
  readonly code = "MANUAL";
  readonly label = "Manual tracking — no API integration configured";

  async getTrackingStatus(params: {
    awbNumber: string | null;
    trackingUrlTemplate: string | null;
  }): Promise<PartnerTrackingResult> {
    return {
      mode: "MANUAL",
      configured: false,
      message: this.label,
      externalUrl: buildExternalTrackingUrl(
        params.trackingUrlTemplate,
        params.awbNumber
      ),
    };
  }
}
