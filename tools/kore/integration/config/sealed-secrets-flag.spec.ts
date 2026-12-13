import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  componentValues,
  enabledComponents,
  featureEnabled,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";

const flag = "sealed-secrets";
const overlays = ["nonprod", "prod"];
const chartDigest =
  "sha256:e63ec6ec2b12a471bf781081bd370a93ca7b7b3999e5b9243341379aeb801d0b";
const imageReference =
  "docker.io/bitnami/sealed-secrets-controller:0.41.2@sha256:e63ec6ec2b12a471bf781081bd370a93ca7b7b3999e5b9243341379aeb801d0b";

interface ApprovedImages {
  images: { image: string; name: string; component: string }[];
}

interface Versions {
  components: Record<string, string>;
}

interface ControllerValues {
  image: { registry: string; repository: string; tag: string };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isApprovedImages(value: unknown): value is ApprovedImages {
  return isObject(value) && Array.isArray(value.images);
}

function isVersions(value: unknown): value is Versions {
  return isObject(value) && isObject(value.components);
}

function isControllerValues(value: unknown): value is ControllerValues {
  return isObject(value) && isObject(value.image);
}

async function readJson(
  repository: Repository,
  path: string,
): Promise<unknown> {
  const value: unknown = JSON.parse(
    await readFile(join(repository.root, path), "utf8"),
  );
  return value;
}

const flagOnByOverlay: Record<string, boolean> = { nonprod: true, prod: false };

for (const name of overlays) {
  const on = flagOnByOverlay[name] === true;
  const state = on
    ? "on, so the controller is installed"
    : "off, so no controller is installed";
  test(`${name} declares sealed-secrets ${state}`, async () => {
    const repository = await loadRepository(name);
    assert.equal(repository.environment.features?.[flag], on);
    assert.equal(featureEnabled(repository.environment, flag), on);
    assert.equal(
      enabledComponents(repository).some((c) => c.name === "sealed-secrets"),
      on,
    );
  });
}

test("the sealed-secrets flag is applicable to nonprod and prod and to no other overlay", async () => {
  const repository = await loadRepository("nonprod");
  const entries = repository.flags.flags.filter((entry) => entry.name === flag);
  assert.equal(entries.length, 1);
  const [entry] = entries;
  assert.equal(entry?.kind, "feature");
  const applicable = (entry?.applies ?? []).filter(
    (overlay) => !(entry?.notApplicable ?? []).includes(overlay),
  );
  assert.deepEqual([...applicable].sort(), ["nonprod", "prod"]);
});

for (const name of ["local", "vps", "managed-example"]) {
  test(`${name} declares sealed-secrets off, the flag not applying there`, async () => {
    const repository = await loadRepository(name);
    assert.equal(repository.environment.features?.[flag], false);
  });
}

test("the sealed-secrets component is gated by its flag, in its own namespace, with no dependency", async () => {
  const repository = await loadRepository("nonprod");
  const component = repository.catalog.components.find(
    (c) => c.name === "sealed-secrets",
  );
  assert.ok(component, "sealed-secrets is a catalog component");
  assert.equal(component.featureFlag, flag);
  assert.equal(component.namespace, "sealed-secrets");
  assert.equal(component.kind, "helm");
  assert.equal(
    component.repository,
    "oci://registry-1.docker.io/bitnamicharts/sealed-secrets",
  );
  assert.equal(component.chart, "sealed-secrets");
  assert.deepEqual(component.dependencies, []);
  assert.deepEqual(component.ownsCRDs, []);
});

test("the sealed-secrets readiness is its controller deployment", async () => {
  const repository = await loadRepository("nonprod");
  const component = repository.catalog.components.find(
    (c) => c.name === "sealed-secrets",
  );
  assert.deepEqual(component?.readiness, ["deployment/sealed-secrets"]);
});

test("the sealed-secrets chart is pinned by exact version in the versions catalog", async () => {
  const repository = await loadRepository("nonprod");
  const versions = await readJson(repository, "infra/catalog/versions.yaml");
  assert.ok(isVersions(versions));
  assert.equal(versions.components["sealed-secrets"], "2.22.0");
});

test("the controller image is approved by its exact tag and digest, for the sealed-secrets component", async () => {
  const repository = await loadRepository("nonprod");
  const approved = await readJson(
    repository,
    "infra/catalog/approved-images.yaml",
  );
  assert.ok(isApprovedImages(approved));
  const entries = approved.images.filter(
    (entry) => entry.name === "sealed-secrets-controller",
  );
  assert.equal(entries.length, 1);
  const [entry] = entries;
  assert.equal(entry?.component, "sealed-secrets");
  assert.equal(entry?.image, imageReference);
});

test("the controller values in nonprod and prod pin the mirror of the approved image by registry, repository and digest", async () => {
  for (const overlay of overlays) {
    const repository = await loadRepository(overlay);
    const component = repository.catalog.components.find(
      (c) => c.name === "sealed-secrets",
    );
    assert.ok(component, "sealed-secrets is a catalog component");
    const paths = componentValues(repository, component);
    assert.deepEqual(paths, [
      "infra/environments/common/values/sealed-secrets.yaml",
      `infra/environments/${overlay}/values/mirror/sealed-secrets.yaml`,
    ]);
    const values = await readJson(repository, paths[1] ?? "");
    assert.ok(isControllerValues(values));
    assert.equal(values.image.registry, "ghcr.io");
    assert.equal(
      values.image.repository,
      "corekraft/kore/mirror/sealed-secrets-controller",
    );
    assert.equal(values.image.tag, `0.41.2@${chartDigest}`);
  }
});
