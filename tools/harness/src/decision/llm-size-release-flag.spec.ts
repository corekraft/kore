import { describe, expect, it, vi } from "vitest";
import { environments, readOverlay, type Overlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  decisionLlmSizeReleaseOn,
  LLM_SIZE_RELEASE_FLAG,
} from "./llm-size-release-flag.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

// The overlay is read through the mocks above, so no file is read. Each method throws, so a call
// that reached the file system would fail the test.
const untouched = (): never => {
  throw new Error(
    "the LLM size release flag reads no file: its overlay is mocked",
  );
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

function overlayWith(features: Record<string, boolean>): Overlay {
  return {
    environment: "local",
    path: "environments/local/environment.yaml",
    text: "",
    features,
  };
}

describe("decisionLlmSizeReleaseOn", () => {
  it("names the harness flag decision-llm-size-release", () => {
    expect(LLM_SIZE_RELEASE_FLAG).toBe("decision-llm-size-release");
  });

  it("is off when there is no local overlay, and reads none", async () => {
    vi.mocked(environments).mockResolvedValue([]);
    expect(await decisionLlmSizeReleaseOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("is off when the local overlay holds it false", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ [LLM_SIZE_RELEASE_FLAG]: false }),
    );
    expect(await decisionLlmSizeReleaseOn(fs, "/repo")).toBe(false);
  });

  it("is off when the local overlay does not name it", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlayWith({}));
    expect(await decisionLlmSizeReleaseOn(fs, "/repo")).toBe(false);
  });

  it("is on only when the local overlay holds it true", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ [LLM_SIZE_RELEASE_FLAG]: true }),
    );
    expect(await decisionLlmSizeReleaseOn(fs, "/repo")).toBe(true);
  });
});
