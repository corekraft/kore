import { describe, expect, it } from "vitest";
import { releaseChecksHelp } from "./queue-release-checks-help.js";

describe("the release checks help record", () => {
  it("states its purpose, when and whenNot as text", () => {
    expect(releaseChecksHelp.purpose.trim()).not.toBe("");
    expect(releaseChecksHelp.when.trim()).not.toBe("");
    expect(releaseChecksHelp.whenNot.trim()).not.toBe("");
  });

  it("names each refusal that gates the close, so a reader knows what blocks it", () => {
    expect(releaseChecksHelp.purpose).toContain("judge-release-proof");
    expect(releaseChecksHelp.purpose).toContain("release content proof");
    expect(releaseChecksHelp.purpose).toContain("check, scan and integration");
    expect(releaseChecksHelp.purpose).toContain(
      "no release run on main is active",
    );
    expect(releaseChecksHelp.purpose).toContain("GITHUB_TOKEN");
  });

  it("says that this build refuses even when every refusal passes, because closing is not built yet", () => {
    expect(releaseChecksHelp.purpose).toContain(
      "This build does not close or reopen the pull request yet",
    );
  });

  it("is for a release pull request on the release-please head that has passed the release proof and has no checks yet", () => {
    expect(releaseChecksHelp.when).toContain("release-please--branches--main");
    expect(releaseChecksHelp.when).toContain(
      "has passed harness judge release-proof",
    );
    expect(releaseChecksHelp.when).toContain("has no checks on its head yet");
  });

  it("says it never merges, never passes --admin, and never changes a workflow, a ruleset or a charter", () => {
    expect(releaseChecksHelp.whenNot).toContain("never merges");
    expect(releaseChecksHelp.whenNot).toContain("--admin");
    expect(releaseChecksHelp.whenNot).toContain(
      "a workflow, a ruleset or a charter",
    );
  });

  it("is read-only, and says it writes nothing", () => {
    expect(releaseChecksHelp.effects.kind).toBe("read-only");
    expect(releaseChecksHelp.effects.detail).toContain("writes nothing");
  });

  it("declares no flags, since the command takes only the pull request operand", () => {
    expect(Object.keys(releaseChecksHelp.flags)).toEqual([]);
    expect(releaseChecksHelp.operand).toContain("pull request number");
  });

  it("gives examples that each run the release checks command on one pull request", () => {
    expect(releaseChecksHelp.examples.length).toBeGreaterThan(0);
    for (const example of releaseChecksHelp.examples) {
      expect(
        example.command.startsWith("harness queue release-checks "),
        example.command,
      ).toBe(true);
      expect(example.shows.trim(), example.command).not.toBe("");
    }
  });

  it("names exit code 1 alone, and says it applies in this build", () => {
    expect(releaseChecksHelp.exits.map((exit) => exit.code)).toEqual([1]);
    expect(releaseChecksHelp.exits[0]?.meaning).toContain(
      "always in this build",
    );
  });

  it("points at the release flow by its title, with a link", () => {
    expect(releaseChecksHelp.purpose).toContain(
      "[Land a release pull request through the judge gates](https://github.com/corekraft/kore/issues/3837)",
    );
  });
});
