import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeFileSystem } from "./flag-support.js";
import {
  environments,
  FlagError,
  readOverlay,
  type Overlay,
} from "./overlay.js";
import { readOverlays } from "./read-overlays.js";

vi.mock("./overlay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./overlay.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const FS = fakeFileSystem();

function overlayFor(environment: string): Overlay {
  return { environment, path: environment, text: "", features: {} };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(environments).mockResolvedValue(["local", "vps"]);
  vi.mocked(readOverlay).mockImplementation((_fs, _root, environment) =>
    Promise.resolve(overlayFor(environment)),
  );
});

describe("readOverlays", () => {
  it("reads every environment's overlay under the root, in order", async () => {
    expect(await readOverlays(FS, "/repo")).toEqual([
      overlayFor("local"),
      overlayFor("vps"),
    ]);
    expect(environments).toHaveBeenCalledWith(FS, "/repo");
    expect(readOverlay).toHaveBeenCalledWith(FS, "/repo", "vps");
  });

  it("fails on an overlay it cannot read, so no name is judged from part of the set", async () => {
    vi.mocked(readOverlay).mockRejectedValue(new FlagError("bad overlay"));
    await expect(readOverlays(FS, "/repo")).rejects.toThrow("bad overlay");
  });
});
