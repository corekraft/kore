import { describe, expect, it, vi } from "vitest";
import { pageLabelOf, pageLinkOf, pageWarning } from "./page-gate.js";

vi.mock("./page-publish.js", () => ({
  PAGES_BASE: "https://pages.example.com/decisions",
}));

const COMMAND = "decision inbox";

describe("the warning for a decision page that is not current", () => {
  it("says nothing when the page is current", () => {
    expect(pageWarning(3459, { state: "current" }, COMMAND)).toBeUndefined();
  });

  it("names the issue, the state and harness decision page publish when the page is missing", () => {
    const warning = pageWarning(3459, { state: "missing" }, COMMAND);
    expect(warning).toContain("#3459");
    expect(warning).toContain("missing");
    expect(warning).toContain("harness decision page publish");
  });

  it("names the stale state when the question changed after the page", () => {
    expect(pageWarning(3459, { state: "stale" }, COMMAND)).toContain("stale");
  });

  it("gives the cause, once, when the state is unknown, so the read's failure is visible", () => {
    const warning = pageWarning(
      3459,
      { state: "unknown", cause: "gh could not read owner-pages." },
      COMMAND,
    );
    expect(warning).toContain("unknown");
    expect(warning).toContain("gh could not read owner-pages");
    expect(warning).not.toContain("owner-pages..");
  });

  it("is never current for an unknown state, so an unreadable page is not waved through", () => {
    const warning = pageWarning(
      3459,
      { state: "unknown", cause: "nope" },
      COMMAND,
    );
    expect(warning).toBeDefined();
  });
});

describe("the link to a decision page", () => {
  it("points at the issue's page under the pages base", () => {
    expect(pageLinkOf(3459)).toBe(
      "https://pages.example.com/decisions/3459.html",
    );
  });
});

describe("the label of the ledger event", () => {
  it("names the state and the command that found it", () => {
    expect(pageLabelOf({ state: "stale" }, COMMAND)).toBe(
      "stale decision inbox",
    );
  });
});
