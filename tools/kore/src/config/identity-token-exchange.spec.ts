import { expect, test } from "vitest";
import { checkExchangedToken } from "./identity-token-exchange.js";

const issuer = "https://identity.kore.test/realms/kore";
const audience = "kore-gateway";
const scope = "flags:read";
const nowSeconds = 1_800_000_000;
const agentId = "agent-kore-flags";
const actFault =
  "Kore does not use act. Read the person in sub and the agent in azp.";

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
    azp: agentId,
    exp: nowSeconds - 1,
  });

  expect(result.faults).toEqual([expect.stringContaining("`exp`")]);
  expect(result.person).toBeUndefined();
});

test("an agent that acts for a person gives the person and the agent", () => {
  expect(check({ ...goodClaims, sub: "person-ada", azp: agentId })).toEqual({
    faults: [],
    person: "person-ada",
    agent: agentId,
  });
});

test("an agent that acts alone gives no person", () => {
  expect(check({ ...goodClaims, sub: agentId })).toEqual({
    faults: [],
    person: undefined,
    agent: agentId,
  });
});

test("an azp that is not the agent id gives a fault that names both values", () => {
  const result = check({
    ...goodClaims,
    sub: "person-ada",
    azp: "agent-other",
  });

  expect(result.faults).toHaveLength(1);
  expect(result.faults[0]).toContain("agent-other");
  expect(result.faults[0]).toContain(agentId);
  expect(result.person).toBeUndefined();
});

test("an act claim gives a fault that names the claims to read", () => {
  const result = check({
    ...goodClaims,
    sub: "person-ada",
    azp: agentId,
    act: { sub: agentId },
  });

  expect(result.faults).toEqual([actFault]);
  expect(result.person).toBeUndefined();
});

test("a sub that is missing or not a non-empty string gives a fault and no person", () => {
  const missing = check({ ...goodClaims, azp: agentId });
  const empty = check({ ...goodClaims, sub: "", azp: agentId });

  expect(missing.faults).toEqual([expect.stringContaining("`sub`")]);
  expect(missing.person).toBeUndefined();
  expect(empty.faults).toEqual([expect.stringContaining("`sub`")]);
  expect(empty.person).toBeUndefined();
});

test("a sub equal to the agent id gives a fault when azp is the agent id", () => {
  const result = check({ ...goodClaims, sub: agentId, azp: agentId });

  expect(result.faults).toEqual([expect.stringContaining("`sub`")]);
  expect(result.person).toBeUndefined();
});

test("a sub that is not the agent id gives a fault when azp is absent", () => {
  const result = check({ ...goodClaims, sub: "person-ada" });

  expect(result.faults).toEqual([expect.stringContaining("person-ada")]);
  expect(result.person).toBeUndefined();
});
