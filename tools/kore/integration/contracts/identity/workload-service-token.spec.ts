import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../../src/config/index.js";

const run = promisify(execFile);
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

async function workload(extraArgs: string[] = []): Promise<string[]> {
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
    ...extraArgs,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

const named = (docs: string[], kind: string, name: string) =>
  docs.find(
    (doc) =>
      new RegExp(`^kind: ${kind}$`, "m").test(doc) &&
      doc.includes(`\n  name: ${name}\n`),
  ) ?? "";

test.skip("request 6930: the BFF mounts a projected service account token for kore-token-exchange at /var/run/secrets/kore/token, read only, once its request lands", async () => {
  const docs = await workload([
    "--set",
    "serviceToken.audience=kore-token-exchange",
  ]);
  const bffDeployment = named(docs, "Deployment", "auth-bff");
  expect(bffDeployment).toContain("projected:");
  expect(bffDeployment).toContain("serviceAccountToken:");
  expect(bffDeployment).toContain("audience: kore-token-exchange");
  expect(bffDeployment).toContain("expirationSeconds: 600");
  expect(bffDeployment).toContain("mountPath: /var/run/secrets/kore/token");
  expect(bffDeployment).toContain("readOnly: true");
});

test("a render with no serviceToken value holds no service account token and no kore/token path", async () => {
  const docs = await workload();
  const rendered = docs.join("\n");
  expect(rendered).not.toContain("serviceAccountToken");
  expect(rendered).not.toContain("kore/token");
});
