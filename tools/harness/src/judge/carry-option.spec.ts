import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./self-change-flag.js";
import { carryOf, carryOption } from "./carry-option.js";

vi.mock("./self-change-flag.js", () => ({ localFlagOn: vi.fn() }));

const FS = {} as FileSystem;
const ROOT = "/repo";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("carryOption names the base branch the carry compares with", () => {
  it("carries against the PR's base branch while the flag is on", () => {
    expect(carryOption({ baseRefName: "main" }, true)).toEqual({
      base: "main",
      carryOn: true,
    });
  });

  it("names no base branch when the view has none, so no carry reaches git", () => {
    expect(carryOption({}, true)).toEqual({ base: "", carryOn: true });
  });
});

describe("carryOf reads the verdict-carry flag from the local overlay", () => {
  it("is on when the local overlay sets verdict-carry on", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    expect(await carryOf(FS, ROOT, { baseRefName: "main" })).toEqual({
      base: "main",
      carryOn: true,
    });
    expect(localFlagOn).toHaveBeenCalledWith(FS, ROOT, "verdict-carry");
  });

  it("is off, and keeps the base branch name, while the flag is off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    expect(await carryOf(FS, ROOT, { baseRefName: "main" })).toEqual({
      base: "main",
      carryOn: false,
    });
  });
});
