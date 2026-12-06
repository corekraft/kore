import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay, type Overlay } from "../flag/index.js";
import { CHARTER_GUARD_FLAG, charterGuardOn } from "./charter-flag.js";
import { fakeDeps } from "./precheck-support.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const { fs } = fakeDeps({ run: vi.fn() });

const overlay = (features: Record<string, boolean>): Overlay => ({
  environment: "local",
  path: "infra/environments/local/environment.yaml",
  text: "",
  features,
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe("charterGuardOn", () => {
  it("names the loop-merge-charter-guard flag", () => {
    expect(CHARTER_GUARD_FLAG).toBe("loop-merge-charter-guard");
  });

  it("is off when there is no local overlay, and reads no overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);

    expect(await charterGuardOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it.each([
    [true, true],
    [false, false],
  ])(
    "is what the local overlay says about loop-merge-charter-guard when it sets it to %s",
    async (set, expected) => {
      vi.mocked(environments).mockResolvedValue(["local"]);
      vi.mocked(readOverlay).mockResolvedValue(
        overlay({ [CHARTER_GUARD_FLAG]: set }),
      );

      expect(await charterGuardOn(fs, "/repo")).toBe(expected);
      expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
    },
  );

  it("is off when the local overlay does not name the flag at all", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlay({}));

    expect(await charterGuardOn(fs, "/repo")).toBe(false);
  });
});
