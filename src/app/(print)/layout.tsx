import * as React from "react";

export default function PrintLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="min-h-screen bg-white text-slate-900">{children}</div>;
}
