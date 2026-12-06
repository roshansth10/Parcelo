import Link from "next/link";
import { PackageSearch } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center">
      <div className="mb-4 flex size-12 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground shadow-xs">
        <PackageSearch className="size-6" />
      </div>
      <h1 className="text-xl font-semibold text-foreground">Page not found</h1>
      <p className="mt-1.5 max-w-sm text-[13px] text-muted-foreground">
        The resource or workspace route you requested does not exist or you do
        not have access to it.
      </p>
      <Button asChild size="sm" className="mt-5">
        <Link href="/">Return to workspace</Link>
      </Button>
    </div>
  );
}
