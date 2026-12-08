import { describe, expect, it } from "vitest";
import {
  addMinor,
  fromMinorUnits,
  mulMinor,
  nprToPaisa,
  pctOfMinor,
  subMinor,
  toMinorUnits,
} from "@/lib/money";
import {
  DEFAULT_STATUS_WORKFLOW,
  parseStatusWorkflow,
  validateStatusWorkflow,
} from "@/server/rbac/workflow";

describe("money helpers", () => {
  it("computes exact integer minor units without floating point drift", () => {
    const a = toMinorUnits(19.99);
    const b = toMinorUnits(0.01);
    expect(fromMinorUnits(addMinor(a, b))).toBe(20);
    expect(fromMinorUnits(subMinor(toMinorUnits(100), toMinorUnits(33.33)))).toBe(
      66.67
    );
    expect(fromMinorUnits(mulMinor(toMinorUnits(12.5), 3))).toBe(37.5);
    expect(fromMinorUnits(pctOfMinor(toMinorUnits(1000), 13))).toBe(130);
    // Decimal/integer parsing avoids IEEE-754 float drift on tricky decimals
    expect(nprToPaisa("1.005")).toBe(101);
    expect(nprToPaisa("19.99")).toBe(1999);
    expect(nprToPaisa("100.1")).toBe(10010);
    expect(nprToPaisa(10)).toBe(1000);
    expect(nprToPaisa("250.75")).toBe(25075);
  });
});

describe("status workflow validation", () => {
  it("accepts the default workflow", () => {
    const wf = parseStatusWorkflow(DEFAULT_STATUS_WORKFLOW);
    expect(validateStatusWorkflow(wf)).toEqual([]);
  });

  it("rejects disabling BOOKED or breaking reachability to DELIVERED", () => {
    const wf = parseStatusWorkflow(DEFAULT_STATUS_WORKFLOW);
    wf.BOOKED.transitions = [];
    const errors = validateStatusWorkflow(wf);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => e.includes("DELIVERED must be reachable"))).toBe(
      true
    );
  });

  it("rejects outgoing transitions on terminal statuses", () => {
    const wf = parseStatusWorkflow(DEFAULT_STATUS_WORKFLOW);
    wf.DELIVERED.transitions = ["RETURNED"];
    const errors = validateStatusWorkflow(wf);
    expect(errors.some((e) => e.includes("terminal status"))).toBe(true);
  });
});
