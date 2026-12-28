import { describe, expect, it } from "vitest";
import { queueMergeHelp } from "./queue-merge-help.js";

describe("the queue merge help record", () => {
  it("names the dry-run and repo flags, and describes each in one line", () => {
    expect(Object.keys(queueMergeHelp.flags)).toEqual(["dry-run", "repo"]);
    expect(queueMergeHelp.flags["dry-run"]).not.toMatch(/[\r\n]/);
    expect(queueMergeHelp.flags["repo"]).not.toMatch(/[\r\n]/);
  });

  it("says the repo flag lands the pull requests of another repository, and no longer needs --dry-run", () => {
    expect(queueMergeHelp.flags["repo"]).toContain("lands");
    expect(queueMergeHelp.flags["repo"]).not.toContain("needs --dry-run");
  });

  it("gives an example that lands the pull requests of another repository", () => {
    expect(queueMergeHelp.examples.map((example) => example.command)).toContain(
      "harness queue merge --repo corekraft/undercurrent",
    );
  });

  it("says the land goes through judge merge, and never through gh pr merge", () => {
    expect(queueMergeHelp.purpose).toContain("judge merge");
    expect(queueMergeHelp.effects.detail).toContain("judge merge");
    expect(queueMergeHelp.effects.detail).not.toContain("gh pr merge");
  });

  it("says the verdict-carry flag carries an earlier head's kore/evidence status, and carries none past a commit list that stops short of the head", () => {
    expect(queueMergeHelp.purpose).toContain(
      "a head with no kore/evidence status of its own takes the status of an earlier head",
    );
    expect(queueMergeHelp.purpose).toContain(
      "names no evidence when the pull request's commit list does not reach the head",
    );
  });

  it("says the full suites run on the head before the land, by a dispatch of full.yml's full job, and that a land waits for it", () => {
    expect(queueMergeHelp.purpose).toContain("full.yml");
    expect(queueMergeHelp.purpose).not.toContain("check.yml");
    expect(queueMergeHelp.purpose).toContain("full job");
    expect(queueMergeHelp.effects.detail).toContain("gh workflow run");
    expect(queueMergeHelp.effects.detail).toContain("waits for it");
  });

  it("names the product-lead session as the one that runs it, from the main checkout, and no judge pane", () => {
    expect(queueMergeHelp.when).toContain(
      "With judge-role-check on, the product-lead session runs it",
    );
    expect(queueMergeHelp.when).not.toContain("coordinator");
    expect(queueMergeHelp.when).toContain("from the main checkout");
    expect(queueMergeHelp.when).toContain("never a judge pane");
  });

  it("says which pull requests the run writes to, and when it stops", () => {
    expect(queueMergeHelp.effects.detail).toContain(
      "each approved pull request behind main, until the run lands one or a write fails",
    );
  });

  it("marks the command as mutating, and says a dry run writes nothing", () => {
    expect(queueMergeHelp.effects.kind).toBe("mutates");
    expect(queueMergeHelp.effects.detail).toContain("--dry-run");
    expect(queueMergeHelp.effects.detail).toContain("writes nothing");
  });

  it("gives examples that name only declared flags, and exit codes 0 and 1", () => {
    for (const example of queueMergeHelp.examples) {
      for (const word of example.command.split(/\s+/)) {
        if (word.startsWith("--")) {
          expect(["--dry-run", "--repo", "--json", "--help"]).toContain(word);
        }
      }
    }
    expect(queueMergeHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
  });
});
