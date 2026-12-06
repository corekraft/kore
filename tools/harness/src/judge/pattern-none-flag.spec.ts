import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { PATTERN_NONE_FLAG, patternNoneOn } from "./pattern-none-flag.js";
import { localFlagOn } from "./self-change-flag.js";

vi.mock("./self-change-flag.js", () => ({ localFlagOn: vi.fn() }));

const fs = {} as FileSystem;

describe("patternNoneOn reads the judge-pattern-none flag", () => {
  it("names the judge-pattern-none flag", () => {
    expect(PATTERN_NONE_FLAG).toBe("judge-pattern-none");
  });

  it("reads the flag from the local overlay of the main checkout", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    expect(await patternNoneOn(fs, "/main")).toBe(true);
    expect(localFlagOn).toHaveBeenCalledWith(fs, "/main", "judge-pattern-none");
  });

  it("reports off when the flag is off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    expect(await patternNoneOn(fs, "/main")).toBe(false);
  });

  it("reports off, and reads nothing, when the main checkout is not known", async () => {
    vi.mocked(localFlagOn).mockClear();
    expect(await patternNoneOn(fs, undefined)).toBe(false);
    expect(localFlagOn).not.toHaveBeenCalled();
  });
});
