import { beforeEach, describe, expect, it, vi } from "vitest";
import { trailOf } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { ownerLoginFor } from "./judge-owner.js";
import { trailFor } from "./judge-verdict.js";

vi.mock("../judge/index.js", () => ({ trailOf: vi.fn() }));
vi.mock("./judge-owner.js", () => ({ ownerLoginFor: vi.fn() }));
vi.mock("./judge-carry-output.js", () => ({
  carryLines: vi.fn(),
  carryJson: vi.fn(),
}));

const context = { deps: {} } as unknown as CommandContext;
const TARGET = {
  root: "/repo",
  repo: "corekraft/kore",
  pr: 42,
  rerun: "harness judge merge 42",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(ownerLoginFor).mockResolvedValue("junners");
  vi.mocked(trailOf).mockResolvedValue({ approvals: [], sendBacks: [] });
});

describe("trailFor", () => {
  it("reads the PR's trail with the owner of its repository and the rerun command", async () => {
    await trailFor(context, TARGET);

    expect(ownerLoginFor).toHaveBeenCalledWith(context, "corekraft/kore");
    expect(trailOf).toHaveBeenCalledWith(context, {
      root: "/repo",
      repo: "corekraft/kore",
      pr: 42,
      owner: "junners",
      rerun: "harness judge merge 42",
    });
  });

  it("returns the trail that trailOf read", async () => {
    const trail = {
      approvals: [],
      sendBacks: [],
      carries: [],
    };
    vi.mocked(trailOf).mockResolvedValue(trail);

    expect(await trailFor(context, TARGET)).toBe(trail);
  });
});
