import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { lightPathFlagOn } from "./light-path-flag.js";
import { localFlagOn } from "./local-flag.js";

vi.mock("./local-flag.js");

const FS = {} as FileSystem;

describe("lightPathFlagOn", () => {
  it("reads the light-path flag from the local overlay and answers what it says", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    await expect(lightPathFlagOn(FS, "/repo")).resolves.toBe(true);
    expect(localFlagOn).toHaveBeenCalledWith(FS, "/repo", "light-path");
  });
});
