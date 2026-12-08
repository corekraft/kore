import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const lockFrontendDigest = `sha256:${"a".repeat(64)}`;
const lockBffDigest = `sha256:${"b".repeat(64)}`;
const releaseBffDigest = `sha256:${"f".repeat(64)}`;
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@${lockFrontendDigest}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@${lockBffDigest}`;

async function workload(...set: string[]): Promise<string[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    "--set",
    "service=auth",
    "--set",
    `frontend.image=${frontend}`,
    "--set",
    `bff.image=${bff}`,
    ...set,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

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

test("with no release each container's KORE_IMAGE_DIGEST is the lock digest of its image", async () => {
  const docs = await workload();
  expect(digestEnvValues(deployment(docs, "auth-frontend"))).toEqual([
    lockFrontendDigest,
  ]);
  expect(digestEnvValues(deployment(docs, "auth-bff"))).toEqual([
    lockBffDigest,
  ]);
});

test("with a release digest the BFF's variable is its image's release digest; the frontend keeps the lock digest", async () => {
  const docs = await workload("--set-json", `spec=${release}`);
  const bffDoc = deployment(docs, "auth-bff");
  expect(imageDigests(bffDoc)).toEqual([releaseBffDigest]);
  expect(digestEnvValues(bffDoc)).toEqual([releaseBffDigest]);
  expect(digestEnvValues(deployment(docs, "auth-frontend"))).toEqual([
    lockFrontendDigest,
  ]);
});

test("with sign-in on the init container carries the variable too, so every BFF container names its digest", async () => {
  const bffDoc = deployment(await workload(...signin), "auth-bff");
  expect(imageDigests(bffDoc)).toEqual([lockBffDigest, lockBffDigest]);
  expect(digestEnvValues(bffDoc)).toEqual([lockBffDigest, lockBffDigest]);
});
