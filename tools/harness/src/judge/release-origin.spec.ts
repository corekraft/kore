import { describe, expect, it } from "vitest";
import { proveOrigin } from "./release-origin.js";
import type { ReleaseFacts } from "./release-proof.js";
import {
  BOT,
  H_SHA,
  HEAD_SHA,
  MANIFEST_FILE,
  P_SHA,
  facts,
  refusalOf,
} from "./release-support.js";

const refusal = (overrides: Partial<ReleaseFacts>) =>
  refusalOf(() => proveOrigin(facts(overrides)));

const pullWith = (change: Partial<ReleaseFacts["pull"]>) => ({
  pull: { ...facts().pull, ...change },
});

const headWith = (change: Partial<ReleaseFacts["head"]>) => ({
  head: { ...facts().head, ...change },
});

const files = facts().head.files;

describe("the origin of a release pull request", () => {
  it("holds for one signed bot commit that changes the two files", () => {
    expect(refusal({})).toBeUndefined();
  });
});

describe("rule 1, the release pull request", () => {
  it("refuses another base", () => {
    expect(refusal(pullWith({ base: "dev" }))).toEqual({
      rule: 1,
      reason: 'the base is "dev", not main',
    });
  });

  it.each([
    ["another branch", { headRef: "feat/x" }, '"feat/x" in corekraft/kore'],
    [
      "a fork",
      { headRepo: "someone/kore" },
      '"release-please--branches--main" in someone/kore',
    ],
  ])("refuses a head on %s", (_, change, named) => {
    expect(refusal(pullWith(change))).toEqual({
      rule: 1,
      reason: `the head is ${named}, not "release-please--branches--main" in corekraft/kore`,
    });
  });

  it.each([
    { login: "junners", type: "User" },
    { login: BOT, type: "User" },
    { login: "kore-judge[bot]", type: "Bot" },
  ])("refuses the author $login of type $type", (author) => {
    expect(refusal(pullWith({ author }))).toEqual({
      rule: 1,
      reason: `the author is "${author.login}", not the GitHub Actions app`,
    });
  });
});

describe("rule 2, the one commit of the head", () => {
  it.each([
    [
      "two commits that are not on main",
      { ahead: { total: 2, commits: [P_SHA, HEAD_SHA] } },
      "the head has 2 commits that are not on main, not one",
    ],
    [
      "two parents",
      headWith({ parents: [P_SHA, H_SHA] }),
      "the head commit has 2 parents, not one",
    ],
    [
      "a parent that is not on main",
      { parentOnMain: false },
      `the parent ${P_SHA} of the head commit is not on main`,
    ],
    [
      "another author",
      headWith({ author: "junners" }),
      'the head commit author is "junners", not "github-actions[bot]"',
    ],
    [
      "the committer web-flow",
      headWith({ committer: "web-flow" }),
      'the head commit committer is "web-flow", not "github-actions[bot]"',
    ],
    [
      "no valid signature",
      headWith({ verified: false }),
      "GitHub reports no valid signature on the head commit",
    ],
  ])("refuses %s", (_, overrides, reason) => {
    expect(refusal(overrides)).toEqual({ rule: 2, reason });
  });
});

describe("rule 3, the changed files", () => {
  const only = `not only ${MANIFEST_FILE} and CHANGELOG.md`;

  it("refuses a third file", () => {
    const third = { path: "README.md", status: "modified", mode: "100644" };

    expect(refusal(headWith({ files: [...files, third] }))).toEqual({
      rule: 3,
      reason: `the head commit changes ${MANIFEST_FILE}, CHANGELOG.md, README.md, ${only}`,
    });
  });

  it("refuses a commit that leaves out the changelog", () => {
    expect(refusal(headWith({ files: files.slice(0, 1) }))).toEqual({
      rule: 3,
      reason: `the head commit changes ${MANIFEST_FILE}, ${only}`,
    });
  });

  it.each([
    [
      { status: "renamed" },
      'CHANGELOG.md has the status "renamed", not "modified"',
    ],
    [{ mode: "100755" }, "CHANGELOG.md has the mode 100755, not 100644"],
  ])("refuses a changelog with %o", (change, reason) => {
    const changed = files.map((file) =>
      file.path === "CHANGELOG.md" ? { ...file, ...change } : file,
    );

    expect(refusal(headWith({ files: changed }))).toEqual({ rule: 3, reason });
  });
});

describe("rule 4, the two files on the parent and on main", () => {
  it.each([
    ["manifest", MANIFEST_FILE],
    ["changelog", "CHANGELOG.md"],
  ])("refuses a %s that main changed after the parent", (side, path) => {
    const atParent = { ...facts().atParent, [side]: "older\n" };

    expect(refusal({ atParent })).toEqual({
      rule: 4,
      reason: `${path} differs between the parent of the head commit and main`,
    });
  });
});
