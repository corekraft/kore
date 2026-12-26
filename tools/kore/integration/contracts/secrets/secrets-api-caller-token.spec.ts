import { expect, test } from "vitest";
import {
  acceptsEveryToken,
  brokenIdentityIssuers,
  checkCallerTokenContract,
  createIdentityIssuerStub,
  identityRules,
} from "./secrets-api-caller-token-support.js";

test("an identity issuer whose caller tokens carry the audience, groups and azp meets the contract", async () => {
  expect(await checkCallerTokenContract(createIdentityIssuerStub())).toEqual(
    [],
  );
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
