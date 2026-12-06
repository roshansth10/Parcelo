"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  LogOut,
  Moon,
  Package,
  Search,
  Settings,
  Sun,
  Users,
} from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { logoutAction } from "@/server/actions/auth";
import { globalSearchAction } from "@/server/actions/search";
import { StatusBadge } from "./status-badge";

interface TopbarProps {
  userName: string;
  userEmail: string;
  roleLabel: string;
}

const SEGMENT_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  shipments: "Shipments",
  new: "New Shipment",
  edit: "Edit",
  international: "International",
  bookings: "Bookings",
  tracking: "Tracking",
  dispatch: "Dispatch",
  manifests: "Manifests",
  delivery: "Delivery",
  branches: "Branches",
  partners: "Courier Partners",
  customers: "Customers",
  employees: "Employees",
  settings: "Settings",
};

export function Topbar({ userName, userEmail, roleLabel }: TopbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();

  const [cmdOpen, setCmdOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [results, setResults] = React.useState<{
    shipments: Array<{
      id: string;
      trackingNumber: string;
      receiverName: string;
      destinationCity: string;
      currentStatus: string;
    }>;
    customers: Array<{
      id: string;
      name: string;
      businessName: string | null;
      phone: string;
    }>;
  }>({ shipments: [], customers: [] });

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  React.useEffect(() => {
    if (!cmdOpen || searchQuery.trim().length < 2) {
      setResults({ shipments: [], customers: [] });
      return;
    }
    let active = true;
    const t = setTimeout(async () => {
      const res = await globalSearchAction(searchQuery);
      if (active && res.ok) {
        setResults(res.data);
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [cmdOpen, searchQuery]);

  const segments = pathname.split("/").filter(Boolean);
  const initials = userName
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="sticky top-0 z-30 flex h-13 shrink-0 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur-xs">
      <div className="flex min-w-0 items-center gap-2.5">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="h-4" />
        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 items-center gap-1.5 text-[13px]"
        >
          {segments.map((seg, idx) => {
            const href = "/" + segments.slice(0, idx + 1).join("/");
            const isLast = idx === segments.length - 1;
            const label =
              SEGMENT_LABELS[seg] ??
              (seg.length > 16 ? `${seg.slice(0, 10)}…` : seg);
            return (
              <React.Fragment key={href}>
                {idx > 0 ? (
                  <span className="text-muted-foreground">/</span>
                ) : null}
                {isLast ? (
                  <span className="truncate font-medium text-foreground">
                    {label}
                  </span>
                ) : (
                  <Link
                    href={href}
                    className="truncate text-muted-foreground hover:text-foreground"
                  >
                    {label}
                  </Link>
                )}
              </React.Fragment>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setCmdOpen(true)}
          className="h-8 gap-2 px-2.5 text-[12px] text-muted-foreground"
        >
          <Search className="size-3.5" />
          <span className="hidden sm:inline">Quick search...</span>
          <kbd className="pointer-events-none hidden rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] sm:inline-block">
            Ctrl K
          </kbd>
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Toggle color theme"
          onClick={() =>
            setTheme(resolvedTheme === "dark" ? "light" : "dark")
          }
        >
          <Sun className="size-4 scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
          <Moon className="absolute size-4 scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-2 rounded-md border border-border bg-background px-2 py-1 text-left transition-colors hover:bg-muted"
            >
              <span className="flex size-6 items-center justify-center rounded bg-secondary text-[11px] font-semibold text-secondary-foreground">
                {initials}
              </span>
              <span className="hidden max-w-32 truncate text-[12px] font-medium md:inline">
                {userName}
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <p className="truncate text-sm font-semibold">{userName}</p>
              <p className="truncate text-xs text-muted-foreground">
                {userEmail}
              </p>
              <p className="mt-1 inline-block rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium">
                {roleLabel}
              </p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/settings">
                <Settings className="mr-2 size-4" />
                Account & Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={async (e) => {
                e.preventDefault();
                await logoutAction();
              }}
            >
              <LogOut className="mr-2 size-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <CommandDialog open={cmdOpen} onOpenChange={setCmdOpen}>
        <CommandInput
          placeholder="Search tracking #, receiver, phone, or customer..."
          value={searchQuery}
          onValueChange={setSearchQuery}
        />
        <CommandList>
          <CommandEmpty>
            {searchQuery.trim().length < 2
              ? "Type at least 2 characters to search..."
              : "No shipments or customers found."}
          </CommandEmpty>
          {results.shipments.length > 0 ? (
            <CommandGroup heading="Shipments">
              {results.shipments.map((s) => (
                <CommandItem
                  key={s.id}
                  value={`${s.trackingNumber} ${s.receiverName}`}
                  onSelect={() => {
                    setCmdOpen(false);
                    router.push(`/shipments/${s.id}`);
                  }}
                  className="flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2">
                    <Package className="size-4 text-muted-foreground" />
                    <span className="font-mono text-xs font-semibold">
                      {s.trackingNumber}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      → {s.receiverName} ({s.destinationCity})
                    </span>
                  </div>
                  <StatusBadge status={s.currentStatus} />
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}
          {results.customers.length > 0 ? (
            <CommandGroup heading="Customers">
              {results.customers.map((c) => (
                <CommandItem
                  key={c.id}
                  value={`${c.name} ${c.phone}`}
                  onSelect={() => {
                    setCmdOpen(false);
                    router.push(`/customers/${c.id}`);
                  }}
                >
                  <Users className="mr-2 size-4 text-muted-foreground" />
                  <span className="text-xs font-medium">{c.name}</span>
                  <span className="ml-2 font-mono text-xs text-muted-foreground">
                    {c.phone}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}
        </CommandList>
      </CommandDialog>
    </header>
  );
}
