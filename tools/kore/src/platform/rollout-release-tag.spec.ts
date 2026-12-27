import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { TagGit } from "./git-tags.js";
import { lastRolledOutTag, writePlatformState } from "./platform-state.js";
import { readReleaseFilesAtTag } from "./rollout-backup-before.js";
import {
  headOf,
  previousReleaseFiles,
  recordedTag,
  recordRolledOutTag,
  releasePaths,
} from "./rollout-release-tag.js";

vi.mock("./platform-state.js");
vi.mock("./rollout-backup-before.js");

const repository = {
  root: "/repo",
  environment: { name: "vps", features: {} },
} as unknown as Repository;

function tagsReturning(head: { tag?: string; clean?: boolean } = {}): TagGit {
  return {
    currentTag: async () => head.tag,
    treeClean: async () => head.clean ?? true,
    readAtTag: async () => undefined,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

test("a clean head on a release tag is recorded as that tag", () => {
  expect(recordedTag({ tag: "v1.4.0", treeClean: true })).toBe("v1.4.0");
});

test("a head that no tag names records no tag", () => {
  expect(recordedTag({ tag: undefined, treeClean: true })).toBeUndefined();
});

test("a head with uncommitted changes records no tag, even when it sits on a tag", () => {
  expect(recordedTag({ tag: "v1.4.0", treeClean: false })).toBeUndefined();
});

test("a rollout from a clean head on a release tag records that tag as ready in platform state", async () => {
  await recordRolledOutTag(repository, { tag: "v2.0.0", treeClean: true });
  expect(writePlatformState).toHaveBeenCalledWith(
    repository,
    "ready",
    "v2.0.0",
  );
});

test("a rollout from an untagged head clears the recorded tag", async () => {
  await recordRolledOutTag(repository, { tag: undefined, treeClean: true });
  expect(writePlatformState).toHaveBeenCalledOnce();
  expect(vi.mocked(writePlatformState).mock.calls[0]?.[2]).toBeUndefined();
});

test("a rollout from a dirty tree clears the recorded tag, even when the head sits on a tag", async () => {
  await recordRolledOutTag(repository, { tag: "v2.0.0", treeClean: false });
  expect(writePlatformState).toHaveBeenCalledOnce();
  expect(vi.mocked(writePlatformState).mock.calls[0]?.[2]).toBeUndefined();
});

test("a git failure while reading the head reads as no tag and a dirty tree, so the recorded tag is cleared", async () => {
  const failing: TagGit = {
    currentTag: async () => {
      throw new Error("git could not read /repo");
    },
    treeClean: async () => true,
    readAtTag: async () => undefined,
  };
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(await headOf(failing)).toEqual({ tag: undefined, treeClean: false });
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining("git could not read /repo"),
  );
  warn.mockRestore();
});

test("the release paths are read from the repository root, and the chart lock is passed through as given", () => {
  expect(releasePaths(repository, "/locks/charts.json")).toEqual({
    platformChartsLock: "/locks/charts.json",
    catalogVersions: "/repo/infra/catalog/versions.yaml",
    openbaoValues: "/repo/infra/environments/common/values/openbao.yaml",
    openbaoMirrorValues:
      "/repo/infra/environments/vps/values/mirror/openbao.yaml",
    k3sDefaults: "/repo/infra/hosts/vps/roles/k3s/defaults/main.yaml",
  });
});

test("with no tag recorded, there are no BEFORE files and git is not asked for a file", async () => {
  vi.mocked(lastRolledOutTag).mockResolvedValue(undefined);
  const tags = tagsReturning();

  expect(await previousReleaseFiles(repository, tags)).toBeUndefined();
  expect(readReleaseFilesAtTag).not.toHaveBeenCalled();
});

test("with a tag recorded, the BEFORE files are read at that tag through the injected reader, without a chart lock", async () => {
  vi.mocked(lastRolledOutTag).mockResolvedValue("v1.0.0");
  const files = { platformChartsLock: undefined, catalogVersions: "then" };
  vi.mocked(readReleaseFilesAtTag).mockResolvedValue(files as never);
  const tags = tagsReturning();

  expect(await previousReleaseFiles(repository, tags)).toBe(files);
  expect(readReleaseFilesAtTag).toHaveBeenCalledWith(
    "v1.0.0",
    expect.objectContaining({
      platformChartsLock: undefined,
      catalogVersions: "infra/catalog/versions.yaml",
    }),
    tags.readAtTag,
  );
});

test("a git read of the BEFORE files that fails gives no BEFORE files, so the gate falls back to undefined", async () => {
  vi.mocked(lastRolledOutTag).mockResolvedValue("v1.0.0");
  vi.mocked(readReleaseFilesAtTag).mockRejectedValue(
    new Error("git could not read /repo"),
  );
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  expect(
    await previousReleaseFiles(repository, tagsReturning()),
  ).toBeUndefined();
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining("git could not read /repo"),
  );
  warn.mockRestore();
});
