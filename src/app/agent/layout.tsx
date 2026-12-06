import * as React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogOut, Truck } from "lucide-react";
import { requireTenantAuth } from "@/server/auth/context";
import { getDefaultLandingRoute } from "@/server/rbac/permissions";
import { logoutAction } from "@/server/actions/auth";
import { buildBrandCssVariables } from "@/lib/brand-style";
import { Button } from "@/components/ui/button";

export default async function AgentMobileLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireTenantAuth();
  if (!ctx.permissions.has("delivery.perform")) {
    redirect(getDefaultLandingRoute(ctx.role));
  }

  const brandCss = buildBrandCssVariables(
    ctx.settings.brandPrimary,
    ctx.settings.brandSecondary
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <style dangerouslySetInnerHTML={{ __html: brandCss }} />
      <header className="sticky top-0 z-30 border-b border-border bg-card">
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between px-4">
          <Link href="/agent" className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Truck className="size-4" />
            </span>
            <div className="leading-tight">
              <p className="text-sm font-bold">{ctx.userName}</p>
              <p className="text-[11px] text-muted-foreground">
                {ctx.branchName ?? ctx.company.name}
              </p>
            </div>
          </Link>

          <form action={logoutAction}>
            <Button variant="outline" size="sm" className="h-9 px-3 text-xs">
              <LogOut className="mr-1.5 size-3.5" />
              Sign out
            </Button>
          </form>
        </div>
      </header>

      <main className="mx-auto max-w-xl p-4">{children}</main>
    </div>
  );
}
