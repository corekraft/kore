import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./self-change-flag.js";
import { STAGED_RELEASE_FLAG, stagedReleaseOn } from "./staged-release-flag.js";

vi.mock("./self-change-flag.js", () => ({ localFlagOn: vi.fn() }));

const fs = {} as FileSystem;

describe("stagedReleaseOn reads the judge-staged-release flag", () => {
  it("names the judge-staged-release flag", () => {
    expect(STAGED_RELEASE_FLAG).toBe("judge-staged-release");
  });

  it("reads the flag from the local overlay of the main checkout", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    expect(await stagedReleaseOn(fs, "/main")).toBe(true);
    expect(localFlagOn).toHaveBeenCalledWith(
      fs,
      "/main",
      "judge-staged-release",
    );
  });

  it("reports off when the flag is off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    expect(await stagedReleaseOn(fs, "/main")).toBe(false);
  });

  it("reports off, and reads nothing, when the main checkout is not known", async () => {
    vi.mocked(localFlagOn).mockClear();
    expect(await stagedReleaseOn(fs, undefined)).toBe(false);
    expect(localFlagOn).not.toHaveBeenCalled();
  });
});
