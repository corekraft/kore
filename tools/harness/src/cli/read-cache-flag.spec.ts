import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { readCacheOn } from "./read-cache-flag.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const fs = {} as FileSystem;
const BASE = "/repo";

function localOverlayWith(features: Record<string, boolean>): void {
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("readCacheOn reads github-read-cache from the local overlay", () => {
  it("is on when the local overlay turns github-read-cache on", async () => {
    localOverlayWith({ "github-read-cache": true });

    expect(await readCacheOn(fs, BASE)).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(fs, BASE, "local");
  });

  it("is off when the local overlay leaves github-read-cache off", async () => {
    localOverlayWith({ "github-read-cache": false });

    expect(await readCacheOn(fs, BASE)).toBe(false);
  });

  it("is off, and reads no overlay, when the checkout has no local environment", async () => {
    vi.mocked(environments).mockResolvedValue(["prod"]);

    expect(await readCacheOn(fs, BASE)).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("reads the flag name it is given, not github-read-cache, when one is passed", async () => {
    localOverlayWith({ "some-other-flag": true, "github-read-cache": false });

    expect(await readCacheOn(fs, BASE, "some-other-flag")).toBe(true);
  });

  it("lets an unreadable local overlay's error reach the caller", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockRejectedValue(new Error("overlay is broken."));

    await expect(readCacheOn(fs, BASE)).rejects.toThrow("overlay is broken.");
  });
});
