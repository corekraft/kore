import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { chart, named, records, root } from "./image-policy-render-support.js";

const overlayOf = (environment: string): string =>
  join(root, `infra/environments/${environment}/values/image-policy.yaml`);

const localOverlay = overlayOf("local");

const issuer = "https://token.actions.githubusercontent.com";
const listed =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@808fdaeb29f14b7be94277515a847cb2681371bc";
const identityCorrection =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@bb91b02986f1e1b532c8539f3e4c0ecd833b8a54";

const agentRuntime = "kore-app-agent-runtime";
const mirror = "kore-app-agent-runtime-mirror";
const localFlags = [
  "--set",
  "features.local-app-admission=true",
  "--set",
  "features.agent-runtime-service=true",
];

const renderWith = (file: string, args: string[]): string =>
  execFileSync(
    "helm",
    [
      "template",
      "kore-image-policy",
      chart,
      "-f",
      file,
      "--set-string",
      "platform.registry.address=registry.example:5000",
      ...records([]),
      ...args,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );

const outcome = (file: string, args: string[]): string => {
  try {
    return renderWith(file, args);
  } catch (error) {
    const stderr = (error as { stderr?: string | Buffer }).stderr;
    return `refused: ${String(stderr ?? (error as Error).message)}`;
  }
};

const policyOf = (rendered: string, name: string): string => {
  const policy = named(rendered, name);
  assert.ok(policy, `${name} renders`);
  return policy;
};

test("with local-app-admission and agent-runtime-service on, kore-local renders the agent-runtime policy beside the local key and the listed subject", () => {
  const policy = policyOf(renderWith(localOverlay, localFlags), agentRuntime);
  assert.match(policy, /mode: enforce/);
  assert.match(policy, /name: local-signing-key/);
  assert.match(policy, /name: "kore-local-signing-pub"/);
  assert.match(policy, /namespace: "cosign-system"/);
  assert.match(policy, /name: app-image-workflow/);
  assert.ok(policy.includes(`issuer: "${issuer}"`));
  assert.ok(policy.includes(`subject: "${listed}"`));
  assert.ok(policy.includes('"ghcr.io/corekraft/agent-runtime/**"'));
});

test("with local-app-admission and agent-runtime-service on, kore-local renders no mirror policy, because nothing pulls the mirror name", () => {
  assert.equal(named(renderWith(localOverlay, localFlags), mirror), undefined);
});

test("the agent-runtime policy names exactly the local key and the two listed subjects, with no pattern, no warn mode and no attestation", () => {
  const policy = policyOf(renderWith(localOverlay, localFlags), agentRuntime);
  const subjects = [...policy.matchAll(/subject: "([^"]*)"/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(subjects, [listed, identityCorrection]);
  assert.equal(policy.match(/ key:/g)?.length, 1);
  assert.doesNotMatch(policy, /mode: warn/);
  assert.doesNotMatch(policy, /attestations|subjectRegExp|issuerRegExp/);
});

test("the local overlay renders the agent-runtime policy with no trust.appSubjects and no agentRuntimeMirrorSubjects", async () => {
  const values = await readFile(localOverlay, "utf8");
  assert.doesNotMatch(values, /appSubjects|agentRuntimeMirrorSubjects/);
  renderWith(localOverlay, localFlags);
});

test("with agent-runtime-service off, local-app-admission renders no agent-runtime policy", () => {
  const rendered = renderWith(localOverlay, [
    "--set",
    "features.local-app-admission=true",
  ]);
  assert.equal(named(rendered, agentRuntime), undefined);
  assert.equal(named(rendered, mirror), undefined);
});

test("with local-app-admission off and agent-runtime-service on, kore-local still refuses the render as it does today", () => {
  const refusal = outcome(localOverlay, [
    "--set",
    "features.local-app-admission=false",
    "--set",
    "features.agent-runtime-service=true",
  ]);
  assert.match(refusal, /trust\.agentRuntimeMirrorSubjects must name/);
});

test("with local-app-admission on and no app subject listed, the render fails and names appSigners", () => {
  const refusal = outcome(localOverlay, [
    ...localFlags,
    "--set-json",
    `appSigners={"trust":{"type":"keyless","issuer":"${issuer}"}}`,
  ]);
  assert.match(refusal, /appSigners\.trust\.subjects/);
});

test("with local-app-admission off, the render of local, nonprod and prod is the same to the byte as with the flag absent", () => {
  for (const environment of ["local", "nonprod", "prod"]) {
    for (const service of ["false", "true"]) {
      const serviceFlag = [
        "--set",
        `features.agent-runtime-service=${service}`,
      ];
      assert.equal(
        outcome(overlayOf(environment), [
          ...serviceFlag,
          "--set",
          "features.local-app-admission=false",
        ]),
        outcome(overlayOf(environment), serviceFlag),
        `${environment} with agent-runtime-service ${service}`,
      );
    }
  }
});

test("with local-app-admission on, the platform rule still holds only the local key", () => {
  const platform = named(
    renderWith(localOverlay, localFlags),
    "kore-platform-images",
  );
  assert.ok(platform, "kore-platform-images renders");
  assert.match(platform, /name: local-signing-key/);
  assert.doesNotMatch(platform, /app-image-workflow/);
});
