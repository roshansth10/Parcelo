"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface KhaltiLogoProps {
  className?: string;
  height?: number;
  eager?: boolean;
}

/**
 * Displays the official Khalti logo image with a crisp, accessible fallback wordmark.
 */
export function KhaltiLogo({
  className,
  height = 28,
  eager = false,
}: KhaltiLogoProps) {
  const [imgFailed, setImgFailed] = React.useState(false);
  const width = Math.round(height * (386 / 250));

  if (imgFailed) {
    return (
      <span
        className={cn(
          "inline-flex items-center font-bold tracking-tight text-[#5C2D91] select-none khalti-print-preserve",
          className
        )}
        style={{ fontSize: Math.max(15, Math.round(height * 0.68)), lineHeight: 1 }}
      >
        Khalti
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/khalti-logo.png"
      alt="Khalti"
      width={width}
      height={height}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => setImgFailed(true)}
      className={cn("inline-block shrink-0 object-contain khalti-print-preserve", className)}
      style={{ height, width: "auto" }}
    />
  );
}
