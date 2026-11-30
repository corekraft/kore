import { describe, expect, it, vi } from "vitest";

const fakes = vi.hoisted(() => ({
  planActive: { name: "active" },
  planTick: { name: "tick" },
  planNext: { name: "next" },
  graphCheck: { name: "graph-check" },
  rankingAsk: { name: "ranking-ask" },
  rankingRecord: { name: "ranking-record" },
  resume: { name: "resume" },
  lanesCommands: { sync: { name: "sync" } },
  capabilityCommands: { status: { name: "status" } },
  proofRehearse: { name: "rehearse" },
  proofSlots: { name: "slots" },
}));

vi.mock("../plan/index.js", () => ({
  planActive: fakes.planActive,
  planTick: fakes.planTick,
  planNext: fakes.planNext,
}));
vi.mock("./lanes-commands.js", () => ({ lanesCommands: fakes.lanesCommands }));
vi.mock("./plan-graph-check.js", () => ({
  graphCheckCommand: fakes.graphCheck,
}));
vi.mock("./plan-ranking-commands.js", () => ({
  rankingCommands: {
    "ranking-ask": fakes.rankingAsk,
    "ranking-record": fakes.rankingRecord,
  },
}));
vi.mock("./plan-resume.js", () => ({ resumeCommand: fakes.resume }));
vi.mock("./capability-commands.js", () => ({
  capabilityCommands: fakes.capabilityCommands,
}));
vi.mock("./proof-rehearse-command.js", () => ({
  proofRehearseCommand: fakes.proofRehearse,
}));
vi.mock("./proof-slots-command.js", () => ({
  proofSlotsCommand: fakes.proofSlots,
}));

import { planning } from "./planning.js";

describe("the planning domains", () => {
  it("routes plan to its active, tick, next, graph-check, ranking and resume commands", () => {
    expect(planning.plan).toEqual({
      active: fakes.planActive,
      tick: fakes.planTick,
      next: fakes.planNext,
      "graph-check": fakes.graphCheck,
      "ranking-ask": fakes.rankingAsk,
      "ranking-record": fakes.rankingRecord,
      resume: fakes.resume,
    });
  });

  it("routes lanes to the lanes domain's commands, so `harness lanes sync` resolves", () => {
    expect(planning.lanes).toBe(fakes.lanesCommands);
  });

  it("routes capability to the capability domain's status command, so `harness capability status` resolves", () => {
    expect(planning.capability).toBe(fakes.capabilityCommands);
  });

  it("names exactly the five planning domains, the proof rehearsal and slots among them", () => {
    expect(Object.keys(planning).sort()).toEqual([
      "capability",
      "lanes",
      "plan",
      "products",
      "proof",
    ]);
    expect(planning.proof).toEqual({
      rehearse: fakes.proofRehearse,
      slots: fakes.proofSlots,
    });
  });
});
