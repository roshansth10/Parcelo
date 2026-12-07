import { Skeleton } from "@/components/ui/skeleton";

export default function PublicPortalLoading() {
  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-10">
      <Skeleton className="h-44 w-full rounded-xl" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Skeleton className="h-32 w-full rounded-lg" />
        <Skeleton className="h-32 w-full rounded-lg" />
      </div>
    </div>
  );
}
