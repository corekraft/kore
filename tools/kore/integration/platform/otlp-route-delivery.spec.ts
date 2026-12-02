import assert from "node:assert/strict";
import { test } from "vitest";
import {
  helmInstalledComponents,
  loadRepository,
  platformHelmArgs,
  releaseOwner,
  type Repository,
  internalGateway,
} from "../../src/config/index.js";

async function repositoryWith(
  flags: Record<string, boolean>,
): Promise<Repository> {
  const base = await loadRepository("local");
  return {
    ...base,
    environment: {
      ...base.environment,
      platform: { domain: "kore.internal", organizationId: "platform" },
      features: { ...base.environment.features, ...flags },
    },
  };
}

test("with platform-argocd-delivery and otlp-route on, the OTLP route stays on the Helm path and is not handed to Argo CD", async () => {
  const repository = await repositoryWith({
    "platform-argocd-delivery": true,
    "platform-shared-gateway": true,
    "otlp-route": true,
  });
  const route = repository.catalog.components.find(
    (component) => component.name === "kore-otlp-route",
  );
  assert.ok(route, "kore-otlp-route is in the catalog");
  assert.equal(releaseOwner(repository.environment, route), "kore");
  assert.ok(
    helmInstalledComponents(repository, true).includes(route),
    "the route is still installed by Helm once Argo CD delivery is installed",
  );
});

test("with the OTLP route on, the Helm path gives it its name and the shared Gateway it attaches to", async () => {
  const repository = await repositoryWith({
    "platform-argocd-delivery": true,
    "platform-shared-gateway": true,
    "otlp-route": true,
  });
  assert.deepEqual(
    platformHelmArgs(repository.environment, "kore-otlp-route"),
    [
      "--set-string",
      "otlpRoute.hostname=otlp.platform.kore.internal",
      "--set-string",
      `otlpRoute.gateway.name=${internalGateway(repository.environment).name}`,
      "--set-string",
      `otlpRoute.gateway.namespace=${internalGateway(repository.environment).namespace}`,
    ],
  );
});
