import { describe, expect, it, vi } from "vitest";
import * as barrel from "./index.js";
import { countCanaryMinutes } from "./counters.js";

vi.mock("./counters.js", () => ({ countCanaryMinutes: vi.fn() }));

describe("the canary barrel", () => {
  it("exposes the minute counter and no file's internals", () => {
    expect(Object.keys(barrel).sort()).toEqual(["countCanaryMinutes"]);
  });

  it("forwards the counter from the counters module itself", () => {
    expect(barrel.countCanaryMinutes).toBe(countCanaryMinutes);
  });
});
