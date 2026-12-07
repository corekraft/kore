import { describe, expect, it } from "vitest";
import * as registry from "./guard-roles.js";
import {
  AUDIT_ROLES,
  DELIVERY_ROLES,
  GUARD_ROLES,
  READ_ONLY_ROLES,
  REPORTING_ROLES,
} from "./guard-roles.js";

const FACTORY = [
  "orchestrator",
  "griller",
  "answerer",
  "reader",
  "advisor",
  "ticket-review",
  "writer",
  "principles-review",
  "evidence-freshness",
  "release-gate",
  "goal-check",
];

describe("guard role registry", () => {
  it("names not the concierge, which no agent fills", () => {
    expect(GUARD_ROLES).not.toContain("concierge");
  });

  it("gives every factory role a guard group, so none starts unbounded", () => {
    expect(FACTORY.filter((role) => !GUARD_ROLES.includes(role))).toEqual([]);
  });

  it("names no refiner, which is retired", () => {
    expect(GUARD_ROLES).not.toContain("refiner");
  });

  it("names the researcher and the challenger, the decision-brief roles, as read-only", () => {
    expect(READ_ONLY_ROLES).toContain("researcher");
    expect(READ_ONLY_ROLES).toContain("challenger");
  });

  it("keeps no no-code group, which no role is bound by", () => {
    expect(registry).not.toHaveProperty("NO_CODE_ROLES");
  });
});

describe("guard role registry: the groups", () => {
  it("lists the sixteen guard roles once, in order", () => {
    expect(GUARD_ROLES).toEqual([
      "reader",
      "principles-review",
      "judgment",
      "researcher",
      "challenger",
      "advisor",
      "answerer",
      "orchestrator",
      "griller",
      "ticket-review",
      "evidence-freshness",
      "release-gate",
      "goal-check",
      "judge",
      "decision-page",
      "writer",
    ]);
    expect(new Set(GUARD_ROLES).size).toBe(GUARD_ROLES.length);
  });

  it("keeps every group inside the registry, so no group names a role the registry lacks", () => {
    const registered = new Set<string>(GUARD_ROLES);
    for (const group of [READ_ONLY_ROLES, REPORTING_ROLES]) {
      expect(group.filter((role) => !registered.has(role))).toEqual([]);
    }
  });

  it("names the delivery roles: the reporting roles, the decision-page role and the writer", () => {
    expect([...DELIVERY_ROLES]).toEqual(["judge", "decision-page", "writer"]);
  });

  it("holds only the decision-page role in the audit set, whose bound blocks warn", () => {
    expect([...AUDIT_ROLES]).toEqual(["decision-page"]);
  });

  it("registers the decision-page role as a delivery role, bound by the delivery rules", () => {
    expect(DELIVERY_ROLES.has("decision-page")).toBe(true);
    expect(READ_ONLY_ROLES).not.toContain("decision-page");
  });

  it("names the read-only and reporting groups the guard rules bound", () => {
    expect(READ_ONLY_ROLES).toEqual([
      "reader",
      "principles-review",
      "judgment",
      "researcher",
      "challenger",
      "advisor",
      "answerer",
      "orchestrator",
      "griller",
      "ticket-review",
      "evidence-freshness",
      "release-gate",
      "goal-check",
    ]);
    expect(REPORTING_ROLES).toEqual(["judge"]);
  });
});
