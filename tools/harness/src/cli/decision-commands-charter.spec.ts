import { describe, expect, it, vi } from "vitest";
import { decisionCommands } from "./decision-commands.js";

vi.mock("../decision/index.js");
vi.mock("../flag/index.js");
vi.mock("../idea/index.js");
vi.mock("./decision-schedule-commands.js", () => ({
  decisionScheduleCommands: {},
}));
vi.mock("./decision-owner-commands.js", () => ({ ownerCommands: {} }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));

describe("decision make's help under decision-charter-matcher", () => {
  it("says what refuses with the flag off and with it on", () => {
    expect(decisionCommands["make"]?.help?.whenNot).toContain(
      "With decision-charter-matcher off in the local overlay, the reserved list of ADR 0120 refuses it; with it on, the hard limits of ADR 0215 and secret paths do.",
    );
  });
});
