import { describe, expect, it } from "vitest";
import * as registry from "./guard-roles.js";
import {
  CONSULTING_ROLES,
  DELIVERY_ROLES,
  FLAGGED_ROLES,
  GUARD_ROLES,
  READ_ONLY_ROLES,
  REPORTING_ROLES,
  ROLE_HARNESS,
  SPAWNED_ROLES,
} from "./guard-roles.js";

/** The eleven factory roles (idea 0090), listed here and not imported, so a role dropped from the registry fails this spec. */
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
    expect(SPAWNED_ROLES).toContain("researcher");
    expect(SPAWNED_ROLES).toContain("challenger");
  });

  it("keeps no no-code group, which no role is bound by", () => {
    expect(registry).not.toHaveProperty("NO_CODE_ROLES");
  });
});

describe("guard role registry: the groups", () => {
  it("lists the fifteen guard roles once, in order", () => {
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
      "writer",
    ]);
    expect(new Set(GUARD_ROLES).size).toBe(GUARD_ROLES.length);
  });

  it("keeps every group inside the registry, so no group names a role the registry lacks", () => {
    const registered = new Set<string>(GUARD_ROLES);
    for (const group of [
      READ_ONLY_ROLES,
      SPAWNED_ROLES,
      REPORTING_ROLES,
      CONSULTING_ROLES,
      FLAGGED_ROLES,
      Object.keys(ROLE_HARNESS),
    ]) {
      expect(group.filter((role) => !registered.has(role))).toEqual([]);
    }
  });

  it("names the delivery roles: the reporting roles and the writer", () => {
    expect([...DELIVERY_ROLES]).toEqual(["judge", "writer"]);
  });

  it("names the read-only, spawned and reporting groups the guard rules bound", () => {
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
    expect(SPAWNED_ROLES).toEqual([
      "reader",
      "principles-review",
      "judgment",
      "researcher",
      "challenger",
    ]);
    expect(REPORTING_ROLES).toEqual(["judge"]);
  });
});

describe("guard role registry: the factory groups (idea 0090)", () => {
  it("lets only the read-only roles whose job names a reader consult one", () => {
    expect(CONSULTING_ROLES).toEqual([
      "advisor",
      "answerer",
      "evidence-freshness",
    ]);
    expect(
      CONSULTING_ROLES.filter((role) => !READ_ONLY_ROLES.includes(role)),
    ).toEqual([]);
    expect(CONSULTING_ROLES).not.toContain("reader");
  });

  it("binds the live advisor only behind the factory-roles flag, so today's advisor runs as before", () => {
    expect(FLAGGED_ROLES).toEqual(["advisor"]);
  });

  it("keeps the advisor's decision tool, the one harness command its live definition runs beyond the reads", () => {
    expect(ROLE_HARNESS).toEqual({ advisor: ["decision make"] });
  });
});
