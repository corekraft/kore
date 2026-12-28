import { expect, test } from "vitest";
import {
  acceptsEveryToken,
  brokenIdentityIssuers,
  checkCallerTokenContract,
  createIdentityIssuerStub,
  identityRules,
  serviceClient,
} from "./secrets-api-caller-token-support.js";

const withoutClaim =
  (key: string) =>
  (claims: Record<string, unknown>): Record<string, unknown> =>
    Object.fromEntries(Object.entries(claims).filter(([name]) => name !== key));

test("an identity issuer whose caller tokens carry the audience, groups and azp meets the contract", async () => {
  expect(await checkCallerTokenContract(createIdentityIssuerStub())).toEqual(
    [],
  );
});

test("an identity issuer whose caller tokens carry an azp and no groups claim meets the contract", async () => {
  expect(
    await checkCallerTokenContract(
      createIdentityIssuerStub({
        claims: (claims) => ({
          ...withoutClaim("groups")(claims),
          azp: serviceClient,
        }),
      }),
    ),
  ).toEqual([]);
});

test("the contract refuses an identity issuer whose caller tokens carry neither groups nor azp", async () => {
  const violations = await checkCallerTokenContract(
    createIdentityIssuerStub({
      claims: (claims) => withoutClaim("azp")(withoutClaim("groups")(claims)),
    }),
  );
  expect(violations).toContain(identityRules.carriesClaims);
});

test("the contract refuses a verifier that accepts every token, on each refusal", async () => {
  expect(
    await checkCallerTokenContract(
      createIdentityIssuerStub(),
      acceptsEveryToken,
    ),
  ).toEqual([
    identityRules.wrongAudience,
    identityRules.wrongIssuer,
    identityRules.oldToken,
    identityRules.noMapping,
  ]);
});

test.each(brokenIdentityIssuers)(
  "the contract refuses an identity issuer that $description",
  async ({ defect, breaks }) => {
    const violations = await checkCallerTokenContract(
      createIdentityIssuerStub(defect),
    );
    expect(violations).toContain(breaks);
  },
);
