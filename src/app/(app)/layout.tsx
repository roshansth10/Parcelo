import * as React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireAuth } from "@/server/auth/context";
import {
  getDefaultLandingRoute,
  ROLE_LABELS,
} from "@/server/rbac/permissions";
import { buildBrandCssVariables } from "@/lib/brand-style";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app/app-sidebar";
import { Topbar } from "@/components/app/topbar";

export default async function AppShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireAuth();

  if (
    ctx.role === "SUPER_ADMIN" ||
    ctx.role === "DELIVERY_AGENT" ||
    ctx.role === "CUSTOMER" ||
    !ctx.company ||
    !ctx.settings
  ) {
    redirect(getDefaultLandingRoute(ctx.role));
  }

  const cookieStore = await cookies();
  const sidebarCookie = cookieStore.get("sidebar_state");
  const defaultOpen = sidebarCookie ? sidebarCookie.value !== "false" : true;

  const brandCss = buildBrandCssVariables(
    ctx.settings.brandPrimary,
    ctx.settings.brandSecondary
  );

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: brandCss }} />
      <SidebarProvider defaultOpen={defaultOpen}>
        <AppSidebar
          companyName={ctx.company.name}
          companySlug={ctx.company.slug}
          branchName={ctx.branchName}
          logoFileId={ctx.settings.logoFileId}
          permissions={Array.from(ctx.permissions)}
        />
        <SidebarInset className="min-w-0">
          <Topbar
            userName={ctx.userName}
            userEmail={ctx.userEmail}
            roleLabel={ROLE_LABELS[ctx.role]}
          />
          <main className="flex-1 p-4 md:p-6">{children}</main>
        </SidebarInset>
      </SidebarProvider>
    </>
  );
}
