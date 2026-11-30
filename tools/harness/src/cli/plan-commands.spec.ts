import { describe, expect, it, vi } from "vitest";

// The plan domain's extra commands are a plain spread of the ranking's two and the resume, so this spec checks only the
// keys and that each one is the command its module exports. Both command modules are faked (ADR 0098).

const fakes = vi.hoisted(() => ({
  rankingAsk: { name: "ranking-ask" },
  rankingRecord: { name: "ranking-record" },
  resume: { name: "resume" },
}));

vi.mock("./plan-ranking-commands.js", () => ({
  rankingCommands: {
    "ranking-ask": fakes.rankingAsk,
    "ranking-record": fakes.rankingRecord,
  },
}));
vi.mock("./plan-resume.js", () => ({ resumeCommand: fakes.resume }));

import { planCommands } from "./plan-commands.js";

describe("the plan domain's extra commands", () => {
  it("names exactly the ranking's two commands and resume, so `harness plan resume` resolves", () => {
    expect(Object.keys(planCommands).sort()).toEqual([
      "ranking-ask",
      "ranking-record",
      "resume",
    ]);
  });

  it("routes resume to the resume command, and each ranking name to its own command", () => {
    expect(planCommands["resume"]).toBe(fakes.resume);
    expect(planCommands["ranking-ask"]).toBe(fakes.rankingAsk);
    expect(planCommands["ranking-record"]).toBe(fakes.rankingRecord);
  });
});
