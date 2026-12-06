import * as React from "react";
import { Package } from "lucide-react";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <div className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs">
          <Package className="size-5" />
        </div>
        <div>
          <span className="text-lg font-bold tracking-tight text-foreground">
            Parcelo
          </span>
          <span className="ml-2 rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
            Courier OS
          </span>
        </div>
      </div>
      <div className="w-full max-w-md">{children}</div>
      <p className="mt-8 text-center text-[12px] text-muted-foreground">
        Engineered by DX Creative Studio
      </p>
    </div>
  );
}
