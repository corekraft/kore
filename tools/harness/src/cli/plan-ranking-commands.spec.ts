import { describe, expect, it, vi } from "vitest";

// The ranking commands table is a map only: it names the ask and the record under their command words. Both command
// modules are mocked, so this spec loads neither of them (ADR 0098).
const fakes = vi.hoisted(() => ({
  ask: { name: "ranking-ask" },
  record: { name: "ranking-record" },
}));

vi.mock("./plan-ranking-ask.js", () => ({ rankingAskCommand: fakes.ask }));
vi.mock("./plan-ranking-record.js", () => ({
  rankingRecordCommand: fakes.record,
}));

import { rankingCommands } from "./plan-ranking-commands.js";

describe("the ranking commands table", () => {
  it("names the ask and the record each under its own command word", () => {
    expect(rankingCommands).toEqual({
      "ranking-ask": fakes.ask,
      "ranking-record": fakes.record,
    });
  });
});
