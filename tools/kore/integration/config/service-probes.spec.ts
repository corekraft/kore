import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  approvedImageList,
  enabledComponents,
  findRoot,
  loadRepository,
} from "../../src/config/index.js";
import { localPlatform } from "../local-platform-support.js";

const run = promisify(execFile);

const probesFlag = "service-probes";
const probesComponent = "kore-service-probes";
const exporterName = "kore-blackbox-exporter";
const probesChart = "infra/charts/service-probes";
const probesEnvironments = ["local", "vps", "managed-example"];
const exporterObjects = [
  `Deployment/${exporterName}`,
  `Service/${exporterName}`,
  "ConfigMap/kore-service-probes-scrape",
];
const scrapeTarget = (host: string, service: string) =>
  `targets=${JSON.stringify([{ service, host }])}`;

function documents(rendered: string): string[] {
  return rendered.split(/^---$/m).filter((doc) => /^kind: /m.test(doc));
}

function identityOf(doc: string): string {
  const kind = /^kind: (\S+)$/m.exec(doc)?.[1];
  const name = /^  name: (\S+)$/m.exec(doc)?.[1];
  return kind && name ? `${kind}/${name}` : "unnamed";
}

function documentOf(rendered: string, kind: string): string {
  const doc = documents(rendered).find(
    (d) =>
      new RegExp(`^kind: ${kind}$`, "m").test(d) &&
      new RegExp(`^  name: ${exporterName}$`, "m").test(d),
  );
  assert.ok(doc, `the ${kind} ${exporterName} is rendered`);
  return doc;
}

async function renderProbes(...args: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    exporterName,
    join(root, probesChart),
    ...args,
  ]);
  return stdout;
}

const flagOn = ["--set", `features.${probesFlag}=true`];

test("the probes are their own component, gated on service-probes and waiting on the exporter Deployment", async () => {
  const repository = await loadRepository("local");
  const component = repository.catalog.components.find(
    (c) => c.name === probesComponent,
  );
  assert.ok(component, "the probes component is in the catalog");
  assert.equal(component.chart, probesChart);
  assert.equal(component.featureFlag, probesFlag);
  assert.deepEqual(component.readiness, [`deployment/${exporterName}`]);
});

for (const environment of probesEnvironments) {
  test(`${environment} declares service-probes off, so the probes component is never installed`, async () => {
    const repository = await loadRepository(environment);
    assert.equal(repository.environment.features?.[probesFlag], false);
    const installed = enabledComponents(repository).map((c) => c.name);
    assert.equal(installed.includes(probesComponent), false);
  });
}

test("the chart renders no object while service-probes is off", async () => {
  assert.deepEqual(documents(await renderProbes()), []);
});

test("the chart renders exactly one exporter Deployment, one Service and one scrape ConfigMap while service-probes is on", async () => {
  const rendered = await renderProbes(...flagOn);
  assert.deepEqual(
    documents(rendered).map(identityOf).sort(),
    [...exporterObjects].sort(),
  );
});

test("the exporter runs the approved Blackbox Exporter image, pinned by its digest", async () => {
  const repository = await loadRepository("local");
  const approved = approvedImageList(repository).find(
    (entry) => entry.name === "blackbox-exporter",
  );
  assert.ok(approved, "blackbox-exporter is an approved image");
  assert.match(approved.image, /@sha256:[0-9a-f]{64}$/);
  assert.equal(
    repository.approved.images.find(
      (image) => image.name === "blackbox-exporter",
    )?.component,
    probesComponent,
  );
  assert.equal(approved.evidence.provenance.signed, false);
  const deployment = documentOf(await renderProbes(...flagOn), "Deployment");
  assert.match(deployment, new RegExp(`image: "${approved.image}"`));
});

test("the exporter container runs non-root with a read-only root and no privilege escalation", async () => {
  const deployment = documentOf(await renderProbes(...flagOn), "Deployment");
  assert.match(deployment, /runAsNonRoot: true/);
  assert.match(deployment, /runAsUser: 65534/);
  assert.match(deployment, /readOnlyRootFilesystem: true/);
  assert.match(deployment, /allowPrivilegeEscalation: false/);
  assert.match(deployment, /drop: \[ALL\]/);
});

test("the exporter binds no host port and has a readiness probe but no liveness probe", async () => {
  const deployment = documentOf(await renderProbes(...flagOn), "Deployment");
  assert.doesNotMatch(deployment, /hostPort/);
  assert.match(deployment, /readinessProbe:/);
  assert.doesNotMatch(deployment, /livenessProbe:/);
});

test("the exporter's memory request equals its limit, so an overrun is an OOMKill the footprint verdict counts", async () => {
  const deployment = documentOf(await renderProbes(...flagOn), "Deployment");
  const memory = [...deployment.matchAll(/memory: "?([0-9A-Za-z]+)"?/g)].map(
    (match) => match[1],
  );
  assert.equal(memory.length, 2);
  assert.equal(memory[0], memory[1]);
  assert.match(deployment, /cpu: "?\d+m"?/);
});

test("the Service is a ClusterIP with no load balancer, node port or route", async () => {
  const service = documentOf(await renderProbes(...flagOn), "Service");
  assert.match(service, /^  type: ClusterIP$/m);
  assert.doesNotMatch(service, /LoadBalancer|NodePort/);
});

test("the scrape job probes each target's HTTPS host through the exporter, labelled with its Service", async () => {
  const { domain } = await localPlatform();
  const rendered = await renderProbes(
    ...flagOn,
    "--set-json",
    scrapeTarget(`shop.platform.${domain}`, "shop"),
  );
  const scrape = documents(rendered).find((doc) =>
    doc.includes("  name: kore-service-probes-scrape\n"),
  );
  assert.ok(scrape, "the scrape ConfigMap is rendered");
  assert.ok(scrape.includes(`"targets":["https://shop.platform.${domain}/"]`));
  assert.ok(scrape.includes('"labels":{"service":"shop"}'));
  assert.ok(
    scrape.includes('"replacement":"kore-blackbox-exporter.default.svc:9115"'),
  );
});

test("a Service that is no longer a target has no scrape target, and the chart declares no probe CRD", async () => {
  const rendered = await renderProbes(...flagOn, "--set-json", "targets=[]");
  assert.doesNotMatch(rendered, /shop\.platform/);
  assert.doesNotMatch(rendered, /^kind: (Probe|ServiceMonitor|PodMonitor)$/m);
  assert.doesNotMatch(rendered, /^kind: CustomResourceDefinition$/m);
});
