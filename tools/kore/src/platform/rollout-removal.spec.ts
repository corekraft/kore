import assert from "node:assert/strict";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { retainedResources } from "../cluster/index.js";
import {
  componentGatedOff,
  featureEnabled,
  type Component,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { uninstallGatedRelease } from "./gated-uninstall.js";
import { assertNoOrphanedReleases } from "./gated-release.js";
import {
  checkOrphansOrRemove,
  selectRolloutRemovals,
  type RemovalComponent,
  type RetainedDataRead,
  type RolloutRemovalInput,
} from "./rollout-removal.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("../cluster/index.js");
vi.mock("../config/index.js");
vi.mock("./gated-release.js");
vi.mock("./gated-uninstall.js");
vi.mock("./probe.js", () => ({
  errorMessage: (error: unknown) => (error as Error).message,
}));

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

const removable = (name: string, namespace = "platform") =>
  fakeComponent({ name, namespace });

function repositoryWith(components: Component[]): Repository {
  const base = fakeRepository({ name: "vps", provider: "managed" });
  return { ...base, catalog: { components } } as unknown as Repository;
}

const rollout = (components: Component[], runner: Runner) =>
  checkOrphansOrRemove(repositoryWith(components), runner, true);

const helmListing =
  (names: string[]) => (_c: string, args: readonly string[]) =>
    args.includes("list")
      ? JSON.stringify(names.map((name) => ({ name })))
      : "";

let written: string[] = [];
const printed = () => written.join("");

beforeEach(() => {
  vi.mocked(componentGatedOff).mockReturnValue(true);
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(retainedResources).mockResolvedValue([]);
  written = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    written.push(String(chunk));
    return true;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("uninstalls an off release that the rollout timer added, without purging data, and prints that it was removed", async () => {
  const { runner } = fakeRunner(helmListing(["otlp-route"]));
  await rollout([removable("otlp-route")], runner);
  expect(uninstallGatedRelease).toHaveBeenCalledWith(
    expect.anything(),
    runner,
    "otlp-route",
    { yes: true, purgeData: false },
  );
  expect(printed()).toBe("removed otlp-route\n");
});

test("keeps an off release whose namespace holds retained data, prints why, and still removes the next release", async () => {
  vi.mocked(retainedResources).mockImplementation(
    async (_repo, _run, namespace) =>
      namespace === "data" ? ["pvc/backstage-database"] : [],
  );
  const { runner } = fakeRunner(helmListing(["backstage", "otlp-route"]));
  await rollout(
    [removable("backstage", "data"), removable("otlp-route")],
    runner,
  );
  expect(uninstallGatedRelease).toHaveBeenCalledOnce();
  expect(printed()).toContain(
    "kept backstage: namespace data holds retained data (pvc/backstage-database)\n",
  );
  expect(printed()).toContain("removed otlp-route\n");
});

test("stops the run at a failed uninstall, so the next release is not removed", async () => {
  vi.mocked(uninstallGatedRelease).mockRejectedValueOnce(
    new Error("helm uninstall alpha failed"),
  );
  const { runner } = fakeRunner(helmListing(["alpha", "beta"]));
  await expect(
    rollout([removable("alpha"), removable("beta")], runner),
  ).rejects.toThrow("helm uninstall alpha failed");
  expect(uninstallGatedRelease).toHaveBeenCalledOnce();
});

test.each([
  ["fails", "helm list timed out", true, /helm list timed out/],
  ["prints no JSON list", "Error: not a list", false, /not a JSON list/],
])(
  "stops the run when helm list %s, and removes nothing",
  async (_case, outcome, rejects, message) => {
    const { runner, run } = fakeRunner(() => outcome);
    if (rejects) {
      run.mockRejectedValueOnce(new Error(outcome));
    }
    await expect(rollout([removable("otlp-route")], runner)).rejects.toThrow(
      message,
    );
    expect(uninstallGatedRelease).not.toHaveBeenCalled();
  },
);

test("stops the run at a failed retained-data read and removes nothing", async () => {
  vi.mocked(retainedResources).mockRejectedValue(
    new Error("kubectl timed out"),
  );
  const { runner } = fakeRunner(helmListing(["otlp-route"]));
  await expect(rollout([removable("otlp-route")], runner)).rejects.toThrow(
    /could not read retained data of namespace platform: kubectl timed out/,
  );
  expect(uninstallGatedRelease).not.toHaveBeenCalled();
});

test("prints nothing for an off release that helm list does not show, so a rerun never reports a release that was never installed", async () => {
  const { runner } = fakeRunner(helmListing(["otlp-route"]));
  await rollout(
    [removable("otlp-route"), removable("never-installed")],
    runner,
  );
  expect(uninstallGatedRelease).toHaveBeenCalledOnce();
  expect(printed()).toBe("removed otlp-route\n");
});

test("a failed retained-data read of a namespace that holds no listed release does not stop the run", async () => {
  vi.mocked(retainedResources).mockImplementation(
    async (_repo, _run, namespace) => {
      if (namespace === "data") {
        throw new Error("kubectl timed out");
      }
      return [];
    },
  );
  const { runner } = fakeRunner(helmListing(["otlp-route"]));
  await rollout(
    [removable("otlp-route"), removable("unrelated", "data")],
    runner,
  );
  expect(printed()).toBe("removed otlp-route\n");
});

test.each([
  ["the rollout-removal flag is off", false, true],
  ["the run is not on host", true, false],
])(
  "when %s, refuses an off release as the orphan check does today",
  async (_reason, flagOn, onHost) => {
    vi.mocked(featureEnabled).mockReturnValue(flagOn);
    const { runner, run } = fakeRunner();
    await checkOrphansOrRemove(
      repositoryWith([removable("otlp-route")]),
      runner,
      onHost,
    );
    expect(assertNoOrphanedReleases).toHaveBeenCalledOnce();
    expect(run).not.toHaveBeenCalled();
  },
);
