import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { MAIN_GROUP_RUN_FLAG, mainGroupRunOn } from "./flag.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const fs = {} as FileSystem;

beforeEach(() => {
  vi.resetAllMocks();
});

describe("mainGroupRunOn", () => {
  it("names the main-group-run flag", () => {
    expect(MAIN_GROUP_RUN_FLAG).toBe("main-group-run");
  });

  it("is off when there is no local overlay, and reads no overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);

    expect(await mainGroupRunOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("is off when the local overlay does not name the flag at all", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue({
      name: "local",
      features: {},
    } as never);

    expect(await mainGroupRunOn(fs, "/repo")).toBe(false);
    expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
  });

  it.each([
    [true, true],
    [false, false],
  ])(
    "is what the local overlay says about main-group-run when it sets it to %s",
    async (set, expected) => {
      vi.mocked(environments).mockResolvedValue(["local"]);
      vi.mocked(readOverlay).mockResolvedValue({
        name: "local",
        features: { [MAIN_GROUP_RUN_FLAG]: set },
      } as never);

      expect(await mainGroupRunOn(fs, "/repo")).toBe(expected);
    },
  );
});
