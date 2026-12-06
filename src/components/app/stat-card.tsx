import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: LucideIcon;
  mono?: boolean;
  className?: string;
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  mono,
  className,
}: StatCardProps) {
  return (
    <Card className={cn("shadow-xs", className)}>
      <CardContent className="flex items-start justify-between p-4">
        <div className="min-w-0 space-y-1">
          <p className="text-[12px] font-medium text-muted-foreground">
            {label}
          </p>
          <p
            className={cn(
              "truncate text-2xl font-semibold tracking-tight text-foreground tabular-nums",
              mono && "font-mono text-xl"
            )}
          >
            {value}
          </p>
          {hint ? (
            <p className="text-[12px] text-muted-foreground">{hint}</p>
          ) : null}
        </div>
        {Icon ? (
          <div className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted/50 text-muted-foreground">
            <Icon className="size-4" />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
