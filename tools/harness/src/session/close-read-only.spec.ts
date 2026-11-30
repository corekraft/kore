import { describe, expect, it, vi } from "vitest";
import type { Terminal } from "../terminal/index.js";
import { endedItsTurn, writesNoFile } from "./close-read-only.js";

// The role lists are the one registry (roles/guard-roles.ts); the barrel is mocked to these fixtures.
vi.mock("../roles/index.js", () => ({
  READ_ONLY_ROLES: [
    "principles-review",
    "advisor",
    "reader",
    "researcher",
    "challenger",
  ],
  REPORTING_ROLES: ["judge"],
}));

const PANE: Terminal = {
  id: "t7",
  state: "live",
  labels: {},
  cwd: "/main",
};

describe("writesNoFile names every role that reads and reports, and no role that writes", () => {
  it.each([
    "judge",
    "principles-review",
    "advisor",
    "reader",
    "researcher",
    "challenger",
  ])("names %s as a role that writes no file", (role) => {
    expect(writesNoFile(role)).toBe(true);
  });

  it("names the writer as a role that writes files, so its gate stays", () => {
    expect(writesNoFile("writer")).toBe(false);
  });

  it("names a role the guard does not know as one that may write, so its gate stays", () => {
    expect(writesNoFile("fixer")).toBe(false);
  });
});

describe("endedItsTurn accepts a pane only when a non-writing role's terminal reports done", () => {
  it("accepts a judge pane whose terminal reports done", () => {
    expect(endedItsTurn({ role: "judge" }, { ...PANE, status: "done" })).toBe(
      true,
    );
  });

  it("refuses a judge pane whose terminal is still working", () => {
    expect(
      endedItsTurn({ role: "judge" }, { ...PANE, status: "working" }),
    ).toBe(false);
  });

  it("refuses a judge pane whose terminal reports no status", () => {
    expect(endedItsTurn({ role: "judge" }, PANE)).toBe(false);
  });

  it("refuses a writer pane that reports done, since a writer's result must be recorded", () => {
    expect(endedItsTurn({ role: "writer" }, { ...PANE, status: "done" })).toBe(
      false,
    );
  });

  it("refuses a done pane of a role the guard does not know", () => {
    expect(endedItsTurn({ role: "fixer" }, { ...PANE, status: "done" })).toBe(
      false,
    );
  });
});
