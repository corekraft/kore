import { describe, expect, it, vi } from "vitest";
import {
  environments,
  FlagError,
  readOverlay,
  type Overlay,
} from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  sessionStuckStartFreesFor,
  sessionStuckStartFreesOn,
  STUCK_START_FLAG,
} from "./stuck-start-flag.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

// The overlay is read through the mocks above, so no file is read. Each method throws, so a call that
// reached the file system would fail the test.
const untouched = (): never => {
  throw new Error("the stuck-start flag reads no file: its overlay is mocked");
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

describe("sessionStuckStartFreesOn", () => {
  it("names the harness flag session-stuck-start-frees", () => {
    expect(STUCK_START_FLAG).toBe("session-stuck-start-frees");
  });

  it("is on only when the local overlay sets session-stuck-start-frees to true", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "session-stuck-start-frees": true }),
    );

    expect(await sessionStuckStartFreesOn(fs, "/repo")).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
  });

  it.each([
    ["false", { "session-stuck-start-frees": false }],
    ["absent", {}],
    ["set on the supersedes flag instead", { "decision-supersedes": true }],
  ])("is off when the flag is %s", async (_name, features) => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlayWith(features));

    expect(await sessionStuckStartFreesOn(fs, "/repo")).toBe(false);
  });

  it("is off, and reads no overlay, when there is no local environment", async () => {
    vi.mocked(environments).mockResolvedValue(["managed-example"]);
    vi.mocked(readOverlay).mockClear();

    expect(await sessionStuckStartFreesOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("throws a FlagError, rather than reading the flag as off, when the local overlay is malformed", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockRejectedValue(
      new FlagError("the local overlay is malformed"),
    );

    await expect(sessionStuckStartFreesOn(fs, "/repo")).rejects.toBeInstanceOf(
      FlagError,
    );
  });
});

describe("sessionStuckStartFreesFor reads the flag from a command's deps", () => {
  it("resolves the root from deps and reads the local overlay under it", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "session-stuck-start-frees": true }),
    );

    const deps = { fs, root: vi.fn().mockResolvedValue("/repo") };

    expect(await sessionStuckStartFreesFor(deps)).toBe(true);
    expect(deps.root).toHaveBeenCalledOnce();
    expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
  });
});
