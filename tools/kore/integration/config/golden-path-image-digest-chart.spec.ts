import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { withoutSourceHeaders } from "./golden-source-headers-support.js";

const run = promisify(execFile);
const lockFrontendDigest = `sha256:${"a".repeat(64)}`;
const lockBffDigest = `sha256:${"b".repeat(64)}`;
const releaseBffDigest = `sha256:${"f".repeat(64)}`;
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@${lockFrontendDigest}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@${lockBffDigest}`;
const revision = "c".repeat(40);
const defaultGolden =
  "tools/kore/integration/config/fixtures/golden-path-workload-default.golden.yaml";
const flagOnGolden =
  "tools/kore/integration/config/fixtures/golden-path-workload-image-digest-env.golden.yaml";
const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: lockFrontendDigest,
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: lockBffDigest,
  },
});

async function helm(chart: string, ...set: string[]): Promise<string[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    chart,
    join(root, "infra/charts", chart),
    ...set,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

const workload = (...set: string[]) =>
  helm(
    "golden-path-workload",
    "--set",
    "service=auth",
    "--set",
    `frontend.image=${frontend}`,
    "--set",
    `bff.image=${bff}`,
    ...set,
  );

const delivery = (...set: string[]) =>
  helm(
    "golden-path-delivery",
    "--set",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set",
    `revision=${revision}`,
    "--set",
    "environment=local",
    "--set-json",
    `templateImages=${lockEntries}`,
    ...set,
  );

const flagOn = ["--set", "imageDigestEnv=true"];

const deployment = (docs: string[], name: string) =>
  docs.find(
    (doc) =>
      /^kind: Deployment$/m.test(doc) && doc.includes(`\n  name: ${name}\n`),
  )!;

const imageDigests = (doc: string) =>
  [...doc.matchAll(/image: "[^"]*@([^"]+)"/g)].map((match) => match[1]);

const digestEnvValues = (doc: string) =>
  [...doc.matchAll(/- name: KORE_IMAGE_DIGEST\n\s+value: "([^"]*)"/g)].map(
    (match) => match[1],
  );

const release = JSON.stringify({
  components: {
    bff: {
      digest: releaseBffDigest,
      attestation: `ghcr.io/corekraft/kore/kotlin-bff-template@${releaseBffDigest}`,
    },
  },
});

const signin = [
  "--set",
  "ingress.host=auth.acme.kore.internal",
  "--set",
  "ingress.gatewayClassName=agentgateway",
  "--set",
  "ingress.issuer=kore-local-ca",
  "--set",
  "signin.enabled=true",
  "--set-string",
  "signin.issuerUri=https://keycloak.kore.internal/realms/platform",
];

test("with golden-path-image-digest-env off the workload render is byte-identical to the default golden, which is main's render", async () => {
  const root = await findRoot();
  const docs = await workload();
  assert.equal(
    withoutSourceHeaders(docs.join("\n---\n")).trimEnd(),
    withoutSourceHeaders(
      await readFile(join(root, defaultGolden), "utf8"),
    ).trimEnd(),
  );
});

test("with golden-path-image-digest-env off no container of the workload or of the sign-in BFF carries KORE_IMAGE_DIGEST", async () => {
  const plain = (await workload()).join("\n");
  const sso = (await workload(...signin)).join("\n");
  expect(plain).not.toContain("KORE_IMAGE_DIGEST");
  expect(sso).not.toContain("KORE_IMAGE_DIGEST");
});

test("with golden-path-image-digest-env on the workload render is byte-identical to its golden, so a change to the flag-on render cannot recur unnoticed", async () => {
  const root = await findRoot();
  const docs = await workload(...flagOn);
  assert.equal(
    withoutSourceHeaders(docs.join("\n---\n")).trimEnd(),
    withoutSourceHeaders(
      await readFile(join(root, flagOnGolden), "utf8"),
    ).trimEnd(),
  );
});

test("with the flag on each container gets KORE_IMAGE_DIGEST set to the lock digest of its own image", async () => {
  const docs = await workload(...flagOn);
  expect(digestEnvValues(deployment(docs, "auth-frontend"))).toEqual([
    lockFrontendDigest,
  ]);
  expect(digestEnvValues(deployment(docs, "auth-bff"))).toEqual([
    lockBffDigest,
  ]);
});

test("with the flag on and a release digest the BFF's variable is its image's release digest; the frontend keeps the lock digest", async () => {
  const docs = await workload(...flagOn, "--set-json", `spec=${release}`);
  const bffDoc = deployment(docs, "auth-bff");
  expect(imageDigests(bffDoc)).toEqual([releaseBffDigest]);
  expect(digestEnvValues(bffDoc)).toEqual([releaseBffDigest]);
  expect(digestEnvValues(deployment(docs, "auth-frontend"))).toEqual([
    lockFrontendDigest,
  ]);
});

test("with the flag on and sign-in on the init container carries the variable too, so every BFF container names its digest", async () => {
  const bffDoc = deployment(await workload(...flagOn, ...signin), "auth-bff");
  expect(imageDigests(bffDoc)).toEqual([lockBffDigest, lockBffDigest]);
  expect(digestEnvValues(bffDoc)).toEqual([lockBffDigest, lockBffDigest]);
});

test("the ApplicationSet passes imageDigestEnv to each workload only while golden-path-image-digest-env is on", async () => {
  const on = (await delivery(...flagOn))[0]!;
  assert.match(on, /name: imageDigestEnv\s+value: "true"/);
  const off = (await delivery())[0]!;
  assert.doesNotMatch(off, /imageDigestEnv/);
});
