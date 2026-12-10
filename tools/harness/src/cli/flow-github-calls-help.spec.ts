import { describe, expect, it } from "vitest";
import { githubCallsHelp } from "./flow-github-calls-help.js";

describe("flow github-calls help", () => {
  it("names each flag the command takes, with its default", () => {
    expect(Object.keys(githubCallsHelp.flags ?? {})).toEqual([
      "since",
      "until",
      "ledger",
    ]);
    expect(githubCallsHelp.flags?.["since"]).toContain(
      "24 hours before --until",
    );
    expect(githubCallsHelp.flags?.["until"]).toContain("Default: now");
  });

  it("gives the exit codes it can return: 0 printed, 1 no ledger, 2 a bad window", () => {
    expect(githubCallsHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
  });

  it("is read-only, and says so", () => {
    expect(githubCallsHelp.effects.kind).toBe("read-only");
    expect(githubCallsHelp.effects.detail).toContain("writes nothing");
  });

  it("says what it does not count: the harness runner's requests and the rate limit", () => {
    expect(githubCallsHelp.purpose).toContain("harness runner");
    expect(githubCallsHelp.purpose).toContain("rate limit");
  });

  it("says a call with no agent, or from an agent that linked no merged pull request, is unattributed", () => {
    expect(githubCallsHelp.purpose).toContain("a session with no agent");
    expect(githubCallsHelp.purpose).toContain("linked no merged pull request");
    expect(githubCallsHelp.purpose).toContain("unattributed");
  });

  it("gives a worked example for the default window and one for a bounded window", () => {
    expect(githubCallsHelp.examples.map((example) => example.command)).toEqual([
      "harness flow github-calls",
      "harness flow github-calls --since 2026-12-09T00:00:00Z --until 2026-12-10T00:00:00Z --json",
    ]);
  });
});
