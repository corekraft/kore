import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "vitest";
import {
  enabledComponents,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

async function nonprodWithInClusterCa(): Promise<Repository> {
  const repository = await loadRepository("nonprod");
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "in-cluster-ca": true,
      },
    },
  };
}

function renderCertificate(repository: Repository): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-local-tls",
  );
  assert.ok(component, "kore-local-tls is in the catalog");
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

function documentsNamed(output: string, kind: string, name: string): string[] {
  return output
    .split(/^---$/m)
    .filter(
      (document) =>
        new RegExp(`^kind: ${kind}$`, "m").test(document) &&
        new RegExp(`^  name: ${name}$`, "m").test(document),
    );
}

test("the nonprod platform-certificate chart renders the kore-local-ca ClusterIssuer with in-cluster-ca on", async () => {
  const repository = await nonprodWithInClusterCa();
  assert.ok(
    enabledComponents(repository).some((c) => c.name === "kore-local-tls"),
    "kore-local-tls is enabled in nonprod",
  );
  const output = renderCertificate(repository);
  assert.equal(
    documentsNamed(output, "ClusterIssuer", "kore-local-ca").length,
    1,
  );
});

test("the nonprod platform-certificate chart signs with the kore-local-ca-key-pair Secret that cert-manager creates", async () => {
  const repository = await nonprodWithInClusterCa();
  const output = renderCertificate(repository);
  const [issuer] = documentsNamed(output, "ClusterIssuer", "kore-local-ca");
  assert.match(
    issuer ?? "",
    /^ {2}ca:\n {4}secretName: kore-local-ca-key-pair$/m,
  );
});
