import { describe, expect, it } from "vitest";
import * as registry from "./guard-roles.js";
import {
  DELIVERY_ROLES,
  GUARD_ROLES,
  READ_ONLY_ROLES,
  REPORTING_ROLES,
  SPAWNED_ROLES,
} from "./guard-roles.js";

describe("guard role registry", () => {
  it("names neither the orchestrator nor the concierge, which no agent fills", () => {
    expect(GUARD_ROLES).not.toContain("orchestrator");
    expect(GUARD_ROLES).not.toContain("concierge");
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

  it("lists the seven guard roles once, in order", () => {
    expect(GUARD_ROLES).toEqual([
      "reader",
      "principles-review",
      "judgment",
      "researcher",
      "challenger",
      "judge",
      "writer",
    ]);
  });

  it("keeps every group inside the registry, so no group names a role the registry lacks", () => {
    const registered = new Set<string>(GUARD_ROLES);
    for (const group of [READ_ONLY_ROLES, SPAWNED_ROLES, REPORTING_ROLES]) {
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
