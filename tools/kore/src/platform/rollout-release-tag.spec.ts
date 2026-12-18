import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { writePlatformState } from "./platform-state.js";
import { recordedTag, recordRolledOutTag } from "./rollout-release-tag.js";

vi.mock("./platform-state.js");

const repository = {
  root: "/repo",
  environment: { name: "vps", features: {} },
} as unknown as Repository;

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
