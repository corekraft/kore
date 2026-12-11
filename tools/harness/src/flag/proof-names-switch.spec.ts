import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { fakeFileSystem } from "./flag-support.js";
import { outcomeEnvironments } from "./outcome-environments.js";
import { FlagError, type Overlay } from "./overlay.js";
import { proofEnvironments } from "./proof-names-switch.js";
import { readOverlays } from "./read-overlays.js";

vi.mock("./outcome-environments.js");
vi.mock("./read-overlays.js");

const BASE = "/repo";
const fs: FileSystem = fakeFileSystem();

const overlayOf = (environment: string): Overlay => ({
  environment,
  path: `infra/environments/${environment}/environment.yaml`,
  text: "",
  features: {},
});

const VPS = overlayOf("vps");
const ALL = [overlayOf("local"), VPS];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readOverlays).mockResolvedValue(ALL);
  vi.mocked(outcomeEnvironments).mockReturnValue(["vps", "kore-vps"]);
});

describe("proofEnvironments", () => {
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
