import { describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "./overlay.js";
import { clearanceAccepted, nonprodClearanceAccepted } from "./clearance.js";
import { fakeFileSystem } from "./flag-support.js";

vi.mock("./overlay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./overlay.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const fs = fakeFileSystem();

describe("clearanceAccepted", () => {
  it("accepts a clearance of local proof whenever the repository has a local overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue({
      environment: "local",
      path: "infra/environments/local/environment.yaml",
      text: "",
      features: {},
    });
    expect(await clearanceAccepted(fs, "/repo")).toBe(true);
  });

  it("refuses a clearance without a local overlay, and never reads an overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);
    vi.mocked(readOverlay).mockClear();
    expect(await clearanceAccepted(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });
});

describe("nonprodClearanceAccepted", () => {
  it.each([
    ["on", true, true],
    ["off", false, false],
    ["undeclared", undefined, false],
  ])(
    "accepts a green run on nonprod for prod only while nonprod-clears-prod is on (%s)",
    async (_, flag, accepted) => {
      vi.mocked(environments).mockResolvedValue(["local", "nonprod"]);
      vi.mocked(readOverlay).mockResolvedValue({
        environment: "local",
        path: "infra/environments/local/environment.yaml",
        text: "",
        features: flag === undefined ? {} : { "nonprod-clears-prod": flag },
      });
      expect(await nonprodClearanceAccepted(fs, "/repo")).toBe(accepted);
    },
  );

  it("refuses a green run on nonprod without a local overlay, and never reads an overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["nonprod", "prod"]);
    vi.mocked(readOverlay).mockClear();
    expect(await nonprodClearanceAccepted(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });
});
