import type { IdentityCommand } from "./identity-check.js";
import type { OverlayPaths, ReadFile } from "./identity-values.js";

const OVERLAY_PATH = /^infra\/environments\/[^/]+\/environment\.yaml$/;

export function committedFileReader(run: IdentityCommand): ReadFile {
  return (commit, path) =>
    run("git", [
      "--no-replace-objects",
      "cat-file",
      "blob",
      `${commit}:${path}`,
    ]);
}

export function committedOverlayPaths(run: IdentityCommand): OverlayPaths {
  return (commit) =>
    run("git", [
      "--no-replace-objects",
      "ls-tree",
      "-r",
      "-z",
      "--name-only",
      commit,
      "--",
      "infra/environments",
    ])
      .split("\0")
      .filter((path) => OVERLAY_PATH.test(path));
}
