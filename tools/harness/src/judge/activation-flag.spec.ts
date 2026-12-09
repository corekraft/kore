import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { ACTIVATION_FLAG, activationOn } from "./activation-flag.js";
import { localFlagOn } from "./self-change-flag.js";

vi.mock("./self-change-flag.js", () => ({ localFlagOn: vi.fn() }));

const fs = {} as FileSystem;

describe("activationOn reads the judge-activation flag", () => {
  it("names the judge-activation flag", () => {
    expect(ACTIVATION_FLAG).toBe("judge-activation");
  });

  it("reads the flag from the local overlay of the main checkout", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    expect(await activationOn(fs, "/main")).toBe(true);
    expect(localFlagOn).toHaveBeenCalledWith(fs, "/main", "judge-activation");
  });

  it("reports off when the flag is off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    expect(await activationOn(fs, "/main")).toBe(false);
  });

  it("reports off, and reads nothing, when the main checkout is not known", async () => {
    vi.mocked(localFlagOn).mockClear();
    expect(await activationOn(fs, undefined)).toBe(false);
    expect(localFlagOn).not.toHaveBeenCalled();
  });
});
