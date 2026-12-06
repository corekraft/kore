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
  type Repository,
} from "../../src/config/index.js";
import { renderWithFlags } from "./platform-alert-rules-support.js";

const run = promisify(execFile);

const eventPushFlag = "event-push-target";
const scrapeRulesIdentity = "ConfigMap/kore-prometheus-rules";
const pushTargetName = "kore-event-push-target";
const pushChart = "infra/charts/event-push-target";
const mirrorOverlay =
  "infra/environments/managed-example/values/mirror/event-push-target.yaml";
const pushTargetObjects = [
  "Deployment/kore-event-push-target",
  "Service/kore-event-push-target",
  "ServiceAccount/kore-event-push-target",
];

function documents(rendered: string): string[] {
  return rendered.split(/^---$/m);
}

function identityOf(doc: string): string {
  const kind = /^kind: (\S+)$/m.exec(doc)?.[1];
  const name = /^  name: (\S+)$/m.exec(doc)?.[1];
  return kind && name ? `${kind}/${name}` : "unnamed";
}

function identitiesOf(rendered: string): string[] {
  return documents(rendered)
    .filter((doc) => /^kind: /m.test(doc))
    .map(identityOf)
    .sort((a, b) => a.localeCompare(b));
}

function addedDocuments(on: string, off: string): string[] {
  const before = new Set(documents(off));
  return documents(on).filter((doc) => !before.has(doc));
}

function documentOf(rendered: string, kind: string): string {
  const doc = documents(rendered).find(
    (d) =>
      new RegExp(`^kind: ${kind}$`, "m").test(d) &&
      new RegExp(`^  name: ${pushTargetName}$`, "m").test(d),
  );
  assert.ok(doc, `the ${kind} ${pushTargetName} is rendered`);
  return doc;
}

function imageOf(deployment: string): string {
  const match = /^ {10}image: "([^"]+)"$/m.exec(deployment);
  assert.ok(match?.[1], "the push target container names an image");
  return match[1];
}

async function renderPushTarget(overlay?: string): Promise<string> {
  const root = await findRoot();
  const args = [
    "template",
    pushTargetName,
    join(root, pushChart),
    "--namespace",
    "observability",
  ];
  if (overlay !== undefined) {
    args.push("--values", join(root, overlay));
  }
  const { stdout } = await run("helm", args);
  return stdout;
}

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

test("the push target is its own component, gated on event-push-target and waiting on its Deployment", async () => {
  const repository = await loadRepository("local");
  const component = repository.catalog.components.find(
    (c) => c.name === pushTargetName,
  );
  assert.ok(component, "the push target is a component");
  assert.equal(component.chart, pushChart);
  assert.equal(component.featureFlag, eventPushFlag);
  assert.deepEqual(component.readiness, ["deployment/kore-event-push-target"]);
});

test("the push target component is enabled only while event-push-target is on", async () => {
  const names = (repository: Repository) =>
    enabledComponents(repository).map((c) => c.name);
  assert.equal(
    names(await withEventPush(false)).includes(pushTargetName),
    false,
  );
  assert.equal(names(await withEventPush(true)).includes(pushTargetName), true);
});

test("the push target chart renders exactly a ServiceAccount, a Deployment and a Service named for it", async () => {
  assert.deepEqual(identitiesOf(await renderPushTarget()), pushTargetObjects);
});

test("with event-push-target off the observability chart renders no push target object", async () => {
  const rendered = await renderWithFlags({ [eventPushFlag]: false });
  assert.doesNotMatch(rendered, new RegExp(pushTargetName));
});

test("with event-push-target on the observability chart adds only the event rule's ConfigMap, with no alert manager, contact point or route", async () => {
  const on = await renderWithFlags({ [eventPushFlag]: true });
  const off = await renderWithFlags({ [eventPushFlag]: false });
  const added = addedDocuments(on, off).filter((doc) => /^kind: /m.test(doc));
  assert.deepEqual(
    added
      .map(identityOf)
      .filter((identity) => identity !== scrapeRulesIdentity),
    ["ConfigMap/kore-platform-alert-rules"],
  );
  for (const doc of added) {
    assert.doesNotMatch(
      doc,
      /Alertmanager|contact_?point|contactPoint|receiver|route/i,
    );
  }
});

test("the push target runs the approved Pushgateway image, pinned by its digest", async () => {
  const repository = await loadRepository("local");
  const approved = approvedImageList(repository).find(
    (entry) => entry.name === "pushgateway",
  );
  assert.ok(approved, "pushgateway is an approved image");
  assert.equal(
    repository.approved.images.find((image) => image.name === "pushgateway")
      ?.component,
    pushTargetName,
  );
  assert.match(approved.image, /@sha256:[0-9a-f]{64}$/);
  assert.equal(approved.evidence.method, "registry-digest");
  assert.equal(approved.evidence.provenance.signed, false);
  assert.equal(
    imageOf(documentOf(await renderPushTarget(), "Deployment")),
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
  assert.equal(
    imageOf(documentOf(await renderPushTarget(mirrorOverlay), "Deployment")),
    `ghcr.io/corekraft/kore/mirror/pushgateway:v1.9.0@${digest}`,
  );
});

test("the push target is a ClusterIP Service, with no route, gateway or load balancer", async () => {
  const rendered = await renderPushTarget();
  assert.match(documentOf(rendered, "Service"), /^  type: ClusterIP$/m);
  assert.doesNotMatch(
    rendered,
    /^kind: (Ingress|HTTPRoute|Gateway|VirtualService|ServiceEntry|AlertmanagerConfig)$/m,
  );
  assert.doesNotMatch(rendered, /type: (LoadBalancer|NodePort)/);
});

test("the push target runs non-root with a read-only root and no privilege escalation", async () => {
  const deployment = documentOf(await renderPushTarget(), "Deployment");
  assert.match(deployment, /runAsNonRoot: true/);
  assert.match(deployment, /readOnlyRootFilesystem: true/);
  assert.match(deployment, /allowPrivilegeEscalation: false/);
  assert.match(deployment, /drop: \[ALL\]/);
  assert.match(deployment, /automountServiceAccountToken: false/);
});

test("the push target keeps its timestamps in memory, with no volume or persistence file", async () => {
  const deployment = documentOf(await renderPushTarget(), "Deployment");
  assert.doesNotMatch(deployment, /volumeMounts|volumes:|persistence/);
});

test("the push target adds no alert manager, contact point or route", async () => {
  assert.doesNotMatch(
    await renderPushTarget(),
    /Alertmanager|contact_?point|contactPoint|receiver|route/i,
  );
});
