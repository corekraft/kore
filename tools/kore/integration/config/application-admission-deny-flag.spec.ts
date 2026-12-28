import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  componentValues,
  flagEntry,
  loadRepository,
} from "../../src/config/index.js";
import { rejectionOf } from "./flag-manifest-support.js";

const flag = "application-admission-deny";
const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];
const denyValues =
  "infra/environments/common/values/gatekeeper-admission-deny.yaml";
const systemNamespaces = ["kube-node-lease", "kube-public", "kube-system"];

test("application-admission-deny is a feature flag that applies to every overlay", async () => {
  const { flags } = await loadRepository("nonprod");
  const entry = flagEntry(flags, flag);

  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, overlays);
});

test("every overlay sets application-admission-deny off, and each passes validation", async () => {
  for (const name of overlays) {
    const repository = await loadRepository(name);

    assert.equal(repository.environment.features?.[flag], false, name);
    assert.equal(await rejectionOf(repository), "", name);
  }
});

test("Gatekeeper reads the deny values only while application-admission-deny is on", async () => {
  const repository = await loadRepository("nonprod");
  const gatekeeper = repository.catalog.components.find(
    ({ name }) => name === "gatekeeper",
  );
  assert.ok(gatekeeper, "the catalog names a gatekeeper component");
  const on = {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, [flag]: true },
    },
  };

  assert.ok(!componentValues(repository, gatekeeper).includes(denyValues));
  assert.ok(componentValues(on, gatekeeper).includes(denyValues));
});

test("the deny values fail the webhook closed and exempt every platform namespace of the catalog and the system namespaces, while database-backups is off", async () => {
  const repository = await loadRepository("nonprod");
  assert.equal(repository.environment.features?.["database-backups"], false);
  const text = await readFile(join(repository.root, denyValues), "utf8");
  const values = JSON.parse(text) as {
    validatingWebhookFailurePolicy: string;
    validatingWebhookExemptNamespacesLabels: Record<string, string[]>;
  };
  const platform = [
    ...new Set([
      ...systemNamespaces,
      ...repository.catalog.components.map(({ namespace }) => namespace),
    ]),
  ].sort();

  assert.equal(values.validatingWebhookFailurePolicy, "Fail");
  assert.deepEqual(
    [
      ...new Set(
        values.validatingWebhookExemptNamespacesLabels[
          "kubernetes.io/metadata.name"
        ],
      ),
    ].sort(),
    platform,
  );
});
