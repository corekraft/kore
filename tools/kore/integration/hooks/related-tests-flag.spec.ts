import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "vitest";

const modulePath = "../../.husky/related-tests-flag.mjs";
const { LOCAL_OVERLAY, RELATED_TESTS_IN_CI_FLAG, relatedTestsInCiOn } =
  (await import(modulePath)) as {
    LOCAL_OVERLAY: string;
    RELATED_TESTS_IN_CI_FLAG: string;
    relatedTestsInCiOn: (overlayText: string) => boolean;
  };

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));

const overlayWith = (features: Record<string, unknown>) =>
  JSON.stringify({ name: "local", features });

describe("the related-tests-in-ci flag reader", () => {
  test("the local overlay declares the flag as a boolean, so the reader finds it", () => {
    const overlay = JSON.parse(
      readFileSync(join(repoRoot, LOCAL_OVERLAY), "utf8"),
    ) as { features: Record<string, unknown> };
    assert.ok(RELATED_TESTS_IN_CI_FLAG in overlay.features);
    assert.equal(typeof overlay.features[RELATED_TESTS_IN_CI_FLAG], "boolean");
  });

  test("the local overlay ships the flag off, so no host runs the related tests in CI by default", () => {
    const overlay = JSON.parse(
      readFileSync(join(repoRoot, LOCAL_OVERLAY), "utf8"),
    ) as { features: Record<string, unknown> };
    assert.equal(overlay.features[RELATED_TESTS_IN_CI_FLAG], false);
  });

  test("is on only when the local overlay sets the flag to true", () => {
    assert.equal(
      relatedTestsInCiOn(overlayWith({ [RELATED_TESTS_IN_CI_FLAG]: true })),
      true,
    );
  });

  test("is off when the overlay sets the flag to false", () => {
    assert.equal(
      relatedTestsInCiOn(overlayWith({ [RELATED_TESTS_IN_CI_FLAG]: false })),
      false,
    );
  });

  test("is off when the overlay does not declare the flag, so the hook keeps its related tests", () => {
    assert.equal(relatedTestsInCiOn(overlayWith({})), false);
  });

  test("is off when the flag holds a string, not the boolean true", () => {
    assert.equal(
      relatedTestsInCiOn(overlayWith({ [RELATED_TESTS_IN_CI_FLAG]: "true" })),
      false,
    );
  });

  test("refuses an overlay that is not JSON, and names the file to fix", () => {
    assert.throws(
      () => relatedTestsInCiOn("{ not json"),
      /infra\/environments\/local\/environment\.yaml.*related-tests-in-ci.*Fix its syntax/s,
    );
  });
});
