import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay, type Overlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  BRIEF_FILE_FLAG,
  briefFileOn,
  KERNEL_REBOOT_FLAG,
  kernelRebootOn,
} from "./panes-flag.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const fs = {} as FileSystem;

const overlay = (features: Record<string, boolean>): Overlay => ({
  environment: "vps",
  path: "infra/environments/vps/environment.yaml",
  text: "",
  features,
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe("kernelRebootOn", () => {
  it("names the kernel-reboot-in-window flag", () => {
    expect(KERNEL_REBOOT_FLAG).toBe("kernel-reboot-in-window");
  });

  it("is off when there is no vps overlay, and reads no overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);

    expect(await kernelRebootOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it.each([
    [true, true],
    [false, false],
  ])(
    "is what the vps overlay says about the flag when it sets it to %s",
    async (set, expected) => {
      vi.mocked(environments).mockResolvedValue(["vps"]);
      vi.mocked(readOverlay).mockResolvedValue(
        overlay({ [KERNEL_REBOOT_FLAG]: set }),
      );

      expect(await kernelRebootOn(fs, "/repo")).toBe(expected);
      expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "vps");
    },
  );

  it("is off when the vps overlay does not name the flag at all", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);
    vi.mocked(readOverlay).mockResolvedValue(overlay({}));

    expect(await kernelRebootOn(fs, "/repo")).toBe(false);
  });
});

describe("briefFileOn reads the panes-stop-brief-file flag from the local overlay", () => {
  it("is off when there is no local overlay, and reads no overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);

    expect(await briefFileOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it.each([
    [true, true],
    [false, false],
  ])(
    "is what the local overlay says when it sets the flag to %s",
    async (set, expected) => {
      vi.mocked(environments).mockResolvedValue(["local"]);
      vi.mocked(readOverlay).mockResolvedValue(
        overlay({ [BRIEF_FILE_FLAG]: set }),
      );

      expect(await briefFileOn(fs, "/repo")).toBe(expected);
      expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
    },
  );
});
