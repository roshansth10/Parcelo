import { notFound } from "next/navigation";
import {
  AlertCircle,
  Check,
  ExternalLink,
  MapPin,
  PackageSearch,
  Search,
} from "lucide-react";
import { getRequestMeta } from "@/server/auth/session";
import { checkRateLimit } from "@/server/security/rate-limit";
import { getPublicCompanyBySlug } from "@/server/services/companies";
import { lookupPublicTracking } from "@/server/services/tracking";
import { MAIN_TRACKING_PATH, getCountryName } from "@/lib/constants";
import { RateLimitedError } from "@/server/errors";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText } from "@/components/app/money-date";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export const metadata = {
  title: "Track Shipment",
};

const EXCEPTION_STATUSES = new Set([
  "DELIVERY_FAILED",
  "ON_HOLD",
  "RETURNED",
  "CANCELLED",
]);

export default async function PublicTrackPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const sp = await props.searchParams;
  const company = await getPublicCompanyBySlug(slug);
  if (!company) notFound();

  const trackingNumber = typeof sp.n === "string" ? sp.n.trim() : "";

  let rateLimited = false;
  let result: Awaited<ReturnType<typeof lookupPublicTracking>> = null;

  if (trackingNumber) {
    try {
      const meta = await getRequestMeta();
      checkRateLimit(`pubtrack:${meta.ip ?? "unknown"}`, 30, 60 * 1000);
      result = await lookupPublicTracking(company.slug, trackingNumber);
    } catch (err) {
      if (err instanceof RateLimitedError) {
        rateLimited = true;
      } else {
        throw err;
      }
    }
  }

  const currentStepIdx = result
    ? MAIN_TRACKING_PATH.indexOf(result.currentStatus)
    : -1;
  const isException = result
    ? EXCEPTION_STATUSES.has(result.currentStatus)
    : false;

  // For exceptions, find the furthest main-path step reached in events
  let reachedStepIdx = currentStepIdx;
  if (result && reachedStepIdx === -1) {
    for (const ev of result.events) {
      const idx = MAIN_TRACKING_PATH.indexOf(ev.status);
      if (idx > reachedStepIdx) reachedStepIdx = idx;
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:py-10">
      <Card className="shadow-xs">
        <CardContent className="p-4 sm:p-5">
          <form
            action={`/c/${company.slug}/track`}
            method="get"
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                name="n"
                defaultValue={trackingNumber}
                required
                placeholder="Enter tracking number..."
                className="h-10 pl-9 font-mono"
              />
            </div>
            <Button type="submit" className="h-10 px-5">
              Track
            </Button>
          </form>
        </CardContent>
      </Card>

      {rateLimited ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center text-sm text-destructive">
          Too many tracking lookups. Please wait a minute and try again.
        </div>
      ) : trackingNumber && !result ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-card p-10 text-center shadow-xs">
          <PackageSearch className="mb-3 size-8 text-muted-foreground" />
          <h2 className="text-base font-semibold">Shipment not found</h2>
          <p className="mt-1 max-w-md text-xs text-muted-foreground">
            We couldn&apos;t find a shipment matching{" "}
            <span className="font-mono font-semibold text-foreground">
              {trackingNumber}
            </span>
            . Verify the tracking number on your booking receipt and try again.
          </p>
        </div>
      ) : result ? (
        <div className="space-y-5">
          {/* Summary Card */}
          <Card className="shadow-xs">
            <CardHeader className="flex flex-col gap-2 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                  Tracking Number
                </p>
                <p className="font-mono text-xl font-bold text-foreground">
                  {result.trackingNumber}
                </p>
              </div>
              <StatusBadge
                status={result.currentStatus}
                label={result.statusLabel}
                className="text-xs px-2.5 py-1"
              />
            </CardHeader>
            <CardContent className="space-y-5 pt-5">
              <div className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
                <div>
                  <p className="text-muted-foreground">Origin</p>
                  <p className="mt-0.5 font-semibold text-foreground">
                    {result.originCity}, {getCountryName(result.originCountry)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Destination</p>
                  <p className="mt-0.5 font-semibold text-foreground">
                    {result.destinationCity},{" "}
                    {getCountryName(result.destinationCountry)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Booking Date</p>
                  <p className="mt-0.5 font-semibold text-foreground">
                    <DateText
                      value={result.bookingDate}
                      timezone={result.timezone}
                      dateFormat={result.dateFormat}
                    />
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">
                    {result.deliveredAt ? "Delivered On" : "Estimated Delivery"}
                  </p>
                  <p className="mt-0.5 font-semibold text-foreground">
                    <DateText
                      value={result.deliveredAt ?? result.estimatedDeliveryDate}
                      timezone={result.timezone}
                      dateFormat={result.dateFormat}
                    />
                  </p>
                </div>
              </div>

              {result.latestLocation ? (
                <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
                  <MapPin className="size-4 shrink-0 text-[var(--brand-secondary)]" />
                  <span>
                    Latest recorded location:{" "}
                    <strong className="font-semibold">
                      {result.latestLocation}
                    </strong>{" "}
                    · {result.serviceName} ({result.pieces}{" "}
                    {result.pieces === 1 ? "piece" : "pieces"})
                  </span>
                </div>
              ) : null}

              {isException ? (
                <div className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>
                    Current status: <strong>{result.statusLabel}</strong>. Check
                    the event history below or contact {company.name} support
                    for assistance.
                  </span>
                </div>
              ) : null}

              {/* Progress Stepper */}
              <div className="pt-2">
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-9">
                  {MAIN_TRACKING_PATH.map((step, idx) => {
                    const completed = idx <= reachedStepIdx;
                    const isCurrent =
                      !isException && idx === currentStepIdx;
                    return (
                      <div
                        key={step}
                        className="flex flex-col items-center text-center"
                      >
                        <div
                          className={cn(
                            "flex size-6 items-center justify-center rounded-full border text-[10px] font-bold",
                            completed
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-muted text-muted-foreground",
                            isCurrent && "ring-4 ring-primary/20"
                          )}
                        >
                          {completed ? <Check className="size-3.5" /> : idx + 1}
                        </div>
                        <span
                          className={cn(
                            "mt-1.5 line-clamp-2 text-[10px] leading-tight",
                            completed
                              ? "font-medium text-foreground"
                              : "text-muted-foreground"
                          )}
                        >
                          {result.workflowLabels[step] ?? step}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* International Partner Info */}
          {result.internationalPartner ? (
            <Card className="shadow-xs">
              <CardContent className="flex flex-col justify-between gap-2 p-4 text-xs sm:flex-row sm:items-center">
                <div>
                  <p className="font-semibold text-foreground">
                    International Carrier:{" "}
                    {result.internationalPartner.partnerName}
                  </p>
                  {result.internationalPartner.awbNumber ? (
                    <p className="font-mono text-muted-foreground">
                      Partner AWB: {result.internationalPartner.awbNumber}
                    </p>
                  ) : null}
                </div>
                {result.internationalPartner.externalTrackingUrl ? (
                  <Button asChild variant="outline" size="sm" className="h-8 text-xs">
                    <a
                      href={result.internationalPartner.externalTrackingUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Track on Carrier Site
                      <ExternalLink className="ml-1.5 size-3.5" />
                    </a>
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {/* Public Event Timeline */}
          <Card className="shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">
                Shipment Event History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {result.events.length === 0 ? (
                <p className="py-4 text-xs text-muted-foreground">
                  No tracking scans published yet.
                </p>
              ) : (
                <ol className="space-y-4 border-l border-border pl-5">
                  {result.events.map((ev, idx) => (
                    <li key={ev.id} className="relative text-[13px]">
                      <span
                        className={
                          idx === 0
                            ? "absolute top-1 -left-[25px] size-2.5 rounded-full bg-primary ring-4 ring-primary/15"
                            : "absolute top-1.5 -left-[24px] size-2 rounded-full bg-muted-foreground/60"
                        }
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">
                          {ev.statusLabel}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          <DateText
                            value={ev.createdAt}
                            timezone={result.timezone}
                            dateFormat={result.dateFormat}
                            withTime
                          />
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {ev.location}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
