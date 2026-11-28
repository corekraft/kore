// Docs: docs/operations/agentgateway-data-plane-series.md (issue #1514, #2118, ADR 0174)
import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { renderChart } from "../../src/testing/index.js";

// Renders the Gateway that platform-config owns, with the data-plane metrics
// flag, the scrape-bypass flag and the ingress flag stated on and off, and reads
// its infrastructure block. The metrics flag marks the data-plane pods for the
// chart's pod scrape, only with agentgateway as the GatewayClass. The scrape-bypass
// flag adds the ambient inbound-capture bypass, and renders only with the metrics
// flag on too, so the security trade-off turns on separately (issues 1514, 2118).

const flag = "agentgateway-data-plane-metrics";
const bypassFlag = "agentgateway-data-plane-scrape-bypass";
const ingressFlag = "ingress-agentgateway";
// The annotations sit under the Gateway's infrastructure block, after its labels
// and their comment lines. The scrape annotations end the block when the bypass
// is off, and the bypass line follows them when it is on.
const scrapeAnnotations =
  /^ {2}infrastructure:\n[\s\S]*?^ {4}annotations:\n {6}prometheus\.io\/scrape: "true"\n {6}prometheus\.io\/port: "15020"$/m;
const bypassAnnotation =
  /^ {6}ambient\.istio\.io\/bypass-inbound-capture: "true"$/m;

async function renderGateway(
  features: Record<string, boolean>,
): Promise<string> {
  const base = await loadRepository("local");
  const repository: Repository = {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, ...features },
    },
  };
  const component = repository.catalog.components.find(
    ({ name }) => name === "kore-platform-config",
  );
  assert.ok(component, "kore-platform-config is in the catalog");
  const rendered = await renderChart(repository, component);
  const gateway = rendered
    .split(/^---$/m)
    .find(
      (document) =>
        /^kind: Gateway$/m.test(document) &&
        /^  name: kore-gateway$/m.test(document),
    );
  assert.ok(gateway, "the platform Gateway is rendered");
  return gateway;
}

test("with the metrics flag on and agentgateway as the class, the data-plane pods are annotated for the Prometheus pod scrape", async () => {
  const gateway = await renderGateway({
    [flag]: true,
    [bypassFlag]: false,
    [ingressFlag]: true,
  });
  assert.match(gateway, /gatewayClassName: agentgateway/);
  assert.match(gateway, scrapeAnnotations);
});

test("with the metrics flag on and the scrape-bypass flag off, the scrape annotations render and the capture bypass does not", async () => {
  const gateway = await renderGateway({
    [flag]: true,
    [bypassFlag]: false,
    [ingressFlag]: true,
  });
  assert.match(gateway, scrapeAnnotations);
  assert.doesNotMatch(gateway, bypassAnnotation);
});

test("with the metrics flag and the scrape-bypass flag both on, the data-plane pods bypass ambient inbound capture, so only outbound traffic is captured", async () => {
  const gateway = await renderGateway({
    [flag]: true,
    [bypassFlag]: true,
    [ingressFlag]: true,
  });
  assert.match(gateway, scrapeAnnotations);
  assert.match(gateway, bypassAnnotation);
});

test("with the scrape-bypass flag on and the metrics flag off, the Gateway carries no scrape annotation and no capture bypass", async () => {
  const gateway = await renderGateway({
    [flag]: false,
    [bypassFlag]: true,
    [ingressFlag]: true,
  });
  assert.match(gateway, /gatewayClassName: agentgateway/);
  assert.doesNotMatch(gateway, /prometheus\.io\//);
  assert.doesNotMatch(gateway, /bypass-inbound-capture/);
});

test("with both flags off the Gateway carries no scrape annotation and no capture bypass, so its rendered output is as before", async () => {
  const gateway = await renderGateway({
    [flag]: false,
    [bypassFlag]: false,
    [ingressFlag]: true,
  });
  assert.match(gateway, /gatewayClassName: agentgateway/);
  assert.doesNotMatch(gateway, /prometheus\.io\//);
  assert.doesNotMatch(gateway, /bypass-inbound-capture/);
});

test("with both flags on but the Istio class, the Gateway gets no scrape annotation and no capture bypass", async () => {
  const gateway = await renderGateway({
    [flag]: true,
    [bypassFlag]: true,
    [ingressFlag]: false,
  });
  assert.match(gateway, /gatewayClassName: istio/);
  assert.doesNotMatch(gateway, /prometheus\.io\//);
  assert.doesNotMatch(gateway, /bypass-inbound-capture/);
});
