import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

const koreLocalTls = "kore-local-tls";
const koreLocalTlsValues = [
  "infra/environments/nonprod/values/kore-local-tls.yaml",
];

function renderKoreLocalTls(repository: Repository): string {
  const component = repository.catalog.components.find(
    (c) => c.name === koreLocalTls,
  );
  assert.ok(component, `${koreLocalTls} is in the catalog`);
  return execFileSync(
    "helm",
    withAbsoluteChart(
      repository,
      component,
      helmTemplateArgs(repository, component),
    ),
    { cwd: repository.root, encoding: "utf8" },
  );
}

function withKoreLocalTlsValues(repository: Repository): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      componentValues: {
        ...repository.environment.componentValues,
        [koreLocalTls]: koreLocalTlsValues,
      },
    },
  };
}

test("the nonprod kore-local-tls values file renders the same manifests while acme-dns01 and acme-issuers are off", async () => {
  const repository = await loadRepository("nonprod");
  assert.equal(repository.environment.features?.["acme-dns01"], false);
  assert.equal(repository.environment.features?.["acme-issuers"], false);
  assert.equal(
    repository.environment.componentValues?.[koreLocalTls],
    undefined,
    "nonprod holds the kore-local-tls values file while overlay-real-domain is off",
  );
  assert.equal(
    renderKoreLocalTls(withKoreLocalTlsValues(repository)),
    renderKoreLocalTls(repository),
  );
});
