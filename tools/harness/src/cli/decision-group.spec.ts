import { describe, expect, it, vi } from "vitest";
import { decisionCommands } from "./decision-commands.js";
import * as help from "./decision-help.js";

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  decisionFlagOn: vi.fn(),
  makeDecision: vi.fn(),
}));
vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  IdeaRepository: vi.fn(),
  issueTarget: vi.fn(),
  numberedIssue: vi.fn(),
}));
vi.mock("./ledger-commands.js");

// `decision route` is removed (plan 16 step 6, #1787). A pane's question goes to the owner with
// `decision ask`, and the advisor's decision is recorded with `decision make`; neither names route.
describe("the decision group without route", () => {
  it("registers no route command", () => {
    expect(decisionCommands["route"]).toBeUndefined();
  });

  it("names no decision route in the help of the commands that remain", () => {
    const make = decisionCommands["make"]?.help;
    expect(make?.whenNot).not.toContain("decision route");
    expect(make?.seeAlso ?? []).not.toContain("decision route");
    expect(help.askHelp.seeAlso ?? []).not.toContain("decision route");
  });
});

// A reserved question is put to the owner with `decision ask`, which takes --idea or --issue. The whenNot of
// `decision make` must give both routes.
describe("the decision make whenNot names both owner routes", () => {
  it("names decision ask --idea for an idea, and decision ask --issue for a plain ticket", () => {
    const whenNot = decisionCommands["make"]?.help?.whenNot ?? "";
    expect(whenNot).toContain("decision ask --idea");
    expect(whenNot).toContain("decision ask --issue");
  });

  it("does not say decision ask takes only --idea", () => {
    const whenNot = decisionCommands["make"]?.help?.whenNot ?? "";
    expect(whenNot).not.toContain("takes only --idea");
  });
});
