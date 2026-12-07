import type { Role } from "@prisma/client";

export const PERMISSIONS = [
  "dashboard.view",
  "shipment.view",
  "shipment.create",
  "shipment.update",
  "shipment.cancel",
  "shipment.status.update",
  "shipment.price.override",
  "shipment.export",
  "customer.view",
  "customer.manage",
  "branch.view",
  "branch.manage",
  "dispatch.view",
  "dispatch.manage",
  "delivery.view",
  "delivery.assign",
  "delivery.perform",
  "employee.view",
  "employee.manage",
  "partner.view",
  "partner.manage",
  "pickup.view",
  "pickup.manage",
  "settings.view",
  "settings.manage",
  "finance.view",
  "payment.verify",
  "audit.view",
  "platform.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const TENANT_ASSIGNABLE_PERMISSIONS: Permission[] = PERMISSIONS.filter(
  (p) => p !== "platform.manage"
);

export const PERMISSION_LABELS: Record<Permission, string> = {
  "dashboard.view": "View dashboard",
  "shipment.view": "View shipments",
  "shipment.create": "Create shipments",
  "shipment.update": "Edit shipments",
  "shipment.cancel": "Cancel shipments",
  "shipment.status.update": "Update shipment status",
  "shipment.price.override": "Override shipment base charge",
  "shipment.export": "Export shipments",
  "customer.view": "View customers",
  "customer.manage": "Create & edit customers",
  "branch.view": "View branches",
  "branch.manage": "Create & edit branches",
  "dispatch.view": "View dispatch & manifests",
  "dispatch.manage": "Create & dispatch manifests",
  "delivery.view": "View delivery board",
  "delivery.assign": "Assign deliveries to agents",
  "delivery.perform": "Perform assigned deliveries (Agent)",
  "employee.view": "View employees",
  "employee.manage": "Manage employees & permissions",
  "partner.view": "View courier partners",
  "partner.manage": "Manage courier partners",
  "pickup.view": "View pickup requests",
  "pickup.manage": "Manage pickup requests",
  "settings.view": "View settings",
  "settings.manage": "Modify company settings & branding",
  "finance.view": "View revenue & payment figures",
  "payment.verify": "Verify & approve customer payments",
  "audit.view": "View audit logs",
  "platform.manage": "Manage SaaS platform tenants",
};

const ALL_TENANT_PERMISSIONS: Permission[] = [...TENANT_ASSIGNABLE_PERMISSIONS];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  SUPER_ADMIN: ["platform.manage"],
  COMPANY_ADMIN: ALL_TENANT_PERMISSIONS,
  BRANCH_MANAGER: [
    "dashboard.view",
    "shipment.view",
    "shipment.create",
    "shipment.update",
    "shipment.cancel",
    "shipment.status.update",
    "shipment.export",
    "customer.view",
    "customer.manage",
    "branch.view",
    "dispatch.view",
    "dispatch.manage",
    "delivery.view",
    "delivery.assign",
    "employee.view",
    "partner.view",
    "pickup.view",
    "pickup.manage",
    "finance.view",
    "payment.verify",
  ],
  BOOKING_STAFF: [
    "dashboard.view",
    "shipment.view",
    "shipment.create",
    "shipment.update",
    "shipment.status.update",
    "shipment.export",
    "customer.view",
    "customer.manage",
    "branch.view",
    "partner.view",
    "pickup.view",
    "pickup.manage",
  ],
  DISPATCH_STAFF: [
    "dashboard.view",
    "shipment.view",
    "shipment.status.update",
    "dispatch.view",
    "dispatch.manage",
    "delivery.view",
    "delivery.assign",
    "branch.view",
    "partner.view",
  ],
  DELIVERY_AGENT: ["delivery.perform"],
  ACCOUNTANT: [
    "dashboard.view",
    "finance.view",
    "payment.verify",
    "shipment.view",
    "shipment.export",
    "customer.view",
    "branch.view",
  ],
  CUSTOMER: [],
};

export function resolveEffectivePermissions(
  role: Role,
  extraPermissions: string[] = [],
  revokedPermissions: string[] = []
): Set<Permission> {
  const base = new Set<Permission>(ROLE_PERMISSIONS[role] ?? []);

  if (role === "SUPER_ADMIN" || role === "CUSTOMER") {
    return base;
  }

  for (const p of extraPermissions) {
    if (
      p !== "platform.manage" &&
      (PERMISSIONS as readonly string[]).includes(p)
    ) {
      base.add(p as Permission);
    }
  }

  for (const p of revokedPermissions) {
    base.delete(p as Permission);
  }

  return base;
}

export function isBranchScopedRole(role: Role): boolean {
  return (
    role === "BRANCH_MANAGER" ||
    role === "BOOKING_STAFF" ||
    role === "DISPATCH_STAFF"
  );
}

export function getDefaultLandingRoute(role: Role): string {
  switch (role) {
    case "SUPER_ADMIN":
      return "/platform";
    case "DELIVERY_AGENT":
      return "/agent";
    case "CUSTOMER":
      return "/my";
    default:
      return "/dashboard";
  }
}

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  COMPANY_ADMIN: "Company Admin",
  BRANCH_MANAGER: "Branch Manager",
  BOOKING_STAFF: "Booking Staff",
  DISPATCH_STAFF: "Dispatch Staff",
  DELIVERY_AGENT: "Delivery Agent",
  ACCOUNTANT: "Accountant",
  CUSTOMER: "Customer",
};
