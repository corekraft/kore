import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  approvedImageList,
  findRoot,
  loadRepository,
  readinessGatedOff,
  type Repository,
} from "../../src/config/index.js";
import {
  chartDir,
  render,
  renderWithFlags,
} from "./platform-alert-rules-support.js";

const run = promisify(execFile);

const eventPushFlag = "event-push-target";
const pushTargetName = "kore-event-push-target";
const pushTemplate = "templates/event-push-target.yaml";
const mirrorOverlay =
  "infra/environments/managed-example/values/mirror/observability-config.yaml";

function documents(rendered: string): string[] {
  return rendered.split(/^---$/m);
}

function documentOf(rendered: string, kind: string): string | undefined {
  return documents(rendered).find(
    (doc) =>
      new RegExp(`^kind: ${kind}$`, "m").test(doc) &&
      new RegExp(`^  name: ${pushTargetName}$`, "m").test(doc),
  );
}

function addedDocuments(on: string, off: string): string[] {
  const before = new Set(documents(off));
  return documents(on).filter((doc) => !before.has(doc));
}

function imageOf(deployment: string): string {
  const match = /^ {10}image: "([^"]+)"$/m.exec(deployment);
  assert.ok(match?.[1], "the push target container names an image");
  return match[1];
}

async function renderWithMirror(
  features: Record<string, boolean>,
): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "kore-observability-config",
    join(root, "infra/observability/config"),
    "--namespace",
    "observability",
    "--values",
    join(root, mirrorOverlay),
    "--set-json",
    JSON.stringify({ features }),
  ]);
  return stdout;
}

async function chartWithoutPushTarget(chart: string): Promise<string> {
  const copy = await mkdtemp(join(tmpdir(), "kore-event-push-target-"));
  await cp(chart, copy, { recursive: true });
  await rm(join(copy, pushTemplate));
  return copy;
}

test("with event-push-target off no push target renders", async () => {
  const rendered = await renderWithFlags({ [eventPushFlag]: false });
  assert.equal(documentOf(rendered, "Deployment"), undefined);
  assert.equal(documentOf(rendered, "Service"), undefined);
  assert.doesNotMatch(rendered, new RegExp(pushTargetName));
});

test("with event-push-target off the chart renders byte-identical to the chart without the push target template", async () => {
  const chart = await chartDir();
  const without = await chartWithoutPushTarget(chart);
  try {
    const off = JSON.stringify({ features: { [eventPushFlag]: false } });
    assert.equal(await render(chart, off), await render(without, off));
  } finally {
    await rm(without, { recursive: true, force: true });
  }
});

test("with event-push-target on one Deployment and one Service named for the push target render in observability", async () => {
  const rendered = await renderWithFlags({ [eventPushFlag]: true });
  const deployment = documentOf(rendered, "Deployment");
  const service = documentOf(rendered, "Service");
  assert.ok(deployment, "the push target Deployment renders");
  assert.ok(service, "the push target Service renders");
  assert.match(deployment, /^  namespace: observability$/m);
  assert.match(service, /^  namespace: observability$/m);
});

test("the push target runs the approved Pushgateway image, pinned by its digest", async () => {
  const repository = await loadRepository("local");
  const approved = approvedImageList(repository).find(
    (entry) => entry.name === "pushgateway",
  );
  assert.ok(approved, "pushgateway is an approved image");
  assert.match(approved.image, /@sha256:[0-9a-f]{64}$/);
  assert.equal(approved.evidence.method, "registry-digest");
  assert.equal(approved.evidence.provenance.signed, false);
  const rendered = await renderWithFlags({ [eventPushFlag]: true });
  assert.equal(
    imageOf(documentOf(rendered, "Deployment") ?? ""),
    approved.image,
  );
});

test("managed-example renders the push target from the platform mirror by the approved digest", async () => {
  const repository = await loadRepository("local");
  const approved = approvedImageList(repository).find(
    (entry) => entry.name === "pushgateway",
  );
  assert.ok(approved);
  const digest = approved.image.split("@")[1];
  const rendered = await renderWithMirror({ [eventPushFlag]: true });
  assert.equal(
    imageOf(documentOf(rendered, "Deployment") ?? ""),
    `ghcr.io/corekraft/kore/mirror/pushgateway:v1.9.0@${digest}`,
  );
});

test("the push target is a ClusterIP Service on the cluster network, with no route, gateway or load balancer", async () => {
  const rendered = await renderWithFlags({ [eventPushFlag]: true });
  const service = documentOf(rendered, "Service") ?? "";
  assert.match(service, /^  type: ClusterIP$/m);
  assert.doesNotMatch(
    rendered,
    /^kind: (Ingress|HTTPRoute|Gateway|VirtualService|ServiceEntry|AlertmanagerConfig)$/m,
  );
  assert.doesNotMatch(rendered, /type: (LoadBalancer|NodePort)/);
});

test("the push target runs non-root with a read-only root and no privilege escalation", async () => {
  const rendered = await renderWithFlags({ [eventPushFlag]: true });
  const deployment = documentOf(rendered, "Deployment") ?? "";
  assert.match(deployment, /runAsNonRoot: true/);
  assert.match(deployment, /readOnlyRootFilesystem: true/);
  assert.match(deployment, /allowPrivilegeEscalation: false/);
  assert.match(deployment, /drop: \[ALL\]/);
  assert.match(deployment, /automountServiceAccountToken: false/);
});

function identityOf(doc: string): string {
  const kind = /^kind: (\S+)$/m.exec(doc)?.[1];
  const name = /^  name: (\S+)$/m.exec(doc)?.[1];
  return kind && name ? `${kind}/${name}` : "unnamed";
}

test("with event-push-target on the flag adds exactly the push target's objects and the event rule's ConfigMap, with no alert manager, contact point or route", async () => {
  const on = await renderWithFlags({ [eventPushFlag]: true });
  const off = await renderWithFlags({ [eventPushFlag]: false });
  const added = addedDocuments(on, off).filter((doc) => /^kind: /m.test(doc));
  assert.deepEqual(
    added.map(identityOf).sort((a, b) => a.localeCompare(b)),
    [
      "ConfigMap/kore-platform-alert-rules",
      "Deployment/kore-event-push-target",
      "Service/kore-event-push-target",
      "ServiceAccount/kore-event-push-target",
    ],
  );
  for (const doc of added) {
    assert.doesNotMatch(
      doc,
      /Alertmanager|contact_?point|contactPoint|receiver|route/i,
    );
  }
});

async function withEventPush(on: boolean): Promise<Repository> {
  const base = await loadRepository("local");
  return {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, [eventPushFlag]: on },
    },
  };
}

test("the push target's Deployment is in the observability readiness list, waited on only while event-push-target is on", async () => {
  const resource = `deployment/${pushTargetName}`;
  const off = await withEventPush(false);
  const on = await withEventPush(true);
  const component = off.catalog.components.find(
    (c) => c.name === "kore-observability-config",
  );
  assert.ok(component, "kore-observability-config is a component");
  assert.ok(component.readiness?.includes(resource), resource);
  assert.equal(readinessGatedOff(off.environment, component, resource), true);
  assert.equal(readinessGatedOff(on.environment, component, resource), false);
});
