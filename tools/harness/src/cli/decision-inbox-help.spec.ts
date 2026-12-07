import { describe, expect, it } from "vitest";
import { decisionInboxHelp } from "./decision-inbox-help.js";

describe("the decision inbox help record", () => {
  it("names the money screen that the no-default and doubt flags keep with the owner", () => {
    expect(decisionInboxHelp.purpose).toMatch(
      /money screen \(decision\/money-screen\.ts\)/,
    );
    expect(decisionInboxHelp.purpose).toMatch(/one-way/);
  });

  it("names the counter-argument the listing keeps with the owner, and says the default-path flag does not change it", () => {
    expect(decisionInboxHelp.purpose).toMatch(
      /counter-argument of a counted challenger verdict that names money/,
    );
    expect(decisionInboxHelp.purpose).toMatch(
      /decision-default-money-screen flag acts in decision default only/,
    );
  });

  it("states its purpose, when and whenNot as text", () => {
    expect(decisionInboxHelp.purpose.trim()).not.toBe("");
    expect(decisionInboxHelp.when.trim()).not.toBe("");
    expect(decisionInboxHelp.whenNot.trim()).not.toBe("");
  });

  it("says it edits the owner-items issue's body only and posts no comment, so it sends no notification", () => {
    expect(decisionInboxHelp.purpose).toMatch(/posts no comment/);
    expect(decisionInboxHelp.purpose).toMatch(/no notification/);
    expect(decisionInboxHelp.effects.kind).toBe("mutates");
    expect(decisionInboxHelp.effects.detail).toMatch(/posts no comment/);
  });

  it("describes --dry-run as rendering both blocks and writing nothing", () => {
    expect(decisionInboxHelp.flags["dry-run"]).toMatch(/writes nothing/);
  });

  it("gives examples that start with harness decision inbox and say what they show", () => {
    expect(decisionInboxHelp.examples.length).toBeGreaterThan(0);
    for (const example of decisionInboxHelp.examples) {
      expect(example.command.startsWith("harness decision inbox")).toBe(true);
      expect(example.shows.trim()).not.toBe("");
    }
  });

  it("names exit 0 for a written or dry-run inbox and exit 1 for a refusal", () => {
    expect(decisionInboxHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
    expect(decisionInboxHelp.exits[1]?.meaning).toMatch(/with nothing written/);
  });

  it("names a malformed local overlay's decision-two-way-check flag among its exit 1 refusals", () => {
    expect(decisionInboxHelp.exits[1]?.meaning).toMatch(
      /decision-two-way-check flag is malformed/,
    );
  });

  it("says the re-check is flag-gated, holds a stale brief rather than listing it, and names the refresh command", () => {
    expect(decisionInboxHelp.purpose).toMatch(
      /decision-inbox-recheck flag on \(off by default\)/,
    );
    expect(decisionInboxHelp.purpose).toMatch(/held back from the list/);
    expect(decisionInboxHelp.purpose).toMatch(
      /harness plan resume write --issue <n>/,
    );
  });

  it("names the re-check flag and a Resume state that cannot be read among its exit 1 refusals", () => {
    expect(decisionInboxHelp.exits[1]?.meaning).toMatch(
      /decision-inbox-recheck flag is malformed/,
    );
    expect(decisionInboxHelp.exits[1]?.meaning).toMatch(
      /Resume state cannot be read/,
    );
  });

  it("does not say a tick runs it, since no tick calls the command yet", () => {
    expect(decisionInboxHelp.when).not.toMatch(/tick/);
  });
});

describe("the decision inbox help names the money-only keep rule", () => {
  it("says what the owner keeps with decision-keep-money-only on", () => {
    expect(decisionInboxHelp.purpose).toContain(
      "only for a hard limit, a secret path, the external-and-spend words, a charter file or the money screen",
    );
  });
});
