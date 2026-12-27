import { expect, test } from "vitest";
import type { TagFileReader } from "./git-tags.js";
import { readReleaseFilesAtTag } from "./rollout-backup-before.js";

function scriptedTagReader(
  files: Record<string, string | undefined>,
  readableTags: readonly string[],
): TagFileReader & { reads: string[] } {
  const reads: string[] = [];
  const reader = async (tag: string, path: string) => {
    reads.push(`${tag}:${path}`);
    return readableTags.includes(tag) ? files[path] : undefined;
  };
  return Object.assign(reader, { reads });
}

const repositoryPaths = {
  platformChartsLock: undefined,
  catalogVersions: "infra/catalog/versions.yaml",
  openbaoValues: "infra/environments/common/values/openbao.yaml",
  openbaoMirrorValues: "infra/environments/vps/values/mirror/openbao.yaml",
  k3sDefaults: "infra/hosts/vps/roles/k3s/defaults/main.yaml",
};

const filesAtTag = {
  "infra/catalog/versions.yaml": "catalog at v1",
  "infra/environments/common/values/openbao.yaml": "openbao at v1",
  "infra/environments/vps/values/mirror/openbao.yaml": "mirror at v1",
  "infra/hosts/vps/roles/k3s/defaults/main.yaml": "k3s at v1",
};

test("the BEFORE files are the release files as git holds them at the tag, read through the injected reader", async () => {
  const reader = scriptedTagReader(filesAtTag, ["v1.0.0"]);
  const files = await readReleaseFilesAtTag("v1.0.0", repositoryPaths, reader);

  expect(files).toEqual({
    platformChartsLock: undefined,
    catalogVersions: "catalog at v1",
    openbaoValues: "openbao at v1",
    openbaoMirrorValues: "mirror at v1",
    k3sDefaults: "k3s at v1",
  });
  expect(reader.reads).toEqual([
    "v1.0.0:infra/catalog/versions.yaml",
    "v1.0.0:infra/environments/common/values/openbao.yaml",
    "v1.0.0:infra/environments/vps/values/mirror/openbao.yaml",
    "v1.0.0:infra/hosts/vps/roles/k3s/defaults/main.yaml",
  ]);
});

test("a release file with no repository path is read as absent, with no git read of it", async () => {
  const reader = scriptedTagReader(filesAtTag, ["v1.0.0"]);
  const files = await readReleaseFilesAtTag("v1.0.0", repositoryPaths, reader);

  expect(files?.platformChartsLock).toBeUndefined();
  expect(reader.reads.some((read) => read.includes("undefined"))).toBe(false);
});

test("a file missing at the tag is read as absent, and the other files are still read", async () => {
  const reader = scriptedTagReader(
    { ...filesAtTag, "infra/catalog/versions.yaml": undefined },
    ["v1.0.0"],
  );
  const files = await readReleaseFilesAtTag("v1.0.0", repositoryPaths, reader);

  expect(files?.catalogVersions).toBeUndefined();
  expect(files?.openbaoValues).toBe("openbao at v1");
});

test("a tag that git cannot read gives no BEFORE files at all, so the gate falls back to undefined", async () => {
  const reader = scriptedTagReader(filesAtTag, []);
  expect(
    await readReleaseFilesAtTag("v9.9.9", repositoryPaths, reader),
  ).toBeUndefined();
});

test("a read that fails for another reason rejects the whole BEFORE set, so no partial set reaches the gate", async () => {
  const failing: TagFileReader = async (_tag, path) => {
    if (path === "infra/catalog/versions.yaml") {
      throw new Error("EIO: read failed");
    }
    return "text";
  };
  await expect(
    readReleaseFilesAtTag("v1.0.0", repositoryPaths, failing),
  ).rejects.toThrow("EIO: read failed");
});
