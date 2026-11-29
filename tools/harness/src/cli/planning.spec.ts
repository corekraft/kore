import { describe, expect, it, vi } from "vitest";

const fakes = vi.hoisted(() => ({
  planActive: { name: "active" },
  planTick: { name: "tick" },
  planNext: { name: "next" },
  graphCheck: { name: "graph-check" },
  lanesCommands: { sync: { name: "sync" } },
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

import { planning } from "./planning.js";

describe("the planning domains", () => {
  it("routes plan to its active, tick, next and graph-check commands", () => {
    expect(planning.plan).toEqual({
      active: fakes.planActive,
      tick: fakes.planTick,
      next: fakes.planNext,
      "graph-check": fakes.graphCheck,
    });
  });

  it("routes lanes to the lanes domain's commands, so `harness lanes sync` resolves", () => {
    expect(planning.lanes).toBe(fakes.lanesCommands);
  });

  it("names exactly the three planning domains", () => {
    expect(Object.keys(planning).sort()).toEqual(["lanes", "plan", "products"]);
  });
});
