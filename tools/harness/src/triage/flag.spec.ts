import { describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { TRIAGE_FLAG, loopTriageOn } from "./flag.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const fs = {} as FileSystem;

const overlay = (features: Record<string, boolean>) =>
  vi
    .mocked(readOverlay)
    .mockResolvedValue({ features } as unknown as Awaited<
      ReturnType<typeof readOverlay>
    >);

describe("the loop-triage flag", () => {
  it.each([
    [{ [TRIAGE_FLAG]: true }, true],
    [{ [TRIAGE_FLAG]: false }, false],
    [{}, false],
  ])("reads %j in the local overlay as %s", async (features, on) => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    overlay(features as Record<string, boolean>);

    expect(await loopTriageOn(fs, "/repo")).toBe(on);
    expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
  });

  it("is off with no local environment", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);

    expect(await loopTriageOn(fs, "/repo")).toBe(false);
  });
});
