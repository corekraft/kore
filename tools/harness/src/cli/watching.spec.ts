import { describe, expect, it } from "vitest";
import { canaryCommands } from "./canary-commands.js";
import { cockpitCommands } from "./cockpit-commands.js";
import { records } from "./records.js";
import { watching } from "./watching.js";

describe("watching reaches the cockpit and canary commands through the records domain", () => {
  it("serves the cockpit publish, uptime, lane-publish, factory-publish and watch commands under the cockpit domain", () => {
    expect(records.cockpit).toBe(cockpitCommands);
    expect(Object.keys(records.cockpit ?? {})).toEqual([
      "publish",
      "uptime",
      "lane-publish",
      "factory-publish",
      "watch",
    ]);
  });

  it("keeps the canary report reachable under its own domain after the move", () => {
    expect(records.canary).toBe(canaryCommands);
    expect(watching.canary).toBe(canaryCommands);
  });
});
