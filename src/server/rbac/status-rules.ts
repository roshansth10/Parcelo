import type { Role, ShipmentStatus } from "@prisma/client";
import { SHIPMENT_STATUS_ORDER } from "@/lib/constants";

const ROLE_TARGET_STATUSES: Record<Role, ShipmentStatus[]> = {
  SUPER_ADMIN: [],
  CUSTOMER: [],
  ACCOUNTANT: [],
  BOOKING_STAFF: ["RECEIVED", "PROCESSING", "READY_FOR_DISPATCH", "ON_HOLD"],
  DISPATCH_STAFF: [
    "READY_FOR_DISPATCH",
    "DISPATCHED",
    "IN_TRANSIT",
    "ARRIVED_AT_HUB",
    "OUT_FOR_DELIVERY",
    "ON_HOLD",
    "RETURNED",
  ],
  DELIVERY_AGENT: ["OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED"],
  BRANCH_MANAGER: [...SHIPMENT_STATUS_ORDER],
  COMPANY_ADMIN: [...SHIPMENT_STATUS_ORDER],
};

export function getAllowedTargetStatusesForRole(role: Role): ShipmentStatus[] {
  return ROLE_TARGET_STATUSES[role] ?? [];
}

export function canRoleSetStatus(role: Role, targetStatus: ShipmentStatus): boolean {
  return (ROLE_TARGET_STATUSES[role] ?? []).includes(targetStatus);
}
