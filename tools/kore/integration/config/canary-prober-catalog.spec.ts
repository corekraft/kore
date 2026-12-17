import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  enabledComponents,
  featureHelmArgs,
  findRoot,
  loadRepository,
  releaseOwner,
  type Repository,
  validateRepository,
} from "../../src/config/index.js";

const run = promisify(execFile);
const proberImage = `ghcr.io/corekraft/kore/canary-prober@sha256:${"0".repeat(64)}`;
const proberBaseURL = "http://service-page.kore.internal";
const proberFlag = "canary-prober";
const proberName = "kore-canary-prober";
const proberNamespace = "canary-prober";
const proberChart = "infra/charts/canary-prober";
const readinessTarget = "deployment/canary-log-reader";

async function withProber(on: boolean, overlay = "local"): Promise<Repository> {
  const base = await loadRepository(overlay);
  return {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, [proberFlag]: on },
    },
  };
}

function namesOf(repository: Repository): string[] {
  return enabledComponents(repository).map((component) => component.name);
}

function isReservedHostnames(value: unknown): value is { names: string[] } {
  return (
    typeof value === "object" &&
    value !== null &&
    "names" in value &&
    Array.isArray(value.names) &&
    value.names.every((name) => typeof name === "string")
  );
}

test("the prober is its own component, in its own namespace, gated on canary-prober and waiting on the log reader", async () => {
  const repository = await loadRepository("local");
  const component = repository.catalog.components.find(
    (c) => c.name === proberName,
  );
  assert.ok(component, "the prober is a component");
  assert.equal(component.chart, proberChart);
  assert.equal(component.featureFlag, proberFlag);
  assert.equal(component.namespace, proberNamespace);
  assert.deepEqual(component.readiness, [readinessTarget]);
});

test("the prober depends on kore-storage, the component that owns the kore-retained class", async () => {
  const repository = await loadRepository("local");
  const component = repository.catalog.components.find(
    (c) => c.name === proberName,
  );
  assert.ok(component?.dependencies?.includes("kore-storage"));
});

test("the prober component is enabled only while canary-prober is on", async () => {
  assert.equal(
    (await withProber(false)).environment.features?.[proberFlag],
    false,
  );
  assert.equal(namesOf(await withProber(false)).includes(proberName), false);
  assert.equal(namesOf(await withProber(true)).includes(proberName), true);
});

test("with canary-prober on the plan puts the prober after kore-storage", async () => {
  const names = namesOf(await withProber(true));
  const prober = names.indexOf(proberName);
  const storage = names.indexOf("kore-storage");
  assert.ok(storage >= 0, "kore-storage is in the plan");
  assert.ok(prober > storage, "the prober comes after kore-storage");
});

test("the reserved hostname names list the prober's namespace, so no hostname claim can take it", async () => {
  const root = await findRoot();
  const reserved: unknown = JSON.parse(
    await readFile(join(root, "infra/catalog/reserved-hostnames.json"), "utf8"),
  );
  assert.ok(
    isReservedHostnames(reserved),
    "reserved-hostnames.json lists names",
  );
  assert.ok(reserved.names.includes(proberNamespace));
});

test("the readiness manifest requires the prober at step 11 with the endpoint capability, as the push target does", async () => {
  const repository = await loadRepository("local");
  const requirement = repository.readiness.requirements.find((r) =>
    r.components?.includes(proberName),
  );
  assert.ok(requirement, "a requirement names the prober");
  assert.equal(requirement.name, proberFlag);
  assert.equal(requirement.step, 11);
  assert.equal(requirement.capability, "endpoint");
  assert.deepEqual(requirement.components, [proberName]);
});

test("the prober chart accepts a features map that is handed in, with image and baseURL, though kore passes it none", async () => {
  const repository = await withProber(true);
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    proberName,
    join(root, proberChart),
    "--set",
    `image=${proberImage}`,
    "--set",
    `baseURL=${proberBaseURL}`,
    ...featureHelmArgs(repository.environment),
  ]);
  assert.match(stdout, /^kind: CronJob$/m);
  assert.match(stdout, /^kind: Deployment$/m);
});

test("with canary-prober on, nonprod hands the prober to Argo CD, and managed-example with platform-argocd-delivery off still installs it through kore in the configuration phase", async () => {
  const nonprod = await withProber(true, "nonprod");
  const nonprodProber = nonprod.catalog.components.find(
    (c) => c.name === proberName,
  );
  assert.ok(nonprodProber, "the prober is a component of nonprod");
  assert.equal(releaseOwner(nonprod.environment, nonprodProber), "argocd");

  const managed = await withProber(true, "managed-example");
  assert.equal(
    managed.environment.features?.["platform-argocd-delivery"],
    false,
  );
  const managedProber = managed.catalog.components.find(
    (c) => c.name === proberName,
  );
  assert.ok(managedProber, "the prober is a component of managed-example");
  assert.equal(managedProber.phase, "configuration");
  assert.equal(releaseOwner(managed.environment, managedProber), "kore");
  assert.equal(namesOf(managed).includes(proberName), true);
});

test("the real catalog refuses canary-prober on where the environment leaves the platform DNS out, before any cluster work", async () => {
  const base = await loadRepository("local");
  const repository: Repository = {
    ...base,
    environment: {
      ...base.environment,
      name: "vps",
      componentsOff: ["kore-platform-dns"],
      features: { [proberFlag]: true },
    },
  };
  await assert.rejects(
    validateRepository(repository),
    /canary-prober is on, but the environment leaves out kore-platform-dns/,
  );
});
