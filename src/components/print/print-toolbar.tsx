"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintToolbar({ title }: { title: string }) {
  return (
    <div className="no-print sticky top-0 z-20 flex items-center justify-between border-b border-border bg-muted/80 px-4 py-2.5 backdrop-blur-xs">
      <span className="text-xs font-medium text-foreground">{title}</span>
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={() => window.print()}>
          <Printer className="mr-1.5 size-3.5" />
          Print / Save PDF
        </Button>
      </div>
    </div>
  );
}
