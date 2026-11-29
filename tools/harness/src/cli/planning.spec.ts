import { describe, expect, it, vi } from "vitest";

const fakes = vi.hoisted(() => ({
  planActive: { name: "active" },
  planTick: { name: "tick" },
  planNext: { name: "next" },
  lanesCommands: { sync: { name: "sync" } },
  capabilityCommands: { status: { name: "status" } },
}));

vi.mock("../plan/index.js", () => ({
  planActive: fakes.planActive,
  planTick: fakes.planTick,
  planNext: fakes.planNext,
}));
vi.mock("./lanes-commands.js", () => ({ lanesCommands: fakes.lanesCommands }));
vi.mock("./capability-commands.js", () => ({
  capabilityCommands: fakes.capabilityCommands,
}));

import { planning } from "./planning.js";

describe("the planning domains", () => {
  it("routes plan to its active, tick and next commands", () => {
    expect(planning.plan).toEqual({
      active: fakes.planActive,
      tick: fakes.planTick,
      next: fakes.planNext,
    });
  });

  it("routes lanes to the lanes domain's commands, so `harness lanes sync` resolves", () => {
    expect(planning.lanes).toBe(fakes.lanesCommands);
  });

  it("routes capability to the capability domain's status command, so `harness capability status` resolves", () => {
    expect(planning.capability).toBe(fakes.capabilityCommands);
  });

  it("names exactly the three planning domains", () => {
    expect(Object.keys(planning).sort()).toEqual([
      "capability",
      "lanes",
      "plan",
    ]);
  });
});
