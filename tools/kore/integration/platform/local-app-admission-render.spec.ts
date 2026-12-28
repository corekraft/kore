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

test("with local-app-admission and agent-runtime-service on, kore-local renders both agent-runtime policies, each beside the local key and the listed subject", () => {
  const rendered = renderWith(localOverlay, localFlags);
  for (const name of [agentRuntime, mirror]) {
    const policy = policyOf(rendered, name);
    assert.match(policy, /mode: enforce/, name);
    assert.match(policy, /name: local-signing-key/, name);
    assert.match(policy, /name: "kore-local-signing-pub"/, name);
    assert.match(policy, /namespace: "cosign-system"/, name);
    assert.match(policy, /name: app-image-workflow/, name);
    assert.ok(policy.includes(`issuer: "${issuer}"`), name);
    assert.ok(policy.includes(`subject: "${listed}"`), name);
  }
});

test("each agent-runtime policy names exactly the local key and the one listed subject, with no pattern, no warn mode and no attestation", () => {
  const rendered = renderWith(localOverlay, localFlags);
  for (const name of [agentRuntime, mirror]) {
    const policy = policyOf(rendered, name);
    const subjects = [...policy.matchAll(/subject: "([^"]*)"/g)].map(
      (match) => match[1],
    );
    assert.deepEqual(subjects, [listed], name);
    assert.equal(policy.match(/ key:/g)?.length, 1, name);
    assert.doesNotMatch(policy, /mode: warn/, name);
    assert.doesNotMatch(
      policy,
      /attestations|subjectRegExp|issuerRegExp/,
      name,
    );
  }
});

test("the mirror policy matches the mirror repository of local by digest and by tag, and the service policy matches ghcr", async () => {
  const { localMirror } = JSON.parse(await readFile(localOverlay, "utf8")) as {
    localMirror: { repository: string };
  };
  const rendered = renderWith(localOverlay, localFlags);
  const mirrorPolicy = policyOf(rendered, mirror);
  const service = `${localMirror.repository}/agent-runtime-service`;
  assert.ok(mirrorPolicy.includes(`"${service}@**"`));
  assert.ok(mirrorPolicy.includes(`"${service}:**"`));
  assert.ok(
    policyOf(rendered, agentRuntime).includes(
      '"ghcr.io/corekraft/agent-runtime/**"',
    ),
  );
});

test("the local overlay renders the agent-runtime policies with no trust.appSubjects and no agentRuntimeMirrorSubjects", async () => {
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

test("with local-app-admission on and no mirror repository, the render fails and names localMirror", () => {
  const refusal = outcome(localOverlay, [
    ...localFlags,
    "--set-json",
    'localMirror={"repository":""}',
  ]);
  assert.match(refusal, /localMirror\.repository/);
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
