import { describe, expect, it, vi } from "vitest";
import { environments, readOverlay, type Overlay } from "./overlay.js";
import { CLEARANCE_FLAG, clearanceAccepted } from "./clearance.js";
import { fakeFileSystem } from "./flag-support.js";

vi.mock("./overlay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./overlay.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const fs = fakeFileSystem();

const localWith = (on: boolean): Overlay => ({
  environment: "local",
  path: "infra/environments/local/environment.yaml",
  text: "",
  features: { [CLEARANCE_FLAG]: on },
});

describe("clearanceAccepted", () => {
  it("is on only when the local overlay sets the flag to true, and off without a local overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(localWith(true));
    expect(await clearanceAccepted(fs, "/repo")).toBe(true);
    vi.mocked(readOverlay).mockResolvedValue(localWith(false));
    expect(await clearanceAccepted(fs, "/repo")).toBe(false);
    vi.mocked(environments).mockResolvedValue(["vps"]);
    vi.mocked(readOverlay).mockClear();
    expect(await clearanceAccepted(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });
});
