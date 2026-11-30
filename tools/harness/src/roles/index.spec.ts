import { describe, expect, it } from "vitest";
import * as registry from "./guard-roles.js";
import * as roles from "./index.js";

describe("the roles barrel exposes the guard's role groups and nothing else", () => {
  it("exports exactly the seven groups the guard registry names", () => {
    expect(Object.keys(roles).sort()).toStrictEqual([
      "CONSULTING_ROLES",
      "DELIVERY_ROLES",
      "GUARD_ROLES",
      "READ_ONLY_ROLES",
      "REPORTING_ROLES",
      "ROLE_HARNESS",
      "SPAWNED_ROLES",
    ]);
  });

  it("passes each group through as the registry's own value, not a copy", () => {
    expect(roles.READ_ONLY_ROLES).toBe(registry.READ_ONLY_ROLES);
    expect(roles.REPORTING_ROLES).toBe(registry.REPORTING_ROLES);
    expect(roles.GUARD_ROLES).toBe(registry.GUARD_ROLES);
    expect(roles.DELIVERY_ROLES).toBe(registry.DELIVERY_ROLES);
    expect(roles.SPAWNED_ROLES).toBe(registry.SPAWNED_ROLES);
    expect(roles.CONSULTING_ROLES).toBe(registry.CONSULTING_ROLES);
    expect(roles.ROLE_HARNESS).toBe(registry.ROLE_HARNESS);
  });
});
