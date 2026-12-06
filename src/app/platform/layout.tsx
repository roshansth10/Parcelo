import * as React from "react";
import Link from "next/link";
import { LogOut, ShieldAlert } from "lucide-react";
import { requireSuperAdmin } from "@/server/auth/context";
import { logoutAction } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";

export default async function PlatformLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireSuperAdmin();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-card">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/platform" className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <ShieldAlert className="size-4" />
            </span>
            <div>
              <span className="text-sm font-bold">Parcelo Platform Admin</span>
              <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                SUPER ADMIN
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-muted-foreground sm:inline">
              {ctx.userEmail}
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
      <main className="mx-auto max-w-6xl p-4 sm:p-6">{children}</main>
    </div>
  );
}
