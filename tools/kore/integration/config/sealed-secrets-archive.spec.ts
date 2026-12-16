import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";

const archivePath = "infra/catalog/charts/sealed-secrets-2.22.0.tgz";
const ociDigest =
  "sha256:3119a2fe909d355389887f90409159d49a939cd7567f5289c29e6629be37057f";
const unreachable = "http://127.0.0.1:9";

async function sealedSecrets() {
  const repository = await loadRepository("nonprod");
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === "sealed-secrets",
  );
  assert.ok(component, "the catalog names no sealed-secrets component");
  return { repository, component };
}

test("the catalog records the sha256 of the committed sealed-secrets archive, and the digest it came from is the one in the compatibility matrix", async () => {
  const { repository, component } = await sealedSecrets();
  const bytes = await readFile(join(repository.root, archivePath));
  assert.equal(component.archive?.path, archivePath);
  assert.equal(
    component.archive?.sha256,
    createHash("sha256").update(bytes).digest("hex"),
  );
  const matrix = await readFile(
    join(repository.root, "infra/catalog/compatibility.md"),
    "utf8",
  );
  assert.ok(matrix.includes(ociDigest), `compatibility.md lacks ${ociDigest}`);
});

test("the sealed-secrets component renders from the committed archive while no registry is reachable", async () => {
  const { repository, component } = await sealedSecrets();
  const args = helmTemplateArgs(repository, component);
  assert.equal(args[2], join(repository.root, archivePath));
  assert.ok(
    !args.some((arg) => arg.includes("docker.io")),
    "the template arguments name Docker Hub",
  );
  const { stdout } = await new ProcessRunner().run("helm", args, {
    capture: true,
    cwd: repository.root,
    env: {
      ...process.env,
      HTTPS_PROXY: unreachable,
      HTTP_PROXY: unreachable,
      HELM_REGISTRY_CONFIG: join(repository.root, ".kore/no-registry-login"),
    },
  });
  assert.match(stdout, /^kind: Deployment$/m);
  assert.match(stdout, /^ {2}name: sealed-secrets$/m);
});
