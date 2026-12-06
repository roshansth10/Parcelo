import type { ShipmentStatus } from "@prisma/client";
import { SHIPMENT_STATUS_ORDER, TERMINAL_STATUSES } from "@/lib/constants";

export interface StatusWorkflowNode {
  label: string;
  enabled: boolean;
  publicVisible: boolean;
  transitions: ShipmentStatus[];
}

export type StatusWorkflowMap = Record<ShipmentStatus, StatusWorkflowNode>;

export const DEFAULT_STATUS_WORKFLOW: StatusWorkflowMap = {
  BOOKED: {
    label: "Booking Confirmed",
    enabled: true,
    publicVisible: true,
    transitions: ["RECEIVED", "PROCESSING", "ON_HOLD", "CANCELLED"],
  },
  RECEIVED: {
    label: "Shipment Received",
    enabled: true,
    publicVisible: true,
    transitions: ["PROCESSING", "READY_FOR_DISPATCH", "ON_HOLD", "CANCELLED"],
  },
  PROCESSING: {
    label: "Processing",
    enabled: true,
    publicVisible: true,
    transitions: ["READY_FOR_DISPATCH", "ON_HOLD", "CANCELLED"],
  },
  READY_FOR_DISPATCH: {
    label: "Ready for Dispatch",
    enabled: true,
    publicVisible: true,
    transitions: ["DISPATCHED", "ON_HOLD", "CANCELLED"],
  },
  DISPATCHED: {
    label: "Dispatched",
    enabled: true,
    publicVisible: true,
    transitions: ["IN_TRANSIT", "ARRIVED_AT_HUB", "ON_HOLD"],
  },
  IN_TRANSIT: {
    label: "In Transit",
    enabled: true,
    publicVisible: true,
    transitions: ["ARRIVED_AT_HUB", "ON_HOLD"],
  },
  ARRIVED_AT_HUB: {
    label: "Arrived at Destination Hub",
    enabled: true,
    publicVisible: true,
    transitions: ["OUT_FOR_DELIVERY", "READY_FOR_DISPATCH", "ON_HOLD", "RETURNED"],
  },
  OUT_FOR_DELIVERY: {
    label: "Out for Delivery",
    enabled: true,
    publicVisible: true,
    transitions: ["DELIVERED", "DELIVERY_FAILED"],
  },
  DELIVERED: {
    label: "Delivered",
    enabled: true,
    publicVisible: true,
    transitions: [],
  },
  DELIVERY_FAILED: {
    label: "Delivery Attempt Failed",
    enabled: true,
    publicVisible: true,
    transitions: ["OUT_FOR_DELIVERY", "ON_HOLD", "RETURNED"],
  },
  ON_HOLD: {
    label: "On Hold",
    enabled: true,
    publicVisible: true,
    transitions: [
      "PROCESSING",
      "READY_FOR_DISPATCH",
      "ARRIVED_AT_HUB",
      "RETURNED",
      "CANCELLED",
    ],
  },
  RETURNED: {
    label: "Returned",
    enabled: true,
    publicVisible: true,
    transitions: [],
  },
  CANCELLED: {
    label: "Cancelled",
    enabled: true,
    publicVisible: true,
    transitions: [],
  },
};

export function parseStatusWorkflow(raw: unknown): StatusWorkflowMap {
  if (!raw || typeof raw !== "object") {
    return structuredClone(DEFAULT_STATUS_WORKFLOW);
  }
  const obj = raw as Record<string, Partial<StatusWorkflowNode>>;
  const result = {} as StatusWorkflowMap;
  for (const status of SHIPMENT_STATUS_ORDER) {
    const def = DEFAULT_STATUS_WORKFLOW[status];
    const custom = obj[status];
    result[status] = {
      label:
        typeof custom?.label === "string" && custom.label.trim().length > 0
          ? custom.label.trim()
          : def.label,
      enabled:
        typeof custom?.enabled === "boolean" ? custom.enabled : def.enabled,
      publicVisible:
        typeof custom?.publicVisible === "boolean"
          ? custom.publicVisible
          : def.publicVisible,
      transitions: Array.isArray(custom?.transitions)
        ? custom.transitions.filter((t): t is ShipmentStatus =>
            SHIPMENT_STATUS_ORDER.includes(t)
          )
        : [...def.transitions],
    };
  }
  return result;
}

export function validateStatusWorkflow(workflow: StatusWorkflowMap): string[] {
  const errors: string[] = [];

  if (!workflow.BOOKED?.enabled) {
    errors.push("BOOKED status must remain enabled as the entry status.");
  }
  if (!workflow.DELIVERED?.enabled) {
    errors.push("DELIVERED status must remain enabled as a completion status.");
  }

  for (const terminal of TERMINAL_STATUSES) {
    if (workflow[terminal]?.transitions?.length > 0) {
      errors.push(`${terminal} is a terminal status and cannot have outgoing transitions.`);
    }
  }

  for (const status of SHIPMENT_STATUS_ORDER) {
    const node = workflow[status];
    if (!node) continue;
    for (const target of node.transitions) {
      if (!workflow[target]?.enabled) {
        errors.push(
          `Transition ${status} -> ${target} targets a disabled status.`
        );
      }
      if (target === status) {
        errors.push(`Status ${status} cannot transition to itself.`);
      }
    }
  }

  // BFS reachability from BOOKED to DELIVERED
  const visited = new Set<ShipmentStatus>();
  const queue: ShipmentStatus[] = ["BOOKED"];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const node = workflow[cur];
    if (!node || !node.enabled) continue;
    for (const next of node.transitions) {
      if (!visited.has(next)) {
        queue.push(next);
      }
    }
  }

  if (!visited.has("DELIVERED")) {
    errors.push("DELIVERED must be reachable from BOOKED through enabled transitions.");
  }

  return errors;
}

export function getStatusLabel(
  workflow: StatusWorkflowMap,
  status: ShipmentStatus
): string {
  return workflow[status]?.label ?? DEFAULT_STATUS_WORKFLOW[status].label;
}

export function isStatusTransitionAllowed(
  workflow: StatusWorkflowMap,
  from: ShipmentStatus,
  to: ShipmentStatus
): boolean {
  const fromNode = workflow[from];
  const toNode = workflow[to];
  if (!fromNode?.enabled || !toNode?.enabled) return false;
  return fromNode.transitions.includes(to);
}
