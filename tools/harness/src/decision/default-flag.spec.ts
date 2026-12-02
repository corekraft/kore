import { describe, expect, it, vi } from "vitest";
import {
  environments,
  FlagError,
  readOverlay,
  type Overlay,
} from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { DEFAULT_FLAG, decisionDefaultOn } from "./default-flag.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

// The overlay is read through the mocks above, so no file is read. Each method throws, so a call that
// reached the file system would fail the test.
const untouched = (): never => {
  throw new Error("the default flag reads no file: its overlay is mocked");
};
const fs: FileSystem = {
  readLines: vi.fn<FileSystem["readLines"]>(),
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

/** A local overlay whose features map is the given one; its other fields are the reader's. */
function overlayWith(features: Record<string, boolean>): Overlay {
  return {
    environment: "local",
    path: "environments/local/environment.yaml",
    text: "",
    features,
  };
}

describe("decisionDefaultOn", () => {
  it("names the harness flag decision-default-on-silence", () => {
    expect(DEFAULT_FLAG).toBe("decision-default-on-silence");
  });

  it("is on only when the local overlay sets decision-default-on-silence to true", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "decision-default-on-silence": true }),
    );

    expect(await decisionDefaultOn(fs, "/repo")).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
  });

  it("is off when the local overlay names it false", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "decision-default-on-silence": false }),
    );

    expect(await decisionDefaultOn(fs, "/repo")).toBe(false);
  });

  it("is off when the local overlay does not name it at all", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "decision-two-way-check": true }),
    );

    expect(await decisionDefaultOn(fs, "/repo")).toBe(false);
  });

  it("is off, and reads no overlay, when there is no local environment", async () => {
    vi.mocked(environments).mockResolvedValue(["ci"]);
    vi.mocked(readOverlay).mockClear();

    expect(await decisionDefaultOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("refuses a malformed overlay rather than reading it as off", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockRejectedValue(
      new FlagError("the local overlay is malformed"),
    );

    await expect(decisionDefaultOn(fs, "/repo")).rejects.toThrow(
      "the local overlay is malformed",
    );
  });
});
