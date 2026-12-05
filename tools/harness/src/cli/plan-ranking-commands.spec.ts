import { describe, expect, it, vi } from "vitest";

const fakes = vi.hoisted(() => ({
  ask: { name: "ranking-ask" },
  record: { name: "ranking-record" },
}));

vi.mock("./plan-ranking-ask.js", () => ({
  authoredCommentsOf: vi.fn(() => Promise.resolve({ value: undefined })),
  rankingAskCommand: fakes.ask,
}));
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
