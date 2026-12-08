import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  keylessTrust,
  named,
  records,
  render,
  root,
} from "./image-policy-render-support.js";

const flagOffSnapshot = join(
  root,
  "tools/kore/src/platform/fixtures/image-policy.app-delivery-off.yaml",
);

const checkout = {
  service: "checkout",
  repository: "github.com/example-org/checkout",
  digests: [`sha256:${"a".repeat(64)}`],
};

const predicateTypes = [
  "urn:kore:eval-result:v1",
  "urn:kore:flags-manifest:v1",
  "urn:kore:migration-plan:v1",
];

const onWithAppDelivery = (on: boolean): string[] => [
  "--set",
  "features.suborg-image-policy=true",
  "--set",
  `features.app-delivery=${on}`,
  ...records([checkout]),
];

const withoutComments = (text: string): string =>
  text
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");

test("with app-delivery off, the rendered objects equal main's snapshot, comment lines aside", async () => {
  assert.equal(
    withoutComments(render(keylessTrust, ...onWithAppDelivery(false))),
    await readFile(flagOffSnapshot, "utf8"),
  );
});

test("with app-delivery on, the application image policy requires all three attestations", () => {
  const policy = named(
    render(keylessTrust, ...onWithAppDelivery(true)),
    "kore-app-checkout",
  );
  assert.ok(policy, "kore-app-checkout renders");
  for (const predicateType of predicateTypes) {
    assert.match(policy, new RegExp(`predicateType: "${predicateType}"`));
  }
  assert.equal(
    (policy.match(/predicateType: /g) ?? []).length,
    predicateTypes.length,
  );
});

test("with app-delivery on, the attested application policy starts in warn mode, the audit mode of a new policy", () => {
  const policy = named(
    render(keylessTrust, ...onWithAppDelivery(true)),
    "kore-app-checkout",
  );
  assert.ok(policy, "kore-app-checkout renders");
  assert.match(policy, /^  mode: warn$/m);
  assert.doesNotMatch(policy, /^  mode: enforce$/m);
});

test("with app-delivery on, the attestation policy keeps the signature identities the authority already lists", () => {
  const policy = named(
    render(keylessTrust, ...onWithAppDelivery(true)),
    "kore-app-checkout",
  );
  assert.ok(policy, "kore-app-checkout renders");
  assert.equal(
    (policy.match(/subject: "https:\/\/github\.com\/corekraft\/kore/g) ?? [])
      .length,
    keylessTrust.subjects.length,
  );
});
