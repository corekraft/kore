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

const renderedPolicy = (on: boolean, name: string): string => {
  const policy = named(render(keylessTrust, ...onWithAppDelivery(on)), name);
  assert.ok(policy, `${name} renders`);
  return policy;
};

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

test("with app-delivery on, the signature policy's authority carries no attestations", () => {
  const policy = renderedPolicy(true, "kore-app-checkout");
  assert.doesNotMatch(policy, /attestations:/);
  assert.doesNotMatch(policy, /predicateType:/);
  assert.doesNotMatch(policy, /urn:kore:/);
  assert.match(policy, /^    - name: platform-workflow$/m);
});

test("with app-delivery on or off, the signature policy stays in enforce mode, and the flag changes none of its object", () => {
  const on = renderedPolicy(true, "kore-app-checkout");
  const off = renderedPolicy(false, "kore-app-checkout");
  assert.equal(on, off);
  assert.match(on, /^  mode: enforce$/m);
  assert.doesNotMatch(on, /^  mode: warn$/m);
});

test("with app-delivery on, a separate attestation policy requires all three attestations", () => {
  const policy = renderedPolicy(true, "kore-app-attestations-checkout");
  for (const predicateType of predicateTypes) {
    assert.match(policy, new RegExp(`predicateType: "${predicateType}"`));
  }
  assert.equal(
    (policy.match(/predicateType: /g) ?? []).length,
    predicateTypes.length,
  );
});

test("with app-delivery on, the attestation policy starts in warn mode, the audit mode of a new policy", () => {
  const policy = renderedPolicy(true, "kore-app-attestations-checkout");
  assert.match(policy, /^  mode: warn$/m);
  assert.doesNotMatch(policy, /^  mode: enforce$/m);
});

test("with app-delivery on, the attestation policy's authority keeps the signature identities and names its own authority", () => {
  const policy = renderedPolicy(true, "kore-app-attestations-checkout");
  assert.equal(
    (policy.match(/subject: "https:\/\/github\.com\/corekraft\/kore/g) ?? [])
      .length,
    keylessTrust.subjects.length,
  );
  assert.match(policy, /^    - name: platform-attestations$/m);
  assert.doesNotMatch(policy, /^    - name: platform-workflow$/m);
});

test("with app-delivery on, the attestation policy's rule reads the attestations shape and binds them to the record's repository", () => {
  const policy = renderedPolicy(true, "kore-app-attestations-checkout");
  assert.match(
    policy,
    /input\.authorityMatches\["platform-attestations"\]\.attestations/,
  );
  assert.match(policy, /"repository":"github\.com\/example-org\/checkout"/);
});

const platformWorkflowSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@0123456789abcdef0123456789abcdef01234567";

test("a platform workflow SHA subject trusts app images only: the platform image policies never list it", () => {
  const trust = {
    ...keylessTrust,
    subjects: [...keylessTrust.subjects, platformWorkflowSubject],
  };
  for (const on of [true, false]) {
    const rendered = render(trust, ...onWithAppDelivery(on));
    for (const name of ["kore-platform-images", "kore-template-images"]) {
      const policy = named(rendered, name);
      assert.ok(policy, `${name} renders`);
      assert.doesNotMatch(policy, /app-images\.yml/);
    }
  }
});

test("a platform workflow SHA subject still trusts the app image policy it is for", () => {
  const trust = {
    ...keylessTrust,
    subjects: [...keylessTrust.subjects, platformWorkflowSubject],
  };
  const policy = named(
    render(trust, ...onWithAppDelivery(true)),
    "kore-app-checkout",
  );
  assert.ok(policy, "kore-app-checkout renders");
  assert.match(policy, /app-images\.yml@0123456789abcdef/);
});

test("with app-delivery off, no attestation policy renders", () => {
  assert.equal(
    named(
      render(keylessTrust, ...onWithAppDelivery(false)),
      "kore-app-attestations-checkout",
    ),
    undefined,
  );
});
