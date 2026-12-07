import { expect, test, vi } from "vitest";
import {
  backedUpDatabases,
  clusterAbsent,
  clusterDestroy,
  clusterStop,
  guardDestroy,
} from "../cluster/index.js";
import { featureEnabled } from "../config/index.js";
import { stopRegistryForward } from "../images/index.js";
import type { ProcessControl } from "../runtime/index.js";
import { platformDestroy, platformStop } from "./lifecycle.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../cluster/index.js");
vi.mock("../config/index.js");
vi.mock("../images/index.js");

const processes: ProcessControl = {};
const local = fakeRepository();
const managed = fakeRepository({ provider: "managed" });
const withBackups = fakeRepository({
  features: { "database-backups": true },
});

test("platform stop ends the registry forward before stopping the cluster", async () => {
  const { runner } = fakeRunner();
  await platformStop(local, runner, processes, { force: true });
  expect(stopRegistryForward).toHaveBeenCalledWith(local, processes, {
    force: true,
  });
  expect(clusterStop).toHaveBeenCalledWith(local, runner);
  expect(
    vi.mocked(stopRegistryForward).mock.invocationCallOrder[0],
  ).toBeLessThan(vi.mocked(clusterStop).mock.invocationCallOrder[0]!);
});

test("platform stop never ends a registry forward on a managed environment", async () => {
  const { runner } = fakeRunner();
  await platformStop(managed, runner);
  expect(stopRegistryForward).not.toHaveBeenCalled();
  expect(clusterStop).toHaveBeenCalledWith(managed, runner);
});

test("platform stop leaves the cluster running when the registry forward cannot be ended", async () => {
  vi.mocked(stopRegistryForward).mockRejectedValueOnce(
    new Error("forward busy"),
  );
  const { runner } = fakeRunner();
  await expect(platformStop(local, runner)).rejects.toThrow("forward busy");
  expect(clusterStop).not.toHaveBeenCalled();
});

test("platform destroy ends the registry forward before destroying the cluster", async () => {
  const { runner } = fakeRunner();
  const options = { yes: true, purgeData: false, force: true };
  await platformDestroy(local, runner, options, processes);
  expect(stopRegistryForward).toHaveBeenCalledWith(local, processes, options);
  expect(clusterDestroy).toHaveBeenCalledWith(local, runner, options);
  expect(
    vi.mocked(stopRegistryForward).mock.invocationCallOrder[0],
  ).toBeLessThan(vi.mocked(clusterDestroy).mock.invocationCallOrder[0]!);
});

test("platform destroy runs its removal hook before the registry forward ends and the cluster is destroyed, when the database-backups gate is off", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const beforeRemoval = vi.fn(async () => {});
  const { runner } = fakeRunner();
  const options = { yes: true, purgeData: false, force: true };
  await platformDestroy(local, runner, options, processes, beforeRemoval);
  expect(beforeRemoval).toHaveBeenCalledTimes(1);
  expect(vi.mocked(beforeRemoval).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(stopRegistryForward).mock.invocationCallOrder[0]!,
  );
  expect(vi.mocked(beforeRemoval).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(clusterDestroy).mock.invocationCallOrder[0]!,
  );
});

test("platform destroy with database-backups on runs its removal hook only as the guard's removal, so a refusal runs it zero times", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(backedUpDatabases).mockResolvedValueOnce(["app"]);
  vi.mocked(guardDestroy).mockRejectedValueOnce(new Error("refused"));
  const beforeRemoval = vi.fn(async () => {});
  const { runner } = fakeRunner();
  await expect(
    platformDestroy(
      withBackups,
      runner,
      { yes: true, purgeData: false },
      processes,
      beforeRemoval,
    ),
  ).rejects.toThrow("refused");
  expect(beforeRemoval).not.toHaveBeenCalled();
  expect(clusterDestroy).not.toHaveBeenCalled();
});

test("platform destroy with database-backups on hands the removal to the destroy guard, so a refusal stops it before the registry forward or the cluster is touched", async () => {
  const refusal = new Error(
    "kore platform destroy is refused before any removal: app has no restorable backup",
  );
  vi.mocked(guardDestroy).mockRejectedValueOnce(refusal);
  vi.mocked(backedUpDatabases).mockResolvedValueOnce(["app"]);
  vi.mocked(featureEnabled).mockReturnValue(true);
  const { runner } = fakeRunner();
  await expect(
    platformDestroy(withBackups, runner, { yes: true, purgeData: false }),
  ).rejects.toBe(refusal);
  expect(featureEnabled).toHaveBeenCalledWith(
    withBackups.environment,
    "database-backups",
  );
  expect(guardDestroy).toHaveBeenCalledWith(
    expect.objectContaining({
      environment: withBackups.environment,
      purgeData: false,
      retained: ["app"],
    }),
    expect.any(Function),
  );
  expect(stopRegistryForward).not.toHaveBeenCalled();
  expect(clusterDestroy).not.toHaveBeenCalled();
});

test("platform destroy with database-backups on ends the registry forward and destroys the cluster only as the guard's removal", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(backedUpDatabases).mockResolvedValueOnce([]);
  vi.mocked(guardDestroy).mockImplementationOnce(async (_options, removal) => {
    await removal();
    return { outcome: "passed", backedUp: [] };
  });
  const { runner } = fakeRunner();
  const options = { yes: true, purgeData: false, force: true };
  await platformDestroy(withBackups, runner, options, processes);
  expect(stopRegistryForward).toHaveBeenCalledWith(
    withBackups,
    processes,
    options,
  );
  expect(clusterDestroy).toHaveBeenCalledWith(withBackups, runner, options);
  expect(
    vi.mocked(stopRegistryForward).mock.invocationCallOrder[0],
  ).toBeLessThan(vi.mocked(clusterDestroy).mock.invocationCallOrder[0]!);
});

test("platform destroy with database-backups on gives each retained database a restorable verdict that says its records are not read yet, and a final backup that says why none can be taken, with no wait or flag to name", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(clusterAbsent).mockResolvedValueOnce(false);
  vi.mocked(backedUpDatabases).mockResolvedValueOnce(["app"]);
  vi.mocked(guardDestroy).mockResolvedValueOnce({
    outcome: "passed",
    backedUp: [],
  });
  const { runner } = fakeRunner();
  await platformDestroy(withBackups, runner, {
    yes: true,
    purgeData: true,
  });
  const [guardOptions] = vi.mocked(guardDestroy).mock.calls[0]!;
  expect(await guardOptions.restorable("app")).toEqual({
    restorable: false,
    database: "app",
    reason:
      "the freshness and drill records of app are not read by this destroy yet, because their readers are not built, so no backup of it can be shown restorable",
  });
  expect(await guardOptions.takeFinalBackup("app")).toEqual({
    ok: false,
    reason:
      "the on-demand backup (kore data backup) is not built yet, so no final backup can be taken",
  });
});

test("platform destroy with database-backups on refuses a destroy without --yes before the guard, the registry forward or the cluster is touched", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const { runner } = fakeRunner();
  await expect(
    platformDestroy(withBackups, runner, { yes: false, purgeData: false }),
  ).rejects.toThrow("destruction requires --yes");
  expect(clusterAbsent).not.toHaveBeenCalled();
  expect(guardDestroy).not.toHaveBeenCalled();
  expect(backedUpDatabases).not.toHaveBeenCalled();
  expect(stopRegistryForward).not.toHaveBeenCalled();
  expect(clusterDestroy).not.toHaveBeenCalled();
});

test("platform destroy with database-backups on and the cluster proven absent ends as the no-op it is: a rerun reads no retained database and asks no guard", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(clusterAbsent).mockResolvedValueOnce(true);
  const { runner } = fakeRunner();
  const options = { yes: true, purgeData: true, force: true };
  await platformDestroy(withBackups, runner, options, processes);
  expect(clusterAbsent).toHaveBeenCalledWith(withBackups, runner);
  expect(backedUpDatabases).not.toHaveBeenCalled();
  expect(guardDestroy).not.toHaveBeenCalled();
  expect(stopRegistryForward).toHaveBeenCalledWith(
    withBackups,
    processes,
    options,
  );
  expect(clusterDestroy).toHaveBeenCalledWith(withBackups, runner, options);
});

test("platform destroy with database-backups on refuses when the cluster cannot be checked, and removes nothing", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const unreachable = new Error(
    "k3d cluster kore-local is unavailable because `k3d cluster list` failed",
  );
  vi.mocked(clusterAbsent).mockRejectedValueOnce(unreachable);
  const { runner } = fakeRunner();
  await expect(
    platformDestroy(withBackups, runner, { yes: true, purgeData: false }),
  ).rejects.toBe(unreachable);
  expect(backedUpDatabases).not.toHaveBeenCalled();
  expect(guardDestroy).not.toHaveBeenCalled();
  expect(stopRegistryForward).not.toHaveBeenCalled();
  expect(clusterDestroy).not.toHaveBeenCalled();
});

test("platform destroy with database-backups on reads the retained databases with a destroy remedy, so a failed read removes nothing", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(clusterAbsent).mockResolvedValueOnce(false);
  const read = new Error(
    "could not read the retained databases in k3d-kore-local: connection refused. Nothing was removed. Fix what the detail names, then repeat the destroy.",
  );
  vi.mocked(backedUpDatabases).mockRejectedValueOnce(read);
  const { runner } = fakeRunner();
  await expect(
    platformDestroy(withBackups, runner, { yes: true, purgeData: false }),
  ).rejects.toBe(read);
  const remedy = vi.mocked(backedUpDatabases).mock.calls[0]?.[2];
  expect(remedy).toMatch(/Nothing was removed/);
  expect(remedy).not.toMatch(/rolling out|platform up|database-backups off/);
  expect(guardDestroy).not.toHaveBeenCalled();
  expect(stopRegistryForward).not.toHaveBeenCalled();
  expect(clusterDestroy).not.toHaveBeenCalled();
});

test("platform destroy with database-backups on and --purge-data writes each final backup location to stderr once the guard passes", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(backedUpDatabases).mockResolvedValueOnce(["app"]);
  vi.mocked(guardDestroy).mockImplementationOnce(async (_options, removal) => {
    await removal();
    return {
      outcome: "passed",
      backedUp: [{ database: "app", location: "backups/app/2026-12-07.dump" }],
    };
  });
  const write = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  const { runner } = fakeRunner();
  await platformDestroy(withBackups, runner, { yes: true, purgeData: true });
  expect(clusterDestroy).toHaveBeenCalledWith(withBackups, runner, {
    yes: true,
    purgeData: true,
  });
  expect(write).toHaveBeenCalledWith(
    "final backup of app: backups/app/2026-12-07.dump\n",
  );
});

test("platform destroy with database-backups off never asks the destroy guard or reads the backed-up databases", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const { runner } = fakeRunner();
  await platformDestroy(local, runner, { yes: true, purgeData: false });
  expect(featureEnabled).toHaveBeenCalledWith(
    local.environment,
    "database-backups",
  );
  expect(clusterAbsent).not.toHaveBeenCalled();
  expect(guardDestroy).not.toHaveBeenCalled();
  expect(backedUpDatabases).not.toHaveBeenCalled();
  expect(clusterDestroy).toHaveBeenCalledWith(local, runner, {
    yes: true,
    purgeData: false,
  });
});

test("platform destroy on a managed environment destroys the cluster and no registry forward", async () => {
  const { runner } = fakeRunner();
  await platformDestroy(managed, runner, { yes: true, purgeData: true });
  expect(stopRegistryForward).not.toHaveBeenCalled();
  expect(clusterDestroy).toHaveBeenCalledWith(managed, runner, {
    yes: true,
    purgeData: true,
  });
});
