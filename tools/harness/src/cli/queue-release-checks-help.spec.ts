import { describe, expect, it } from "vitest";
import { releaseChecksHelp } from "./queue-release-checks-help.js";

describe("the release checks help record", () => {
  it("names each refusal that gates the close, and says this build closes nothing", () => {
    for (const gate of [
      "judge-release-proof",
      "release content proof",
      "check, scan and integration",
      "no release run on main is active",
      "GITHUB_TOKEN",
      "This build does not close or reopen the pull request yet",
    ]) {
      expect(releaseChecksHelp.purpose, gate).toContain(gate);
    }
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

  it("is read-only and writes nothing, with examples that run the command and exit code 1 alone", () => {
    expect(releaseChecksHelp.effects.kind).toBe("read-only");
    expect(releaseChecksHelp.effects.detail).toContain("writes nothing");
    for (const example of releaseChecksHelp.examples) {
      expect(example.command.startsWith("harness queue release-checks ")).toBe(
        true,
      );
    }
    expect(releaseChecksHelp.exits.map((exit) => exit.code)).toEqual([1]);
  });
});
