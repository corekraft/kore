import { describe, expect, it, vi } from "vitest";
import * as barrel from "./index.js";
import { canaryReport } from "./command.js";
import { countCanaryMinutes } from "./counters.js";

vi.mock("./command.js", () => ({ canaryReport: vi.fn() }));
vi.mock("./counters.js", () => ({ countCanaryMinutes: vi.fn() }));

describe("the canary barrel", () => {
  it("exposes the report and the minute counter and no file's internals", () => {
    expect(Object.keys(barrel).sort()).toEqual([
      "canaryReport",
      "countCanaryMinutes",
    ]);
  });

  it("forwards the counter from the counters module itself", () => {
    expect(barrel.countCanaryMinutes).toBe(countCanaryMinutes);
  });

  it("forwards the report from the command module itself", () => {
    expect(barrel.canaryReport).toBe(canaryReport);
  });
});
