import { expect, test } from "vitest";
import { checkExchangedToken } from "./identity-token-exchange.js";

const issuer = "https://identity.kore.test/realms/kore";
const audience = "kore-gateway";
const scope = "flags:read";
const nowSeconds = 1_800_000_000;
const agentId = "agent-kore-flags";

const goodClaims: Record<string, unknown> = {
  iss: issuer,
  aud: audience,
  iat: nowSeconds,
  exp: nowSeconds + 120,
  scope: "flags:read",
};

function check(claims: Record<string, unknown>) {
  return checkExchangedToken({
    claims,
    issuer,
    audience,
    scope,
    nowSeconds,
    agentId,
  });
}

test("an expired token is still refused through checkToken", () => {
  const result = check({
    ...goodClaims,
    sub: "person-ada",
    act: { sub: agentId },
    exp: nowSeconds - 1,
  });

  expect(result.faults).toEqual([expect.stringContaining("`exp`")]);
});

test("an agent that acts for a person gives the person and the agent", () => {
  expect(
    check({ ...goodClaims, sub: "person-ada", act: { sub: agentId } }),
  ).toEqual({ faults: [], person: "person-ada", agent: agentId });
});

test("an agent that acts alone gives no person", () => {
  expect(check({ ...goodClaims, sub: agentId })).toEqual({
    faults: [],
    person: undefined,
    agent: agentId,
  });
});

test("an act.sub that is not the agent id gives a fault that names both values", () => {
  const result = check({
    ...goodClaims,
    sub: "person-ada",
    act: { sub: "agent-other" },
  });

  expect(result.faults).toHaveLength(1);
  expect(result.faults[0]).toContain("agent-other");
  expect(result.faults[0]).toContain(agentId);
  expect(result.person).toBeUndefined();
});

test("a nested act gives a fault", () => {
  const result = check({
    ...goodClaims,
    sub: "person-ada",
    act: { sub: agentId, act: { sub: "agent-nested" } },
  });

  expect(result.faults).toEqual([expect.stringContaining("`act`")]);
});

test("an act with no person in sub gives a fault and no person", () => {
  const result = check({ ...goodClaims, act: { sub: agentId } });

  expect(result.faults).toEqual([expect.stringContaining("`sub`")]);
  expect(result.person).toBeUndefined();
});

test("a sub that is not the agent id gives a fault when act is absent", () => {
  const result = check({ ...goodClaims, sub: "person-ada" });

  expect(result.faults).toEqual([expect.stringContaining("person-ada")]);
  expect(result.person).toBeUndefined();
});
