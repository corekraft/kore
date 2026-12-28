import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { mainCheckoutOf } from "./caller-checkout.js";
import { JudgeError } from "./errors.js";

vi.mock("../runtime/index.js", () => ({}));

const failure = (code: string) =>
  Object.assign(new Error(`${code}: failed`), { code });

function files(
  entries: Record<string, string>,
  missing: unknown = failure("ENOENT"),
): FileSystem {
  return {
    isDirectory: (path: string) =>
      Promise.resolve(
        Object.keys(entries).some((file) => file.startsWith(`${path}/`)),
      ),
    readFile: (path: string) =>
      path in entries
        ? Promise.resolve(entries[path])
        : Promise.reject(missing),
  } as unknown as FileSystem;
}

const fs = files({
  "/repo/.git/HEAD": "ref",
  "/tree/.git": "gitdir: /repo/.git/worktrees/tree\n",
  "/repo/.git/worktrees/tree/commondir": "../..\n",
});

const bundleIn = (checkout: string) =>
  `file://${checkout}/skills/bin/harness.mjs`;

describe("the main checkout the role check reads", () => {
  it.each([
    ["the checkout of the bundle", bundleIn("/repo"), "/outside"],
    ["the main checkout of a worktree", bundleIn("/tree"), "/outside"],
    ["a checkout above the working folder", bundleIn("/x"), "/repo/tools"],
    ["the working folder with no bundle path", undefined, "/tree"],
  ])("is %s", async (_case, bundleUrl, cwd) => {
    const deps = { fs, cwd, ...(bundleUrl === undefined ? {} : { bundleUrl }) };

    await expect(mainCheckoutOf(deps, "merge")).resolves.toBe("/repo");
  });

  it("is refused by name when no checkout holds either path", async () => {
    const deps = { fs, cwd: "/outside", bundleUrl: bundleIn("/x") };

    await expect(mainCheckoutOf(deps, "land")).rejects.toThrow(
      new JudgeError(
        "Not allowed to land this pull request: no main checkout holds /x or /outside. Run it from the main checkout.",
      ),
    );
  });

  const whole =
    "Run the command and the harness bundle from a whole git checkout, then rerun.";
  const readable = (code: string) =>
    `Check that /tree exists and is readable (${code}), then rerun.`;

  it("rethrows a lookup error that carries no code", async () => {
    const bug = new TypeError("the pointer is not text");
    const deps = {
      fs: files({ "/tree/.git": "gitdir: /gone\n" }, bug),
      cwd: "/tree",
    };

    await expect(mainCheckoutOf(deps, "merge")).rejects.toBe(bug);
  });

  it.each([
    ["ENOENT", whole],
    ["ENOTDIR", whole],
    ["EACCES", readable("EACCES")],
    ["EIO", readable("EIO")],
  ])("says what to do when the lookup fails with %s", async (code, next) => {
    const pointer = { "/tree/.git": "gitdir: /gone\n" };
    const deps = { fs: files(pointer, failure(code)), cwd: "/tree" };

    await expect(mainCheckoutOf(deps, "merge")).rejects.toThrow(
      new JudgeError(
        `The role of this session cannot be checked: the main checkout cannot be found from /tree or /tree (${code}: failed). ${next}`,
      ),
    );
  });
});
