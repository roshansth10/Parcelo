import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Building2, Globe, Package, Search, Truck } from "lucide-react";
import { getPublicCompanyBySlug } from "@/server/services/companies";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export default async function PublicPortalHomePage(props: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await props.params;
  const company = await getPublicCompanyBySlug(slug);
  if (!company) notFound();

  return (
    <div className="mx-auto max-w-5xl space-y-12 px-4 py-10 sm:py-14">
      {/* Hero + Tracking Bar */}
      <section className="rounded-xl border border-border bg-card p-6 shadow-xs sm:p-10">
        <div className="max-w-2xl space-y-3">
          <span className="inline-block rounded-md border border-border bg-muted px-2.5 py-0.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            Real-Time Parcel Tracking
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {company.portalHeadline ?? `Ship & Track with ${company.name}`}
          </h1>
          <p className="text-sm text-muted-foreground">
            {company.portalTagline ??
              "Enter your tracking number below to inspect live hub scans and delivery progress."}
          </p>
        </div>

        <form
          action={`/c/${company.slug}/track`}
          method="get"
          className="mt-6 flex max-w-xl flex-col gap-2.5 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              name="n"
              required
              placeholder="Enter tracking number..."
              className="h-11 pl-9 font-mono text-sm"
            />
          </div>
          <Button type="submit" className="h-11 px-6">
            Track Shipment
          </Button>
        </form>
      </section>

      {/* Active Services */}
      {company.services.length > 0 ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold">Shipping Services</h2>
              <p className="text-xs text-muted-foreground">
                Domestic and international delivery options offered by{" "}
                {company.name}.
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href={`/c/${company.slug}/pickup`}>
                Schedule Pickup <ArrowRight className="ml-1.5 size-3.5" />
              </Link>
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {company.services.map((svc) => (
              <Card key={svc.id} className="shadow-xs">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-semibold">
                    {svc.name}
                  </CardTitle>
                  {svc.scope === "INTERNATIONAL" ? (
                    <Globe className="size-4 text-[var(--brand-secondary)]" />
                  ) : (
                    <Truck className="size-4 text-primary" />
                  )}
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-muted-foreground">
                  <p>
                    {svc.description ??
                      `${svc.scope === "INTERNATIONAL" ? "International" : "Domestic"} courier delivery service.`}
                  </p>
                  <p className="font-medium text-foreground">
                    Transit estimate: {svc.estimatedDaysMin}–
                    {svc.estimatedDaysMax} business days
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      {/* Branch Network + Pickup CTA */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <h2 className="text-lg font-semibold">Service Locations</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {company.branches.map((b) => (
              <div
                key={b.id}
                className="rounded-lg border border-border bg-card p-3.5 text-xs shadow-xs"
              >
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <Building2 className="size-3.5 text-muted-foreground" />
                  <span>{b.name}</span>
                  {b.isHub ? (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                      Hub
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-muted-foreground">
                  {b.addressLine}, {b.city}
                </p>
                {b.phone ? (
                  <p className="mt-0.5 font-mono text-muted-foreground">
                    {b.phone}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </div>

        <Card className="flex flex-col justify-between shadow-xs">
          <CardHeader>
            <div className="mb-2 flex size-9 items-center justify-center rounded-md bg-primary/10 text-primary">
              <Package className="size-5" />
            </div>
            <CardTitle className="text-base font-semibold">
              Need a Doorstep Pickup?
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs text-muted-foreground">
            <p>
              Submit your pickup address and parcel details online. Our booking
              team will confirm collection at your preferred window.
            </p>
            <Button asChild className="w-full">
              <Link href={`/c/${company.slug}/pickup`}>Request a Pickup</Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
