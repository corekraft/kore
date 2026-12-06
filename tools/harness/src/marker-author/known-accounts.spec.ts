import { describe, expect, it } from "vitest";
import { KNOWN_APP_LOGINS, MARKER_AUTHORS_HELP } from "./known-accounts.js";

describe("KNOWN_APP_LOGINS", () => {
  it("names exactly the four kore app accounts, each with its [bot] suffix", () => {
    expect([...KNOWN_APP_LOGINS].sort()).toEqual([
      "kore-judge[bot]",
      "kore-orchestrator[bot]",
      "kore-reviewer[bot]",
      "kore-writer[bot]",
    ]);
  });

  it("holds no login twice", () => {
    expect(new Set(KNOWN_APP_LOGINS).size).toBe(KNOWN_APP_LOGINS.length);
  });
});

describe("MARKER_AUTHORS_HELP", () => {
  it("names the flag it describes and the ADR that holds it off by default", () => {
    expect(MARKER_AUTHORS_HELP).toContain("marker-known-authors");
    expect(MARKER_AUTHORS_HELP).toContain("ADR 0220");
    expect(MARKER_AUTHORS_HELP).toContain("off by default");
  });

  it("says a marker counts from the owner login as a user and from a kore app account as a bot", () => {
    expect(MARKER_AUTHORS_HELP).toContain("ownerLogin");
    expect(MARKER_AUTHORS_HELP).toContain(".claude/harness.json");
    expect(MARKER_AUTHORS_HELP).toContain("as a user");
    expect(MARKER_AUTHORS_HELP).toContain("as a bot");
  });

  it("says the command refuses when no owner login is set or an author cannot be read", () => {
    expect(MARKER_AUTHORS_HELP).toContain("refuses");
    expect(MARKER_AUTHORS_HELP).toContain("no ownerLogin is set");
    expect(MARKER_AUTHORS_HELP).toContain("author cannot be read");
  });
});
