import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { render } from "../platform/gateway-service-support.js";
import {
  renderDelivery,
  withFlags,
} from "../platform-config-delivery-project-support.js";

const syncWave = /argocd\.argoproj\.io\/sync-wave: "1"/;

const platformWildcardCertificate = (output: string): string => {
  const found = output
    .split("\n---\n")
    .find(
      (doc) =>
        /^kind: Certificate$/m.test(doc) &&
        /^  name: kore-platform-wildcard$/m.test(doc),
    );
  assert.ok(found, "the platform wildcard Certificate is rendered");
  return found;
};

const withSyncWaves = (
  repository: Repository,
  on: boolean,
): Repository => ({
  ...repository,
  environment: {
    ...repository.environment,
    features: {
      ...repository.environment.features,
      "argocd-core-sync-waves": on,
    },
  },
});

const platformConfigApplication = (docs: string[]): string => {
  const found = docs.find((doc) =>
    /^kind: Application\n {0}metadata:\n {2}name: kore-platform-config$/m.test(
      doc,
    ),
  );
  assert.ok(found, "the platform configuration Application is rendered");
  return found;
};

test("with argocd-core-sync-waves on in the environment, the platform wildcard Certificate carries the sync wave that orders it after the restored Secret", async () => {
  const repository = withSyncWaves(await loadRepository("nonprod"), true);
  assert.match(platformWildcardCertificate(render(repository)), syncWave);
});

test("with the argocdCoreSyncWaves parameter on, the platform wildcard Certificate carries the sync wave, as Argo CD renders it", async () => {
  const repository = await loadRepository("nonprod");
  assert.match(
    platformWildcardCertificate(
      render(repository, ["--set", "argocdCoreSyncWaves=true"]),
    ),
    syncWave,
  );
});

test("with argocd-core-sync-waves off, the platform wildcard Certificate carries no sync wave", async () => {
  const repository = await loadRepository("nonprod");
  assert.doesNotMatch(
    platformWildcardCertificate(render(repository)),
    /sync-wave/,
  );
});

test("with argocd-core-sync-waves on, the kore-platform-config Application takes the argocdCoreSyncWaves parameter, so Argo CD renders the wave", async () => {
  const { docs } = await renderDelivery(
    withSyncWaves(await withFlags(true), true),
  );
  assert.match(
    platformConfigApplication(docs),
    /name: "argocdCoreSyncWaves"\n\s+value: "true"/,
  );
});

test("with argocd-core-sync-waves off, the kore-platform-config Application carries no argocdCoreSyncWaves parameter", async () => {
  const { docs } = await renderDelivery(
    withSyncWaves(await withFlags(false), false),
  );
  assert.doesNotMatch(
    platformConfigApplication(docs),
    /argocdCoreSyncWaves/,
  );
});
