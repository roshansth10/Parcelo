"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  CalendarClock,
  CreditCard,
  Globe,
  Handshake,
  LayoutDashboard,
  MapPin,
  Package,
  SearchCheck,
  Settings,
  Truck,
  UserCheck,
  Users,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import type { Permission } from "@/server/rbac/permissions";

interface NavItem {
  title: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: Permission;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      {
        title: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
        permission: "dashboard.view",
      },
    ],
  },
  {
    label: "Operations",
    items: [
      {
        title: "Shipments",
        href: "/shipments",
        icon: Package,
        permission: "shipment.view",
      },
      {
        title: "International",
        href: "/international",
        icon: Globe,
        permission: "shipment.view",
      },
      {
        title: "Bookings",
        href: "/bookings",
        icon: CalendarClock,
        permission: "pickup.view",
      },
      {
        title: "Tracking",
        href: "/tracking",
        icon: SearchCheck,
        permission: "shipment.view",
      },
      {
        title: "Dispatch",
        href: "/dispatch",
        icon: Truck,
        permission: "dispatch.view",
      },
      {
        title: "Delivery",
        href: "/delivery",
        icon: MapPin,
        permission: "delivery.view",
      },
      {
        title: "Payments",
        href: "/payments",
        icon: CreditCard,
        permission: "finance.view",
      },
    ],
  },
  {
    label: "Network",
    items: [
      {
        title: "Branches",
        href: "/branches",
        icon: Building2,
        permission: "branch.view",
      },
      {
        title: "Courier Partners",
        href: "/partners",
        icon: Handshake,
        permission: "partner.view",
      },
    ],
  },
  {
    label: "People",
    items: [
      {
        title: "Customers",
        href: "/customers",
        icon: Users,
        permission: "customer.view",
      },
      {
        title: "Employees",
        href: "/employees",
        icon: UserCheck,
        permission: "employee.view",
      },
    ],
  },
  {
    label: "System",
    items: [
      {
        title: "Settings",
        href: "/settings",
        icon: Settings,
      },
    ],
  },
];

interface AppSidebarProps {
  companyName: string;
  companySlug: string;
  branchName: string | null;
  logoFileId: string | null;
  permissions: string[];
}

export function AppSidebar({
  companyName,
  companySlug,
  branchName,
  logoFileId,
  permissions,
}: AppSidebarProps) {
  const pathname = usePathname();
  const permSet = React.useMemo(() => new Set(permissions), [permissions]);

  const visibleGroups = React.useMemo(() => {
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.permission || permSet.has(item.permission)
      ),
    })).filter((group) => group.items.length > 0);
  }, [permSet]);

  const initials = companyName
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="border-b border-sidebar-border p-3">
        <Link
          href="/dashboard"
          prefetch
          className="flex items-center gap-2.5 overflow-hidden rounded-md px-1 py-1"
        >
          {logoFileId ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/files/${logoFileId}`}
              alt={companyName}
              className="size-8 shrink-0 rounded-md object-contain"
            />
          ) : (
            <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
            <p className="truncate text-sm font-semibold text-sidebar-foreground">
              {companyName}
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              {branchName ?? "All Branches"}
            </p>
          </div>
        </Link>
      </SidebarHeader>

      <SidebarContent className="px-1.5 py-2">
        {visibleGroups.map((group) => (
          <SidebarGroup key={group.label} className="py-1.5">
            <SidebarGroupLabel className="px-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              {group.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const isActive =
                    pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);
                  const Icon = item.icon;
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        asChild
                        isActive={isActive}
                        tooltip={item.title}
                        className={
                          isActive
                            ? "bg-primary/10 font-medium text-primary hover:bg-primary/15 hover:text-primary dark:bg-primary/20"
                            : undefined
                        }
                      >
                        <Link href={item.href}>
                          <Icon className="size-4" />
                          <span>{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-3 group-data-[collapsible=icon]:hidden">
        <Link
          href={`/c/${companySlug}`}
          target="_blank"
          className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-[12px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <span className="truncate">Public Tracking Portal</span>
          <span className="font-mono text-[11px]">↗</span>
        </Link>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
