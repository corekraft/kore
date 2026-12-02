import { describe, expect, it, vi } from "vitest";
import {
  environments,
  FlagError,
  readOverlay,
  type Overlay,
} from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { decisionTwoWayCheckOn, TWO_WAY_FLAG } from "./two-way-flag.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

// The overlay is read through the mocks above, so no file is read. Each method throws, so a call that
// reached the file system would fail the test.
const untouched = (): never => {
  throw new Error("the two-way flag reads no file: its overlay is mocked");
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

describe("decisionTwoWayCheckOn", () => {
  it("names the harness flag decision-two-way-check", () => {
    expect(TWO_WAY_FLAG).toBe("decision-two-way-check");
  });

  it("is on only when the local overlay sets decision-two-way-check to true", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "decision-two-way-check": true }),
    );

    expect(await decisionTwoWayCheckOn(fs, "/repo")).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
  });

  it.each([
    ["false", { "decision-two-way-check": false }],
    ["absent", {}],
    ["set on the advisor flag instead", { "decision-advisor": true }],
  ])("is off when the flag is %s", async (_name, features) => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlayWith(features));

    expect(await decisionTwoWayCheckOn(fs, "/repo")).toBe(false);
  });

  it("is off, and reads no overlay, when there is no local environment", async () => {
    vi.mocked(environments).mockResolvedValue(["managed-example"]);
    vi.mocked(readOverlay).mockClear();

    expect(await decisionTwoWayCheckOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("throws a FlagError, rather than reading the flag as off, when the local overlay is malformed", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockRejectedValue(
      new FlagError("the local overlay is malformed"),
    );

    await expect(decisionTwoWayCheckOn(fs, "/repo")).rejects.toBeInstanceOf(
      FlagError,
    );
  });
});
