import { describe, expect, it } from "vitest";
import { releaseChecksHelp } from "./queue-release-checks-help.js";

describe("the release checks help record", () => {
  it("names each refusal that gates the close, and says it closes then reopens the pull request and reads it again", () => {
    for (const gate of [
      "judge-release-proof",
      "release content proof",
      "check, scan and integration",
      "no release run on main is active",
      "GITHUB_TOKEN",
      "closes the pull request, reopens it, and reads it again",
      "a head that moved",
    ]) {
      expect(releaseChecksHelp.purpose, gate).toContain(gate);
    }
  });

  it("is the fallback for the job release-checks of the release workflow, and says when to use it", () => {
    expect(releaseChecksHelp.purpose).toContain("the fallback");
    expect(releaseChecksHelp.when).toContain("As the fallback");
    expect(releaseChecksHelp.when).toContain(
      "the job release-checks of the release workflow did not start those checks",
    );
  });

  it("applies to a release-please pull request that has passed the release proof and has no checks yet", () => {
    expect(releaseChecksHelp.when).toContain("release-please--branches--main");
    expect(releaseChecksHelp.when).toContain(
      "has passed harness judge release-proof",
    );
    expect(releaseChecksHelp.when).toContain("has no checks on its head yet");
  });

  it("never merges, never passes --admin, and never changes a workflow, a ruleset or a charter", () => {
    expect(releaseChecksHelp.whenNot).toContain("never merges");
    expect(releaseChecksHelp.whenNot).toContain("--admin");
    expect(releaseChecksHelp.whenNot).toContain(
      "a workflow, a ruleset or a charter",
    );
  });

  it("mutates the pull request only after every refusal passes, with examples that run the command and exits 0 or 1", () => {
    expect(releaseChecksHelp.effects.kind).toBe("mutates");
    expect(releaseChecksHelp.effects.detail).toContain("closes and reopens");
    for (const example of releaseChecksHelp.examples) {
      expect(example.command.startsWith("harness queue release-checks ")).toBe(
        true,
      );
    }
    expect(releaseChecksHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
  });
});
