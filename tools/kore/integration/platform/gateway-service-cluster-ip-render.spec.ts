import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

function internalGatewayService(output: string): string {
  const service = output
    .split(/^---$/m)
    .find((document) => /^ {2}name: kore-gateway-service$/m.test(document));
  assert.ok(service, "the render holds the kore-gateway-service Service");
  return service;
}

function renderPlatformConfig(repository: Repository): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  );
  assert.ok(component, "kore-platform-config is in the catalog");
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

test.each(["nonprod", "prod"])(
  "the %s internal Gateway gives its Service the ClusterIP type through its parameters, with no node port and no LoadBalancer on any Service, since the k3s host has no service load balancer to give one an address",
  async (name) => {
    const output = renderPlatformConfig(
      await loadRepository(name, undefined, {
        features: { "overlay-mirror-values": true },
      }),
    );
    assert.match(
      output,
      /^ {4}parametersRef: \{group: "", kind: ConfigMap, name: kore-gateway-service\}$/m,
    );
    assert.match(output, /^ {2}service: \|\n {4}spec:\n {6}type: ClusterIP$/m);
    assert.doesNotMatch(internalGatewayService(output), /nodePort/);
    assert.doesNotMatch(output, /LoadBalancer/);
  },
);
