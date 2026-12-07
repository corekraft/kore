import { expect, test, vi } from "vitest";
import {
  backedUpDatabases,
  clusterDestroy,
  clusterStop,
  guardDestroy,
  restorableBackup,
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

test("platform destroy with database-backups on asks each retained database for its restorable verdict, and refuses a final backup until the on-demand backup is built", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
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
  await guardOptions.restorable("app");
  expect(restorableBackup).toHaveBeenCalledWith(
    "app",
    expect.objectContaining({
      environment: withBackups.environment,
      freshness: undefined,
      evidence: expect.objectContaining({ read: expect.any(Function) }),
    }),
  );
  expect(await guardOptions.takeFinalBackup("app")).toEqual({
    ok: false,
    reason: expect.stringContaining("kore data backup"),
  });
});

test("platform destroy with database-backups on refuses a destroy without --yes before the guard, the registry forward or the cluster is touched", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const { runner } = fakeRunner();
  await expect(
    platformDestroy(withBackups, runner, { yes: false, purgeData: false }),
  ).rejects.toThrow("destruction requires --yes");
  expect(guardDestroy).not.toHaveBeenCalled();
  expect(backedUpDatabases).not.toHaveBeenCalled();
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
