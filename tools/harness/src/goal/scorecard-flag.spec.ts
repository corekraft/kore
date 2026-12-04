import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { loopScorecardOn } from "./scorecard-flag.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const on = () => loopScorecardOn({} as FileSystem, "/repo");

const overlay = (features: Record<string, boolean>) =>
  vi
    .mocked(readOverlay)
    .mockResolvedValue({ features } as unknown as Awaited<
      ReturnType<typeof readOverlay>
    >);

describe("the loop-scorecard flag", () => {
  beforeEach(() => {
    vi.mocked(environments).mockResolvedValue(["local"]);
  });

  it("is on only when the local overlay sets it true", async () => {
    overlay({ "loop-scorecard": true });
    expect(await on()).toBe(true);
    overlay({ "loop-scorecard": false });
    expect(await on()).toBe(false);
    overlay({});
    expect(await on()).toBe(false);
  });

  it("is off when there is no local environment", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);
    overlay({ "loop-scorecard": true });
    expect(await on()).toBe(false);
  });
});
