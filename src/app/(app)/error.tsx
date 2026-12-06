"use client";

import { ErrorState } from "@/components/app/error-state";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isForbidden =
    error.message?.toLowerCase().includes("permission") ||
    error.message?.toLowerCase().includes("access") ||
    error.message?.toLowerCase().includes("forbidden");

  return (
    <div className="py-8">
      <ErrorState
        title={isForbidden ? "Access Restricted" : "Unable to load page"}
        message={
          isForbidden
            ? error.message
            : "An error occurred while loading this page. Please try again."
        }
        onRetry={isForbidden ? undefined : reset}
      />
    </div>
  );
}
