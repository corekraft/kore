import { describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import { loopSelfChangeOn } from "./self-change-flag.js";

vi.mock("../flag/index.js");

const fs = {} as Parameters<typeof loopSelfChangeOn>[0];

function overlay(features: Record<string, boolean>) {
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockResolvedValue({ features } as never);
}

describe("the loop-self-change flag", () => {
  it("is on only when the local overlay sets it true", async () => {
    overlay({ "loop-self-change": true });
    expect(await loopSelfChangeOn(fs, "/main")).toBe(true);
  });

  it("is off when the local overlay does not set it", async () => {
    overlay({});
    expect(await loopSelfChangeOn(fs, "/main")).toBe(false);
  });

  it("is off when there is no local environment", async () => {
    vi.mocked(environments).mockResolvedValue([]);
    expect(await loopSelfChangeOn(fs, "/main")).toBe(false);
  });
});
