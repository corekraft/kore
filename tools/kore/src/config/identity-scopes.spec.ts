import { expect, test } from "vitest";
import {
  decideCall,
  scopeErrors,
  scopePattern,
  serviceTokenChecksOn,
} from "./identity-scopes.js";

const file = "infra/apps/kore.yaml";

function manifestOf(component: Record<string, unknown>) {
  return { spec: { components: { "kore-api": component } } };
}

function errorsOf(component: Record<string, unknown>): string[] {
  return scopeErrors({ file, manifest: manifestOf(component) });
}

test("a valid scope passes", () => {
  expect(scopePattern.test("orders:read")).toBe(true);
  expect(errorsOf({ scopes: ["orders:read", "orders.list_all-v2"] })).toEqual(
    [],
  );
});

test("the code refuses a bad scope", () => {
  const errors = errorsOf({ scopes: ["Orders:read"] });
  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(
    /^infra\/apps\/kore\.yaml: spec\.components\.kore-api/,
  );
});

test("the code refuses a repeated scope", () => {
  const errors = errorsOf({ scopes: ["orders:read", "orders:read"] });
  expect(errors).toHaveLength(1);
});

test("the code refuses a system component with no scopes", () => {
  const errors = errorsOf({ access: "public-system" });
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("states no scopes");
  expect(errors[0]).toMatch(
    /^infra\/apps\/kore\.yaml: spec\.components\.kore-api/,
  );
});

test("the code refuses an agent component with no scopes", () => {
  const errors = errorsOf({ access: ["internal-user", "public-agent"] });
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("states no scopes");
});

test("a user component with no scopes passes", () => {
  expect(errorsOf({ access: "public-user" })).toEqual([]);
});

test("the code refuses a grant of a scope that the component does not offer", () => {
  const errors = errorsOf({
    scopes: ["orders:read"],
    grants: [{ caller: "billing", scopes: ["orders:write"] }],
  });
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("does not offer");
});

test("the code refuses an empty caller", () => {
  const errors = errorsOf({
    scopes: ["orders:read"],
    grants: [{ caller: "", scopes: ["orders:read"] }],
  });
  expect(errors).toHaveLength(1);
});

const offering = {
  scopes: ["orders:read", "orders:write"],
  grants: [{ caller: "billing", scopes: ["orders:read"] }],
};

test("the code allows a call with a grant", () => {
  const decision = decideCall({
    component: offering,
    caller: "billing",
    scope: "orders:read",
  });
  expect(decision.allow).toBe(true);
});

test("the code denies a call with no grant", () => {
  const decision = decideCall({
    component: { scopes: ["orders:read"], grants: [] },
    caller: "billing",
    scope: "orders:read",
  });
  expect(decision.allow).toBe(false);
  expect(decision.reason).toContain("no grant");
});

test("the code denies a call of an unknown caller", () => {
  const decision = decideCall({
    component: offering,
    caller: "reports",
    scope: "orders:read",
  });
  expect(decision.allow).toBe(false);
  expect(decision.reason).toContain("no grant");
});

test("the code denies a call with a scope that the grant does not hold", () => {
  const decision = decideCall({
    component: offering,
    caller: "billing",
    scope: "orders:write",
  });
  expect(decision.allow).toBe(false);
  expect(decision.reason).toContain("not granted");
});

test("the code denies a call with a scope that the component does not offer", () => {
  const decision = decideCall({
    component: {
      scopes: ["orders:write"],
      grants: [{ caller: "billing", scopes: ["orders:read"] }],
    },
    caller: "billing",
    scope: "orders:read",
  });
  expect(decision.allow).toBe(false);
  expect(decision.reason).toContain("not offered");
});

test("serviceTokenChecksOn is false when the flag is missing", () => {
  expect(serviceTokenChecksOn({})).toBe(false);
  expect(serviceTokenChecksOn({ "service-token-checks": true })).toBe(true);
  expect(serviceTokenChecksOn({ "service-token-checks": "true" })).toBe(false);
  expect(serviceTokenChecksOn({ "service-token-checks": 1 })).toBe(false);
});
