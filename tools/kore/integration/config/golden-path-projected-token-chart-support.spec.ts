import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
export const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
export const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

export async function render(...set: string[]): Promise<string[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    ...set,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

export const service = ["--set", "service=auth"];
export const both = [
  ...service,
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
];
export const frontendOnly = [...service, "--set", `frontend.image=${frontend}`];
export const identityOn = ["--set", "serviceIdentity=true"];
export const undercurrent = {
  audience: "undercurrent-registration",
  path: "/var/run/secrets/undercurrent/token",
  expirationSeconds: 3600,
};
export const tokenWith = (value: object) => [
  "--set-json",
  `projectedToken=${JSON.stringify(value)}`,
];

export const invalidAudienceNames = [
  "kubernetes.default.svc",
  "https://kubernetes.default.svc",
  "https://kubernetes.default.svc.cluster.local",
  "k3s",
  "Undercurrent-Registration",
  "undercurrent_registration",
  "undercurrent-registration-2",
  "undercurrent registration",
  "undercurrent--registration",
  "-undercurrent-registration",
  "undercurrent-registration-",
  "registration",
];

export const invalidRealmIssuerAudiences = [
  "https://kubernetes.default.svc.cluster.local",
  "http://keycloak.platform.kore.internal/realms/platform",
  "https://keycloak.platform.kore.internal/realms/other",
  "https://keycloak.platform.kore.internal/realms/platform/",
  "https://keycloak.platform.kore.internal/realms/platform extra",
  "https://keycloak.platform.kore.internal/realms/platform/extra",
];

const named = (docs: string[], kind: string, name: string) =>
  docs.find(
    (doc) =>
      new RegExp(`^kind: ${kind}$`, "m").test(doc) &&
      doc.includes(`\n  name: ${name}\n`),
  ) ?? "";

export const bffDeployment = (docs: string[]) =>
  named(docs, "Deployment", "auth-bff");
export const frontendDeployment = (docs: string[]) =>
  named(docs, "Deployment", "auth-frontend");

export const tokenVolume = [
  "        - name: service-token",
  "          projected:",
  "            sources:",
  "              - serviceAccountToken:",
  '                  audience: "undercurrent-registration"',
  "                  expirationSeconds: 3600",
  '                  path: "token"',
  "",
].join("\n");

export async function projectedTokenGoldenFixture(): Promise<string> {
  const root = await findRoot();
  return readFile(
    join(
      root,
      "tools/kore/integration/config/fixtures/golden-path-workload-projected-token.golden.yaml",
    ),
    "utf8",
  );
}

test("a render with no projectedToken mounts no projected token in any workload", async () => {
  const docs = await render(...both, ...identityOn);
  expect(docs.join("\n")).not.toContain("serviceAccountToken");
  expect(docs.join("\n")).not.toContain("service-token");
});
