import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

const headerName = "x-kore-applied-revision";

function renderPlatformConfig(
  repository: Repository,
  extra: string[] = [],
): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  );
  assert.ok(component, "the catalog lists kore-platform-config");
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...helmTemplateArgs(repository, component),
      ...extra,
    ]),
    { cwd: repository.root, encoding: "utf8" },
  );
}

test("with applied-revision-header off, the offline render of nonprod holds no appliedRevision and no x-kore-applied-revision header", async () => {
  const repository = await loadRepository("nonprod");
  assert.equal(
    repository.environment.features?.["applied-revision-header"],
    false,
  );
  const rendered = renderPlatformConfig(repository);
  assert.doesNotMatch(rendered, /appliedRevision/);
  assert.doesNotMatch(rendered, new RegExp(headerName));
});

test.skip("Capability request: the external gateway serves the applied revision as one response header, behind applied-revision-header (https://github.com/corekraft/kore/issues/6249): with applied-revision-header on and appliedRevision set, the external gateway answers a GET on /kore-applied-revision with one x-kore-applied-revision header", async () => {
  const base = await loadRepository("nonprod");
  const repository: Repository = {
    ...base,
    environment: {
      ...base.environment,
      features: {
        ...base.environment.features,
        "applied-revision-header": true,
      },
    },
  };
  const rendered = renderPlatformConfig(repository, [
    "--set",
    "appliedRevision=sha256:abc",
  ]);
  const routes = rendered
    .split(/^---$/m)
    .filter((doc) => /^kind: HTTPRoute$/m.test(doc))
    .filter((doc) => doc.includes(headerName));
  assert.equal(routes.length, 1, "exactly one HTTPRoute serves the header");
  assert.match(routes[0]!, /\/kore-applied-revision/);
  assert.match(routes[0]!, /sha256:abc/);
});
