import { beforeEach, expect, test, vi } from "vitest";
import { backedUpDatabases, restorable } from "../cluster/index.js";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { platformPreflight } from "./preflight.js";
import { refuseRecover } from "./recovery-hold-refusal.js";
import { guardRollout, readReleaseFiles } from "./rollout-backup-gate.js";
import {
  platformUpGated,
  type PlatformUpGatedInput,
} from "./rollout-backup-gate-up.js";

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
const chartLock = "/locks/platform-charts.lock.json";
const files = {
  platformChartsLock: undefined,
  catalogVersions: undefined,
  openbaoValues: undefined,
  openbaoMirrorValues: undefined,
  k3sDefaults: undefined,
};

function input(
  up: () => Promise<void>,
  locks: PlatformUpGatedInput["locks"] = {
    chartLock,
    templateLock: undefined,
  },
): PlatformUpGatedInput {
  return { repository, runner, locks, up, tags };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(false);
  vi.mocked(backedUpDatabases).mockResolvedValue([]);
  vi.mocked(readReleaseFiles).mockResolvedValue(files);
  vi.mocked(guardRollout).mockResolvedValue({ outcome: "unchanged" });
});

test("platform up with database-backups off applies the rollout once, after the read-only preflight, without listing databases or reading the release files", async () => {
  const up = vi.fn(async () => {});
  await platformUpGated(input(up));
  expect(platformPreflight).toHaveBeenCalledWith(
    repository,
    runner,
    { chartLock, templateLock: undefined },
    { onHost: false },
  );
  expect(up).toHaveBeenCalledOnce();
  expect(backedUpDatabases).not.toHaveBeenCalled();
  expect(readReleaseFiles).not.toHaveBeenCalled();
  expect(guardRollout).not.toHaveBeenCalled();
  const [preflight] = vi.mocked(platformPreflight).mock.invocationCallOrder;
  expect(preflight).toBeLessThan(up.mock.invocationCallOrder[0] ?? Infinity);
});

test("a plain up never reaches the --recover refusal, so it runs the preflight and the rollout as before", async () => {
  const up = vi.fn(async () => {});
  await platformUpGated(input(up));
  expect(refuseRecover).not.toHaveBeenCalled();
  expect(platformPreflight).toHaveBeenCalledOnce();
  expect(up).toHaveBeenCalledOnce();
});

test("with platform-recovery-hold off, --recover runs as a plain up: nothing is refused, and the preflight, rollout and runner see what a plain up sees", async () => {
  const up = vi.fn(async () => {});
  const run = vi.fn();
  await platformUpGated({
    ...input(up),
    runner: { run } as unknown as Runner,
    recover: true,
  });
  expect(refuseRecover).not.toHaveBeenCalled();
  expect(platformPreflight).toHaveBeenCalledOnce();
  expect(up).toHaveBeenCalledOnce();
  expect(run).not.toHaveBeenCalled();
});

test("with platform-recovery-hold on, --recover is refused before the preflight, so no runner call runs and nothing is applied", async () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "platform-recovery-hold",
  );
  const up = vi.fn(async () => {});
  vi.mocked(refuseRecover).mockImplementation(() => {
    throw new Error("--recover is refused in vps");
  });
  await expect(
    platformUpGated({ ...input(up), recover: true }),
  ).rejects.toThrow("--recover is refused in vps");
  expect(refuseRecover).toHaveBeenCalledWith(repository);
  expect(platformPreflight).not.toHaveBeenCalled();
  expect(up).not.toHaveBeenCalled();
});

test("an on-host platform up hands the on-host option to the preflight, so the on-host checks run", async () => {
  await platformUpGated({ ...input(async () => {}), onHost: true });
  expect(platformPreflight).toHaveBeenCalledWith(
    repository,
    runner,
    expect.anything(),
    { onHost: true },
  );
});

test("a platform up without the on-host option never hands the preflight an on-host mode", async () => {
  await platformUpGated(input(async () => {}));
  const [, , , options] = vi.mocked(platformPreflight).mock.calls[0]!;
  expect(options?.onHost).not.toBe(true);
});

test("the rollout gate is switched by the database-backups flag of the repository's environment, read by its quoted name", async () => {
  await platformUpGated(input(async () => {}));
  expect(featureEnabled).toHaveBeenCalledWith(
    repository.environment,
    "database-backups",
  );
});

test("a refused preflight stops platform up before the gate reads the flag, lists a database, or applies anything", async () => {
  vi.mocked(platformPreflight).mockRejectedValueOnce(
    new Error("kore platform up --environment vps stopped before any change"),
  );
  const up = vi.fn(async () => {});
  await expect(platformUpGated(input(up))).rejects.toThrow(
    "stopped before any change",
  );
  expect(featureEnabled).not.toHaveBeenCalled();
  expect(backedUpDatabases).not.toHaveBeenCalled();
  expect(guardRollout).not.toHaveBeenCalled();
  expect(up).not.toHaveBeenCalled();
});

test("with database-backups on, the gate reads the release files named by the chart lock and lists the backed-up databases, then hands the rollout to the gate as the step it guards", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(backedUpDatabases).mockResolvedValue(["app"]);
  vi.mocked(readReleaseFiles).mockResolvedValue({
    ...files,
    platformChartsLock: "{}",
  });
  const up = vi.fn(async () => {});
  await platformUpGated(input(up));
  expect(readReleaseFiles).toHaveBeenCalledWith({
    platformChartsLock: chartLock,
    catalogVersions: "/repo/infra/catalog/versions.yaml",
    openbaoValues: "/repo/infra/environments/common/values/openbao.yaml",
    openbaoMirrorValues:
      "/repo/infra/environments/vps/values/mirror/openbao.yaml",
    k3sDefaults: "/repo/infra/hosts/vps/roles/k3s/defaults/main.yaml",
  });
  expect(backedUpDatabases).toHaveBeenCalledWith(repository, runner);
  expect(guardRollout).toHaveBeenCalledWith(
    {
      environment: repository.environment,
      before: undefined,
      after: { ...files, platformChartsLock: "{}" },
      databases: ["app"],
      restorable: expect.any(Function),
      takeOnDemandBackup: expect.any(Function),
    },
    expect.any(Function),
  );
  expect(up).not.toHaveBeenCalled();
});

test("with database-backups on and no chart lock given, the gate reads no chart lock rather than a guessed path", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  await platformUpGated(
    input(async () => {}, { chartLock: undefined, templateLock: undefined }),
  );
  expect(readReleaseFiles).toHaveBeenCalledWith(
    expect.objectContaining({ platformChartsLock: undefined }),
  );
});

test("the gate asks the cluster's restorable rule for each database, and its stand-in on-demand backup refuses naming #1649 until that ticket builds it", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  await platformUpGated(input(async () => {}));
  const options = vi.mocked(guardRollout).mock.calls[0]![0];
  expect(options.restorable).toBe(restorable);
  await expect(options.takeOnDemandBackup("app")).resolves.toEqual({
    ok: false,
    reason: expect.stringMatching(/#1649.*database-backups off/),
  });
});

test("a refused rollout gate reaches the operator with its message, so the rollout is not reported as done", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(guardRollout).mockRejectedValueOnce(
    new Error(
      "the rollout is refused before any cluster change: app has no restorable backup",
    ),
  );
  await expect(platformUpGated(input(async () => {}))).rejects.toThrow(
    "refused before any cluster change",
  );
});
