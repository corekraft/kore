import { beforeEach, expect, test, vi } from "vitest";
import { backedUpDatabases } from "../cluster/index.js";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { guardRollout, readReleaseFiles } from "./rollout-backup-gate.js";
import { platformUpGated } from "./rollout-backup-gate-up.js";

vi.mock("../cluster/index.js", () => ({
  assertManagedCluster: async () => undefined,
  backedUpDatabases: vi.fn(),
  restorable: vi.fn(),
}));
vi.mock("../config/index.js", () => ({
  databaseBackupsFlag: "database-backups",
  featureEnabled: vi.fn(),
  platformRecoveryHoldFlag: "platform-recovery-hold",
}));
vi.mock("./preflight.js");
vi.mock("./recovery-hold-refusal.js");
vi.mock("./rollout-backup-gate.js");
vi.mock("./platform-state.js");

const repository = {
  root: "/repo",
  environment: { name: "vps", features: {} },
} as unknown as Repository;
const runner = {} as Runner;
const tags = {
  currentTag: async () => undefined,
  treeClean: async () => true,
  readAtTag: async () => undefined,
};
const locks = { chartLock: undefined, templateLock: undefined };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(false);
  vi.mocked(backedUpDatabases).mockResolvedValue([]);
  vi.mocked(readReleaseFiles).mockResolvedValue({
    platformChartsLock: undefined,
    catalogVersions: undefined,
    openbaoValues: undefined,
    openbaoMirrorValues: undefined,
    k3sDefaults: undefined,
  });
  vi.mocked(guardRollout).mockImplementation(async (_options, apply) => {
    await apply();
    return { outcome: "unchanged" };
  });
});

test("an on-host platform up with database-backups off applies the rollout with the on-host option on", async () => {
  const up = vi.fn(async (_options?: { onHost: boolean }) => {});
  await platformUpGated({ repository, runner, locks, tags, onHost: true, up });
  expect(up).toHaveBeenCalledWith({ onHost: true });
  expect(guardRollout).not.toHaveBeenCalled();
});

test("an on-host platform up with database-backups on applies the rollout inside the gate, with the on-host option on", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const up = vi.fn(async (_options?: { onHost: boolean }) => {});
  await platformUpGated({ repository, runner, locks, tags, onHost: true, up });
  expect(guardRollout).toHaveBeenCalledOnce();
  expect(up).toHaveBeenCalledExactlyOnceWith({ onHost: true });
});

test("a platform up that is not on-host applies the rollout with the on-host option off, with database-backups on", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const up = vi.fn(async (_options?: { onHost: boolean }) => {});
  await platformUpGated({ repository, runner, locks, tags, up });
  expect(up).toHaveBeenCalledWith({ onHost: false });
});

test("a platform up that is not on-host applies the rollout with the on-host option off, with database-backups off", async () => {
  const up = vi.fn(async (_options?: { onHost: boolean }) => {});
  await platformUpGated({ repository, runner, locks, tags, up });
  expect(up).toHaveBeenCalledWith({ onHost: false });
});
