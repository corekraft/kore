import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "vitest";
import { chart, named, records, root } from "./image-policy-render-support.js";

const localOverlay = join(
  root,
  "infra/environments/local/values/image-policy.yaml",
);

const issuer = "https://token.actions.githubusercontent.com";
const listed =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@808fdaeb29f14b7be94277515a847cb2681371bc";

const policyName = "kore-app-agent-runtime-local";

const render = (on: boolean, ...extra: string[]): string =>
  execFileSync(
    "helm",
    [
      "template",
      "kore-image-policy",
      chart,
      "-f",
      localOverlay,
      "--set-string",
      "platform.registry.address=registry.example:5000",
      "--set",
      `features.local-app-admission=${on}`,
      ...records([]),
      ...extra,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );

const renderedAdmission = (): string => {
  const policy = named(render(true), policyName);
  assert.ok(policy, `${policyName} renders`);
  return policy;
};

test("with local-app-admission on, kore-local admits the agent-runtime images under the local key or the listed app subject", () => {
  const policy = renderedAdmission();
  assert.match(policy, /mode: enforce/);
  assert.match(policy, /glob: "ghcr\.io\/corekraft\/agent-runtime\/\*\*"/);
  assert.match(policy, /name: local-signing-key/);
  assert.match(policy, /name: "kore-local-signing-pub"/);
  assert.match(policy, /namespace: "cosign-system"/);
  assert.match(policy, /name: app-image-workflow/);
  assert.ok(policy.includes(`issuer: "${issuer}"`), "the GitHub issuer");
  assert.ok(
    policy.includes(`subject: "${listed}"`),
    "the exact listed subject",
  );
});

test("the admission policy names exactly the local key and the one listed subject, with no pattern, no warn mode and no attestation", () => {
  const policy = renderedAdmission();
  const subjects = [...policy.matchAll(/subject: "([^"]*)"/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(subjects, [listed]);
  assert.equal(policy.match(/ key:/g)?.length, 1);
  assert.doesNotMatch(policy, /mode: warn/);
  assert.doesNotMatch(policy, /attestations|subjectRegExp|issuerRegExp/);
});

test("with local-app-admission off, kore-local renders no agent-runtime admission policy", () => {
  assert.equal(named(render(false), policyName), undefined);
});

test("with local-app-admission off, the admission render of kore-local is the same to the byte with and without appSigners", () => {
  assert.equal(render(false), render(false, "--set-json", "appSigners=null"));
});

test("with local-app-admission on and no app subject listed, the render fails and names appSigners", () => {
  assert.throws(
    () =>
      render(
        true,
        "--set-json",
        `appSigners={"trust":{"type":"keyless","issuer":"${issuer}"}}`,
      ),
    /appSigners\.trust\.subjects/,
  );
});

test("with local-app-admission on, the platform rule still holds only the local key", () => {
  const platform = named(render(true), "kore-platform-images");
  assert.ok(platform, "kore-platform-images renders");
  assert.match(platform, /name: local-signing-key/);
  assert.doesNotMatch(platform, /app-image-workflow/);
});
