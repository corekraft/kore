import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./guard-local-flag.js";
import { launchPromptExclusionOn } from "./retro-launch-prompt.js";

vi.mock("./guard-local-flag.js", () => ({ localFlagOn: vi.fn() }));

const FS = {} as FileSystem;

beforeEach(() => {
  vi.mocked(localFlagOn).mockResolvedValue(false);
});

describe("launch-prompt exclusion flag", () => {
  it("reads retro-launch-prompt-exclusion from the local overlay of the repository", async () => {
    await launchPromptExclusionOn(FS, "/repo");
    expect(vi.mocked(localFlagOn)).toHaveBeenCalledWith(
      FS,
      "/repo",
      "retro-launch-prompt-exclusion",
    );
  });

  it("returns the value the local overlay gives the flag", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    expect(await launchPromptExclusionOn(FS, "/repo")).toBe(true);
  });
});
