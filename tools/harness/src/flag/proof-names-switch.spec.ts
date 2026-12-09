import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { fakeFileSystem } from "./flag-support.js";
import { outcomeEnvironments } from "./outcome-environments.js";
import { FlagError, readOverlay, type Overlay } from "./overlay.js";
import { proofEnvironments } from "./proof-names-switch.js";
import { readOverlays } from "./read-overlays.js";

vi.mock("./outcome-environments.js");
vi.mock("./overlay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./overlay.js")>()),
  readOverlay: vi.fn(),
}));
vi.mock("./read-overlays.js");

const BASE = "/repo";
const fs: FileSystem = fakeFileSystem();

const overlayOf = (
  environment: string,
  features: Record<string, boolean> = {},
): Overlay => ({
  environment,
  path: `infra/environments/${environment}/environment.yaml`,
  text: "",
  features,
});

const VPS = overlayOf("vps");
const ALL = [overlayOf("local"), VPS];

function localSays(features: Record<string, boolean>): void {
  vi.mocked(readOverlay).mockResolvedValue(overlayOf("local", features));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readOverlays).mockResolvedValue(ALL);
  vi.mocked(outcomeEnvironments).mockReturnValue(["vps", "kore-vps"]);
});

describe("proofEnvironments with flag-proof-kube-context off", () => {
  it.each([
    ["set to false", { "flag-proof-kube-context": false }],
    ["not declared", {}],
  ])(
    "gives only the overlay's name, and reads no other overlay, when the switch is %s",
    async (_case, features) => {
      localSays(features);
      expect(await proofEnvironments(fs, BASE, VPS)).toBe("vps");
      expect(readOverlay).toHaveBeenCalledWith(fs, BASE, "local");
      expect(readOverlays).not.toHaveBeenCalled();
      expect(outcomeEnvironments).not.toHaveBeenCalled();
    },
  );

  it("counts as off when the local overlay cannot be read, so no second name is added", async () => {
    vi.mocked(readOverlay).mockRejectedValue(new FlagError("bad overlay"));
    expect(await proofEnvironments(fs, BASE, VPS)).toBe("vps");
    expect(readOverlays).not.toHaveBeenCalled();
  });

  it("passes on a failure that is not a flag refusal", async () => {
    const failure = new Error("EIO");
    vi.mocked(readOverlay).mockRejectedValue(failure);
    await expect(proofEnvironments(fs, BASE, VPS)).rejects.toBe(failure);
  });
});

describe("proofEnvironments with flag-proof-kube-context on", () => {
  beforeEach(() => {
    localSays({ "flag-proof-kube-context": true });
  });

  it("reads every overlay and gives the names the whole set gives this one", async () => {
    expect(await proofEnvironments(fs, BASE, VPS)).toEqual(["vps", "kore-vps"]);
    expect(readOverlays).toHaveBeenCalledWith(fs, BASE);
    expect(outcomeEnvironments).toHaveBeenCalledWith(VPS, ALL);
  });

  it("uses the overlays the caller already read, without reading them again", async () => {
    await proofEnvironments(fs, BASE, VPS, ALL);
    expect(readOverlays).not.toHaveBeenCalled();
    expect(outcomeEnvironments).toHaveBeenCalledWith(VPS, ALL);
  });

  it("fails when an overlay cannot be read, rather than match fewer names", async () => {
    vi.mocked(readOverlays).mockRejectedValue(new FlagError("bad overlay"));
    await expect(proofEnvironments(fs, BASE, VPS)).rejects.toThrow(
      "bad overlay",
    );
  });
});
