import { describe, expect, it, vi } from "vitest";
import {
  committedFileReader,
  committedOverlayPaths,
  committedTree,
} from "./identity-values-committed.js";

const COMMIT = "a".repeat(40);

describe("committedOverlayPaths lists every committed overlay and no other file", () => {
  it("lists the local, vps and managed-example overlays and skips their values files", () => {
    const run = vi.fn(() =>
      [
        "infra/environments/local/environment.yaml",
        "infra/environments/local/values/external-dns.yaml",
        "infra/environments/managed-example/environment.yaml",
        "infra/environments/vps/environment.yaml",
        "infra/environments/vps/environment.yaml.bak",
        "",
      ].join("\0"),
    );
    expect(committedOverlayPaths(run)(COMMIT)).toEqual([
      "infra/environments/local/environment.yaml",
      "infra/environments/managed-example/environment.yaml",
      "infra/environments/vps/environment.yaml",
    ]);
  });

  it("asks git for raw, unquoted paths under the environments directory at the commit", () => {
    const run = vi.fn(() => "");
    committedOverlayPaths(run)(COMMIT);
    expect(run).toHaveBeenCalledWith("git", [
      "--no-replace-objects",
      "ls-tree",
      "-r",
      "-z",
      "--name-only",
      COMMIT,
      "--",
      "infra/environments",
    ]);
  });
});

describe("committedFileReader reads one blob at a commit", () => {
  it("cat-files the blob at the commit and path", () => {
    const run = vi.fn(() => "{}");
    expect(
      committedFileReader(run)(
        COMMIT,
        "infra/environments/local/environment.yaml",
      ),
    ).toBe("{}");
    expect(run).toHaveBeenCalledWith("git", [
      "--no-replace-objects",
      "cat-file",
      "blob",
      `${COMMIT}:infra/environments/local/environment.yaml`,
    ]);
  });
});

describe("committedTree lists the entries of one path at a commit", () => {
  it("lists a whole directory recursively with raw, NUL-separated records", () => {
    const run = vi.fn(() => "listing");
    expect(
      committedTree(run)(COMMIT, "infra/observability/config/", true),
    ).toBe("listing");
    expect(run).toHaveBeenCalledWith("git", [
      "--no-replace-objects",
      "ls-tree",
      "-r",
      "-z",
      COMMIT,
      "--",
      "infra/observability/config/",
    ]);
  });

  it("lists exactly one path when it is not recursive", () => {
    const run = vi.fn(() => "");
    committedTree(run)(COMMIT, "infra/Chart.yaml", false);
    expect(run).toHaveBeenCalledWith("git", [
      "--no-replace-objects",
      "ls-tree",
      "-z",
      COMMIT,
      "--",
      "infra/Chart.yaml",
    ]);
  });
});
