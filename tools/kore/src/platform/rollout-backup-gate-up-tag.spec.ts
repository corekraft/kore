import { beforeEach, expect, test, vi, type MockedFunction } from "vitest";
import { backedUpDatabases, stageLedgerCopy } from "../cluster/index.js";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { TagFileReader, TagGit } from "./git-tags.js";
import { lastRolledOutTag, writePlatformState } from "./platform-state.js";
import { guardRollout, readReleaseFiles } from "./rollout-backup-gate.js";
import { platformUpGated } from "./rollout-backup-gate-up.js";

vi.mock("../cluster/index.js", () => ({
  assertManagedCluster: async () => undefined,
  backedUpDatabases: vi.fn(),
  restorable: vi.fn(),
  stageLedgerCopy: vi.fn(),
}));
vi.mock("../config/index.js", () => ({
  databaseBackupsFlag: "database-backups",
  featureEnabled: vi.fn(),
  platformRecoveryHoldFlag: "platform-recovery-hold",
}));
vi.mock("./preflight.js");
vi.mock("./recovery-hold-refusal.js");
vi.mock("./platform-state.js");
vi.mock("./rollout-backup-gate.js");

const repository = {
  root: "/repo",
  environment: { name: "vps", features: {} },
} as unknown as Repository;
const runner = {} as Runner;
const afterFiles = {
  platformChartsLock: undefined,
  catalogVersions: "catalog now",
  openbaoValues: undefined,
  openbaoMirrorValues: undefined,
  k3sDefaults: undefined,
};

function scriptedTags(
  overrides: Partial<TagGit> = {},
): TagGit & { readAtTag: MockedFunction<TagFileReader> } {
  return {
    currentTag: async () => undefined,
    treeClean: async () => true,
    ...overrides,
    readAtTag: vi.fn<TagFileReader>(async (tag, path) =>
      tag === "v1.0.0" && path === "infra/catalog/versions.yaml"
        ? "catalog then"
        : undefined,
    ),
  };
}

function input(tags: TagGit, up: () => Promise<void>) {
  return {
    repository,
    runner,
    locks: { chartLock: undefined, templateLock: undefined },
    up,
    tags,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(false);
  vi.mocked(backedUpDatabases).mockResolvedValue([]);
  vi.mocked(readReleaseFiles).mockResolvedValue(afterFiles);
  vi.mocked(guardRollout).mockImplementation(async (_input, run) => {
    await run();
    return { outcome: "unchanged" };
  });
  vi.mocked(lastRolledOutTag).mockResolvedValue(undefined);
});

test("with database-backups on and a tag in platform state, BEFORE is the file git holds at that tag, read through the injected reader", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(lastRolledOutTag).mockResolvedValue("v1.0.0");
  const tags = scriptedTags();

  await platformUpGated(input(tags, async () => {}));

  expect(tags.readAtTag).toHaveBeenCalledWith(
    "v1.0.0",
    "infra/catalog/versions.yaml",
  );
  expect(stageLedgerCopy).not.toHaveBeenCalled();
  expect(guardRollout).toHaveBeenCalledWith(
    expect.objectContaining({
      before: expect.objectContaining({ catalogVersions: "catalog then" }),
      after: afterFiles,
    }),
    expect.any(Function),
  );
});

test("with database-backups off, the rollout reads no tag and no file at a tag, and applies as before", async () => {
  const tags = scriptedTags();
  const up = vi.fn(async () => {});

  await platformUpGated(input(tags, up));

  expect(lastRolledOutTag).not.toHaveBeenCalled();
  expect(tags.readAtTag).not.toHaveBeenCalled();
  expect(guardRollout).not.toHaveBeenCalled();
  expect(up).toHaveBeenCalledOnce();
  expect(writePlatformState).not.toHaveBeenCalled();
});

test("a successful rollout records the tag its head is on after the rollout applied", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const tags = scriptedTags({ currentTag: async () => "v2.0.0" });
  const up = vi.fn(async () => {});

  await platformUpGated(input(tags, up));

  expect(writePlatformState).toHaveBeenCalledWith(
    repository,
    "ready",
    "v2.0.0",
  );
  expect(
    vi.mocked(writePlatformState).mock.invocationCallOrder[0],
  ).toBeGreaterThan(up.mock.invocationCallOrder[0] ?? Infinity);
});

test("a failed rollout records no tag", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const tags = scriptedTags({ currentTag: async () => "v2.0.0" });

  await expect(
    platformUpGated(
      input(tags, async () => {
        throw new Error("readiness check failed");
      }),
    ),
  ).rejects.toThrow("readiness check failed");
  expect(writePlatformState).not.toHaveBeenCalled();
});
