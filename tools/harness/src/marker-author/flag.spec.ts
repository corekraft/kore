import { describe, expect, it, vi } from "vitest";
import { environments, readOverlay, type Overlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { markerAuthorsOn, MARKER_AUTHORS_FLAG } from "./flag.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const untouched = (): never => {
  throw new Error(
    "the marker authors flag reads no file: its overlay is mocked",
  );
};
const fs: FileSystem = {
  readLines: untouched,
  readFile: untouched,
  writeFile: untouched,
  createFile: untouched,
  appendFile: untouched,
  exists: untouched,
  readdir: untouched,
  remove: untouched,
  readlink: untouched,
  mtimeMs: untouched,
  isDirectory: untouched,
  readHead: untouched,
  readFrom: untouched,
  hasGlobMatch: untouched,
};

function overlayWith(features: Record<string, boolean>): Overlay {
  return {
    environment: "local",
    path: "environments/local/environment.yaml",
    text: "",
    features,
  };
}

describe("markerAuthorsOn", () => {
  it("names the harness flag marker-known-authors", () => {
    expect(MARKER_AUTHORS_FLAG).toBe("marker-known-authors");
  });

  it("is on only when the local overlay sets the flag to true", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ [MARKER_AUTHORS_FLAG]: true }),
    );
    await expect(markerAuthorsOn(fs, "/repo")).resolves.toBe(true);
  });

  it("is off when the overlay leaves the flag unset or false", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlayWith({}));
    await expect(markerAuthorsOn(fs, "/repo")).resolves.toBe(false);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ [MARKER_AUTHORS_FLAG]: false }),
    );
    await expect(markerAuthorsOn(fs, "/repo")).resolves.toBe(false);
  });

  it("is off, and reads no overlay, when there is no local environment", async () => {
    vi.mocked(environments).mockResolvedValue(["production"]);
    vi.mocked(readOverlay).mockClear();
    await expect(markerAuthorsOn(fs, "/repo")).resolves.toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });
});
