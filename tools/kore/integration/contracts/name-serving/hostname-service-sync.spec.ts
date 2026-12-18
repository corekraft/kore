import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "vitest";
import {
  loadRepository,
  type Repository,
} from "../../../src/config/index.js";
import { platformHostnameOwnershipFlag as flag } from "../../../src/config/features.js";
import { helmTemplateArgs } from "../../../src/platform/index.js";
import { withAbsoluteChart } from "../../../src/testing/index.js";

const serviceEntry =
  /^\s*- \{ group: platform\.kore\.dev, version: v1alpha1, kind: Service \}$/m;

function withFlag(repository: Repository, value: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, [flag]: value },
    },
  };
}

function renderPolicySync(repository: Repository): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-policy-sync",
  )!;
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

test.skip("the policy sync lists the Service with platform-hostname-ownership on, once [Capability request: the policy sync replicates the Service and the reserved-name ConfigMap behind platform-hostname-ownership](https://github.com/corekraft/kore/issues/6600) lands", async () => {
  const base = await loadRepository("local");
  assert.match(
    renderPolicySync(withFlag(base, true)),
    serviceEntry,
  );
  assert.doesNotMatch(
    renderPolicySync(withFlag(base, false)),
    serviceEntry,
  );
});
