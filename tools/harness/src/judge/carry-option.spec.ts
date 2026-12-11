import { beforeEach, describe, expect, it, vi } from "vitest";
import { localFlagOn } from "./self-change-flag.js";
import { carryOf, type CarryDeps } from "./carry-option.js";

vi.mock("./self-change-flag.js", () => ({ localFlagOn: vi.fn() }));

const stderr = vi.fn();
const DEPS = { fs: {}, stderr } as unknown as CarryDeps;
const ROOT = "/repo";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("carryOf reads the verdict-carry flag and names the base branch", () => {
  it("carries against the PR's base branch while the flag is on", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    expect(await carryOf(DEPS, ROOT, { baseRefName: "main" })).toMatchObject({
      base: "main",
      carryOn: true,
    });
    expect(localFlagOn).toHaveBeenCalledWith(DEPS.fs, ROOT, "verdict-carry");
  });

  it("names no base branch when the view has none, so no carry reaches git", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    expect(await carryOf(DEPS, ROOT, {})).toMatchObject({
      base: "",
      carryOn: true,
    });
  });

  it("is off, and keeps the base branch name, while the flag is off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    expect(await carryOf(DEPS, ROOT, { baseRefName: "main" })).toMatchObject({
      base: "main",
      carryOn: false,
    });
  });

  it("prints a failed fetch's warning to stderr on its own line", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    (await carryOf(DEPS, ROOT, {})).warn?.("git could not fetch main");
    expect(stderr).toHaveBeenCalledWith("git could not fetch main\n");
  });
});
