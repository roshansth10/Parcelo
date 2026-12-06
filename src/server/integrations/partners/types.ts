export interface PartnerTrackingResult {
  mode: "MANUAL";
  configured: false;
  message: string;
  externalUrl: string | null;
}

export interface PartnerTrackingProvider {
  readonly code: string;
  readonly label: string;
  getTrackingStatus(params: {
    awbNumber: string | null;
    trackingUrlTemplate: string | null;
  }): Promise<PartnerTrackingResult>;
}
