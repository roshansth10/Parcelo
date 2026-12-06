import * as React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogOut, Package } from "lucide-react";
import { requireTenantAuth } from "@/server/auth/context";
import { getDefaultLandingRoute } from "@/server/rbac/permissions";
import { logoutAction } from "@/server/actions/auth";
import { buildBrandCssVariables } from "@/lib/brand-style";
import { Button } from "@/components/ui/button";

export default async function CustomerPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireTenantAuth();
  if (ctx.role !== "CUSTOMER") {
    redirect(getDefaultLandingRoute(ctx.role));
  }

  const brandCss = buildBrandCssVariables(
    ctx.settings.brandPrimary,
    ctx.settings.brandSecondary
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <style dangerouslySetInnerHTML={{ __html: brandCss }} />
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <Link href="/my" className="flex items-center gap-2 font-semibold">
            <Package className="size-4 text-primary" />
            <span>{ctx.company.name} — My Shipments</span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-muted-foreground sm:inline">
              {ctx.userName}
            </span>
            <form action={logoutAction}>
              <Button variant="outline" size="sm" className="h-8 text-xs">
                <LogOut className="mr-1.5 size-3.5" />
                Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl p-4 sm:p-6">{children}</main>
    </div>
  );
}
