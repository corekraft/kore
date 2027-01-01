import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { checkedValuesPath } from "./checked-values-path.js";

test("refuses an absolute path, naming the path, the cause and the fix", () => {
  expect(checkedValuesPath("/repo", "/etc/passwd")).toEqual({
    reason:
      "path is absolute: /etc/passwd; use a path relative to the repository root, or remove the entry",
  });
});

test("refuses a path that leaves the repository root, naming the path, the cause and the fix", () => {
  expect(checkedValuesPath("/repo", "../outside.yaml")).toEqual({
    reason:
      "path leaves the repository root: ../outside.yaml; use a path inside the repository, or remove the entry",
  });
});

test("refuses a nested path that steps above the repository root, naming the path, the cause and the fix", () => {
  expect(checkedValuesPath("/repo", "infra/../../x.yaml")).toEqual({
    reason:
      "path leaves the repository root: infra/../../x.yaml; use a path inside the repository, or remove the entry",
  });
});

test("refuses the repository root itself, naming the path, the cause and the fix", () => {
  expect(checkedValuesPath("/repo", ".")).toEqual({
    reason:
      "path is the repository root itself: .; write a path to a file inside the repository, or remove the entry",
  });
});

test("refuses an empty path, naming the cause and the fix", () => {
  expect(checkedValuesPath("/repo", "")).toEqual({
    reason:
      "path is empty; write a path to a file inside the repository, or remove the entry",
  });
});

test("accepts a path that starts with two dots but stays inside the repository", () => {
  expect(checkedValuesPath("/repo", "..cfg/values.yaml")).toBe(
    "/repo/..cfg/values.yaml",
  );
});

test("accepts a path whose steps stay inside the repository", () => {
  expect(checkedValuesPath("/repo", "infra/a/../b.yaml")).toBe(
    "/repo/infra/b.yaml",
  );
});

test("returns the unresolved path for a path below a regular file", async () => {
  const worktree = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../../..",
  );
  const scratch = join(worktree, ".kore/tmp");
  await mkdir(scratch, { recursive: true });
  const base = await mkdtemp(join(scratch, "checked-values-path-notdir-"));
  try {
    await writeFile(join(base, "file.yaml"), "a: 1\n");
    expect(checkedValuesPath(base, "file.yaml/child.yaml")).toBe(
      join(base, "file.yaml/child.yaml"),
    );
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("refuses a link that points to itself, naming the code, the path and the fix", async () => {
  const worktree = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../../..",
  );
  const scratch = join(worktree, ".kore/tmp");
  await mkdir(scratch, { recursive: true });
  const base = await mkdtemp(join(scratch, "checked-values-path-eloop-"));
  try {
    await symlink("loop.yaml", join(base, "loop.yaml"));
    expect(checkedValuesPath(base, "loop.yaml")).toEqual({
      reason:
        "path cannot be read (ELOOP): loop.yaml; repair the link or the permission, or remove the entry",
    });
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

describe("checkedValuesPath with real links", () => {
  const worktree = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../../..",
  );
  let base = "";
  let root = "";
  let outside = "";

  beforeAll(async () => {
    const scratch = join(worktree, ".kore/tmp");
    await mkdir(scratch, { recursive: true });
    base = await mkdtemp(join(scratch, "checked-values-path-"));
    root = join(base, "root");
    outside = join(base, "outside");
    await mkdir(join(root, "folder"), { recursive: true });
    await mkdir(join(outside, "folder"), { recursive: true });
    await writeFile(join(root, "inside.yaml"), "a: 1\n");
    await writeFile(join(root, "folder", "child.yaml"), "b: 2\n");
    await writeFile(join(outside, "file.yaml"), "c: 3\n");
    await writeFile(join(outside, "folder", "child.yaml"), "d: 4\n");
    await symlink(join(outside, "file.yaml"), join(root, "escape-file.yaml"));
    await symlink(join(outside, "folder"), join(root, "escape-dir"));
    await symlink("inside.yaml", join(root, "inside-link.yaml"));
    await symlink("missing.yaml", join(root, "dead-link.yaml"));
    await mkdir(join(base, "real-root"));
    await writeFile(join(base, "real-root", "file.yaml"), "e: 5\n");
    await symlink(join(base, "real-root"), join(base, "linked-root"));
  });

  afterAll(async () => {
    if (base !== "") {
      await rm(base, { recursive: true, force: true });
    }
  });

  test("refuses a link to a file outside the root", () => {
    expect(checkedValuesPath(root, "escape-file.yaml")).toEqual({
      reason:
        "path leads out of the repository through a link: escape-file.yaml; use a path inside the repository, or remove the link",
    });
  });

  test("refuses a link to a folder outside the root, with a file below it", () => {
    expect(checkedValuesPath(root, "escape-dir/child.yaml")).toEqual({
      reason:
        "path leads out of the repository through a link: escape-dir/child.yaml; use a path inside the repository, or remove the link",
    });
  });

  test("accepts a link inside the root to a file inside the root", () => {
    expect(checkedValuesPath(root, "inside-link.yaml")).toBe(
      join(root, "inside-link.yaml"),
    );
  });

  test("refuses a folder as not a file", () => {
    expect(checkedValuesPath(root, "folder")).toEqual({
      reason:
        "path is not a file: folder; use a path to a file, or remove the entry",
    });
  });

  test("returns the unresolved path for a dead link", () => {
    expect(checkedValuesPath(root, "dead-link.yaml")).toBe(
      join(root, "dead-link.yaml"),
    );
  });

  test("accepts a file inside a root that is itself reached through a link", () => {
    expect(checkedValuesPath(join(base, "linked-root"), "file.yaml")).toBe(
      join(base, "linked-root", "file.yaml"),
    );
  });
});
