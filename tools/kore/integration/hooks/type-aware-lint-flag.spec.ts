import assert from "node:assert/strict";
import { describe, test } from "vitest";

const modulePath = "../../.husky/type-aware-lint-flag.mjs";
const { TYPE_AWARE_LINT_IN_CI_FLAG, typeAwareLintInCiOn } = (await import(
  modulePath
)) as {
  TYPE_AWARE_LINT_IN_CI_FLAG: string;
  typeAwareLintInCiOn: (overlayText: string) => boolean;
};

const overlayWith = (features: Record<string, unknown>) =>
  JSON.stringify({ name: "local", features });

describe("the type-aware-lint-in-ci flag reader", () => {
  test("names the flag the local overlay declares", () => {
    assert.equal(TYPE_AWARE_LINT_IN_CI_FLAG, "type-aware-lint-in-ci");
  });

  test("is on only when the local overlay sets the flag to true", () => {
    assert.equal(
      typeAwareLintInCiOn(overlayWith({ [TYPE_AWARE_LINT_IN_CI_FLAG]: true })),
      true,
    );
  });

  test("is off when the overlay sets the flag to false", () => {
    assert.equal(
      typeAwareLintInCiOn(overlayWith({ [TYPE_AWARE_LINT_IN_CI_FLAG]: false })),
      false,
    );
  });

  test("is off when the overlay does not declare the flag, so the host keeps the type-aware lint", () => {
    assert.equal(typeAwareLintInCiOn(overlayWith({})), false);
  });

  test("is off when the flag holds a string, not the boolean true", () => {
    assert.equal(
      typeAwareLintInCiOn(
        overlayWith({ [TYPE_AWARE_LINT_IN_CI_FLAG]: "true" }),
      ),
      false,
    );
  });

  test("refuses an overlay that is not JSON, and names the file to fix", () => {
    assert.throws(
      () => typeAwareLintInCiOn("{ not json"),
      /infra\/environments\/local\/environment\.yaml.*Fix its syntax/s,
    );
  });
});
