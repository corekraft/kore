import { expect, test } from "vitest";
import { checkToken, tokenLifetimeSeconds } from "./identity-token-check.js";

const issuer = "https://identity.kore.test/realms/kore";
const audience = "kore-gateway";
const scope = "flags:read";
const nowSeconds = 1_800_000_000;

const goodClaims: Record<string, unknown> = {
  iss: issuer,
  aud: audience,
  iat: nowSeconds,
  exp: nowSeconds + 120,
  scope: "flags:read",
};

function check(claims: Record<string, unknown>): string[] {
  return checkToken({ claims, issuer, audience, scope, nowSeconds });
}

function without(claims: Record<string, unknown>, claim: string) {
  const copy = { ...claims };
  delete copy[claim];
  return copy;
}

test("a good token passes", () => {
  expect(check(goodClaims)).toEqual([]);
});

test("the code refuses a wrong issuer", () => {
  expect(check({ ...goodClaims, iss: "https://elsewhere.test" })).toEqual([
    expect.stringContaining("`iss`"),
  ]);
});

test("the code refuses a missing issuer", () => {
  expect(check(without(goodClaims, "iss"))).toEqual([
    expect.stringContaining("`iss`"),
  ]);
});

test("the code refuses a wrong audience", () => {
  expect(check({ ...goodClaims, aud: "another-app" })).toEqual([
    expect.stringContaining("`aud`"),
  ]);
});

test("an audience list that holds the audience passes", () => {
  expect(check({ ...goodClaims, aud: ["another-app", audience] })).toEqual([]);
});

test("the code refuses a missing expiry", () => {
  expect(check(without(goodClaims, "exp"))).toEqual([
    expect.stringContaining("`exp`"),
  ]);
});

test("the code refuses an expired token", () => {
  expect(check({ ...goodClaims, exp: nowSeconds - 1 })).toEqual([
    expect.stringContaining("`exp`"),
  ]);
});

test("the code refuses a token that expires at the same second", () => {
  expect(check({ ...goodClaims, exp: nowSeconds })).toEqual([
    expect.stringContaining("`exp`"),
  ]);
});

test("the code refuses a lifetime of 301 seconds", () => {
  expect(
    check({
      ...goodClaims,
      exp: nowSeconds + tokenLifetimeSeconds + 1,
    }),
  ).toEqual([expect.stringContaining("`exp`")]);
});

test("a lifetime of 300 seconds passes", () => {
  expect(
    check({
      ...goodClaims,
      exp: nowSeconds + tokenLifetimeSeconds,
    }),
  ).toEqual([]);
});

test("the code refuses a missing issued-at", () => {
  expect(check(without(goodClaims, "iat"))).toEqual([
    expect.stringContaining("`iat`"),
  ]);
});

test("the code refuses an issued-at in the future", () => {
  expect(
    check({
      ...goodClaims,
      iat: nowSeconds + 1,
      exp: nowSeconds + 120,
    }),
  ).toEqual([expect.stringContaining("`iat`")]);
});

test("the code refuses a missing scope claim", () => {
  expect(check(without(goodClaims, "scope"))).toEqual([
    expect.stringContaining("`scope`"),
  ]);
});

test("the code refuses a scope that is not in the claim", () => {
  expect(check({ ...goodClaims, scope: "profile" })).toEqual([
    expect.stringContaining("`scope`"),
  ]);
});

test("a scope that is one of many passes", () => {
  expect(check({ ...goodClaims, scope: "profile flags:read openid" })).toEqual(
    [],
  );
});
