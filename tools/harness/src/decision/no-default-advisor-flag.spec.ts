import { describe, expect, it, vi } from "vitest";
import {
  environments,
  FlagError,
  readOverlay,
  type Overlay,
} from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  NO_DEFAULT_ADVISOR_FLAG,
  decisionNoDefaultAdvisorOn,
} from "./no-default-advisor-flag.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const untouched = (): never => {
  throw new Error(
    "the no-default advisor flag reads no file: its overlay is mocked",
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

describe("decisionNoDefaultAdvisorOn", () => {
  it("names the harness flag decision-no-default-advisor", () => {
    expect(NO_DEFAULT_ADVISOR_FLAG).toBe("decision-no-default-advisor");
  });

  it("is on when the local overlay sets decision-no-default-advisor true", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "decision-no-default-advisor": true }),
    );
    await expect(decisionNoDefaultAdvisorOn(fs, "/repo")).resolves.toBe(true);
  });

  it("is off when the local overlay sets decision-no-default-advisor false", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "decision-no-default-advisor": false }),
    );
    await expect(decisionNoDefaultAdvisorOn(fs, "/repo")).resolves.toBe(false);
  });

  it("is off when the flag is not set in the local overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlayWith({}));
    await expect(decisionNoDefaultAdvisorOn(fs, "/repo")).resolves.toBe(false);
  });

  it("is off when there is no local environment, and reads no overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);
    vi.mocked(readOverlay).mockClear();
    await expect(decisionNoDefaultAdvisorOn(fs, "/repo")).resolves.toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("lets a malformed overlay's FlagError reach the caller, so the run refuses", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockRejectedValue(
      new FlagError("environments/local/environment.yaml is malformed"),
    );
    await expect(
      decisionNoDefaultAdvisorOn(fs, "/repo"),
    ).rejects.toBeInstanceOf(FlagError);
  });
});
