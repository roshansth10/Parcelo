import { Skeleton } from "@/components/ui/skeleton";

export default function CustomerSelfLoading() {
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-64 w-full rounded-lg" />
    </div>
  );
}
