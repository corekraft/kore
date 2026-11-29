import { describe, expect, it, vi } from "vitest";

const fakes = vi.hoisted(() => ({
  planActive: { name: "active" },
  planTick: { name: "tick" },
  planNext: { name: "next" },
  lanesCommands: { sync: { name: "sync" } },
}));

vi.mock("../plan/index.js", () => ({
  planActive: fakes.planActive,
  planTick: fakes.planTick,
  planNext: fakes.planNext,
}));
vi.mock("./lanes-commands.js", () => ({ lanesCommands: fakes.lanesCommands }));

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

  it("names exactly the two planning domains", () => {
    expect(Object.keys(planning).sort()).toEqual(["lanes", "plan"]);
  });
});
