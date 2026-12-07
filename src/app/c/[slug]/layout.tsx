import * as React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/server/auth/context";
import { getPublicCompanyBySlug } from "@/server/services/companies";
import { buildBrandCssVariables } from "@/lib/brand-style";
import { Button } from "@/components/ui/button";

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await props.params;
  const company = await getPublicCompanyBySlug(slug);
  if (!company) {
    return { title: "Courier Portal" };
  }
  return {
    title: {
      default: `${company.name} — Track & Ship`,
      template: `%s | ${company.name}`,
    },
    description:
      company.portalTagline ??
      `Track parcels and schedule pickups with ${company.name}.`,
    icons: company.faviconFileId
      ? { icon: `/api/files/${company.faviconFileId}` }
      : undefined,
  };
}

export default async function PublicPortalLayout(props: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await props.params;
  const company = await getPublicCompanyBySlug(slug);
  if (!company) {
    notFound();
  }

  const brandCss = buildBrandCssVariables(
    company.brandPrimary,
    company.brandSecondary
  );

  // Signed-in staff of this same tenant jump straight to the staff dashboard.
  // Anonymous visitors, customers, other tenants' users and agents keep the
  // public portal home, so nobody ever hits a login redirect from the logo.
  const session = await getSession();
  const isTenantStaff =
    session !== null &&
    session.companyId === company.id &&
    session.permissions.has("dashboard.view");
  const logoHref = isTenantStaff ? "/dashboard" : `/c/${company.slug}`;

  const initials = company.name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <style dangerouslySetInnerHTML={{ __html: brandCss }} />

      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur-xs">
        <div className="mx-auto flex h-15 max-w-5xl items-center justify-between gap-4 px-4">
          <Link
            href={logoHref}
            prefetch
            className="flex items-center gap-2.5"
          >
            {company.logoFileId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/files/${company.logoFileId}`}
                alt={company.name}
                className="h-8 w-auto rounded object-contain"
              />
            ) : (
              <span className="flex size-8 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
                {initials}
              </span>
            )}
            <span className="text-base font-bold tracking-tight">
              {company.name}
            </span>
          </Link>

          <nav className="flex items-center gap-2 sm:gap-3">
            <Button asChild variant="ghost" size="sm" className="text-xs">
              <Link href={`/c/${company.slug}/track`}>Track Parcel</Link>
            </Button>
            <Button asChild size="sm" className="text-xs">
              <Link href={`/c/${company.slug}/pickup`}>Request Pickup</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">{props.children}</main>

      <footer className="border-t border-border bg-card py-8 text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-5xl flex-col justify-between gap-4 px-4 sm:flex-row sm:items-center">
          <div>
            <p className="font-semibold text-foreground">{company.name}</p>
            <p>
              {[company.addressLine, company.city, company.phone, company.email]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <p className="text-[11px]">Powered by Parcelo</p>
        </div>
      </footer>
    </div>
  );
}
