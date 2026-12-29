import { describe, expect, it, vi } from "vitest";
import { definitionPaths } from "./definition-paths.js";

const BASE = "9f8e7d6c5b4a3210";
const REVIEW_LINK = "1a2b3c";
const FIX_LINK = "7a8b9c";
const LISTING = [
  `120000 blob ${REVIEW_LINK}\t.claude/skills/review`,
  "100644 blob 4d5e6f\t.claude/settings.json",
  `120000 blob ${FIX_LINK}\t.claude/skills/fix`,
].join("\n");
const TARGETS: Record<string, string> = {
  [REVIEW_LINK]: "../../skills/review",
  [FIX_LINK]: "../../skills/fix",
};

function fakeGit(listing: string, targets: Record<string, string> = {}) {
  return vi.fn((args: readonly string[]) =>
    Promise.resolve(
      args[0] === "ls-tree" ? listing : (targets[args[2] ?? ""] ?? ""),
    ),
  );
}

describe("definitionPaths names the definitions that a head must not change, from the merge base", () => {
  it("names .claude and .mcp.json, then each folder a .claude symlink points to, once each", async () => {
    const git = fakeGit(LISTING, TARGETS);

    await expect(definitionPaths(git, BASE)).resolves.toEqual([
      ".claude",
      ".mcp.json",
      "skills",
    ]);
  });

  it("names only the definitions when no .claude path is a symlink", async () => {
    const git = fakeGit("100644 blob 4d5e6f\t.claude/settings.json");

    await expect(definitionPaths(git, BASE)).resolves.toEqual([
      ".claude",
      ".mcp.json",
    ]);
  });

  it("reads the listing and each link's target at the merge base, not at the head", async () => {
    const git = fakeGit(LISTING, TARGETS);

    await definitionPaths(git, BASE);

    expect(git).toHaveBeenCalledWith(["ls-tree", "-r", BASE, "--", ".claude"]);
    expect(git).toHaveBeenCalledWith(["cat-file", "blob", REVIEW_LINK]);
  });

  it("fails with git's error when git cannot list the merge base", async () => {
    const git = vi.fn(() => Promise.reject(new Error("fatal: bad revision")));

    await expect(definitionPaths(git, BASE)).rejects.toThrow(
      "fatal: bad revision",
    );
  });
});
