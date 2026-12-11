import assert from "node:assert/strict";
import { test } from "vitest";
import {
  selectRolloutRemovals,
  type RemovalComponent,
  type RetainedDataRead,
  type RolloutRemovalInput,
} from "./rollout-removal.js";

const ok = (resources: string[] = []): RetainedDataRead => ({
  ok: true,
  resources,
});

const rel = (
  name: string,
  extra: Partial<RemovalComponent> = {},
): RemovalComponent => ({
  name,
  namespace: "platform",
  ownsCRDs: [],
  dependencies: [],
  ...extra,
});

const plan = (
  overrides: Partial<RolloutRemovalInput>,
): RolloutRemovalInput => ({
  components: [],
  offReleases: [],
  labelledReleases: [],
  retainedByNamespace: { platform: ok() },
  ...overrides,
});

test("removes an off release that the rollout timer added when it has no data, CRD or dependent", () => {
  const result = selectRolloutRemovals(
    plan({
      components: [rel("otlp-route")],
      offReleases: ["otlp-route"],
      labelledReleases: ["otlp-route"],
    }),
  );
  assert.deepEqual(result, { remove: ["otlp-route"], keep: [] });
});

test("keeps an off release that the rollout timer did not add", () => {
  const result = selectRolloutRemovals(
    plan({ components: [rel("otlp-route")], offReleases: ["otlp-route"] }),
  );
  assert.deepEqual(result.remove, []);
  assert.match(result.keep[0]!.reason, /not added by the rollout timer/);
});

test("keeps an off release whose namespace holds retained data", () => {
  const result = selectRolloutRemovals(
    plan({
      components: [rel("kore-platform-backstage")],
      offReleases: ["kore-platform-backstage"],
      labelledReleases: ["kore-platform-backstage"],
      retainedByNamespace: {
        platform: { ok: true, resources: ["backstage-database"] },
      },
    }),
  );
  assert.deepEqual(result.remove, []);
  assert.match(result.keep[0]!.reason, /holds retained data \(backstage/);
});

test("keeps an off release that owns a CRD, and one that owns a CRD group", () => {
  const result = selectRolloutRemovals(
    plan({
      components: [
        rel("keycloak-operator", { ownsCRDs: ["keycloaks.k8s.example.com"] }),
        rel("keycloak-provider", { ownsCRDGroups: ["keycloak.example.com"] }),
      ],
      offReleases: ["keycloak-operator", "keycloak-provider"],
      labelledReleases: ["keycloak-operator", "keycloak-provider"],
    }),
  );
  assert.deepEqual(result.remove, []);
  assert.match(result.keep[0]!.reason, /owns CRD keycloaks/);
  assert.match(result.keep[1]!.reason, /owns CRD group keycloak/);
});

test("keeps an off release that a release that stays depends on, also through two levels", () => {
  const result = selectRolloutRemovals(
    plan({
      components: [
        rel("grafana", { dependencies: ["platform-portal"] }),
        rel("platform-portal", { dependencies: ["keycloak"] }),
        rel("keycloak"),
      ],
      offReleases: ["platform-portal", "keycloak"],
      labelledReleases: ["platform-portal", "keycloak"],
    }),
  );
  assert.deepEqual(result.remove, []);
  assert.deepEqual(result.keep.map((entry) => entry.name).sort(), [
    "keycloak",
    "platform-portal",
  ]);
});

test("removes a dependent before the release it depends on", () => {
  const result = selectRolloutRemovals(
    plan({
      components: [
        rel("platform-portal", { dependencies: ["keycloak"] }),
        rel("keycloak"),
      ],
      offReleases: ["keycloak", "platform-portal"],
      labelledReleases: ["keycloak", "platform-portal"],
    }),
  );
  assert.deepEqual(result, {
    remove: ["platform-portal", "keycloak"],
    keep: [],
  });
});

test("gives an error and no remove list when a retained data read fails", () => {
  assert.throws(
    () =>
      selectRolloutRemovals(
        plan({
          components: [rel("otlp-route")],
          offReleases: ["otlp-route"],
          labelledReleases: ["otlp-route"],
          retainedByNamespace: {
            platform: { ok: false, error: "kubectl timed out" },
          },
        }),
      ),
    /could not read retained data of namespace platform: kubectl timed out/,
  );
});

test("refuses two removable releases that depend on each other, and removes nothing", () => {
  assert.throws(
    () =>
      selectRolloutRemovals(
        plan({
          components: [
            rel("alpha", { dependencies: ["beta"] }),
            rel("beta", { dependencies: ["alpha"] }),
          ],
          offReleases: ["alpha", "beta"],
          labelledReleases: ["alpha", "beta"],
        }),
      ),
    /alpha, beta depend on each other/,
  );
});
