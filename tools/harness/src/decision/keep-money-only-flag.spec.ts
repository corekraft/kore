import { describe, expect, it, vi } from "vitest";
import {
  environments,
  FlagError,
  readOverlay,
  type Overlay,
} from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  KEEP_MONEY_ONLY_FLAG,
  decisionKeepMoneyOnlyOn,
} from "./keep-money-only-flag.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const untouched = (): never => {
  throw new Error(
    "the keep-money-only flag reads no file: its overlay is mocked",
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

describe("decisionKeepMoneyOnlyOn", () => {
  it("names the harness flag decision-keep-money-only", () => {
    expect(KEEP_MONEY_ONLY_FLAG).toBe("decision-keep-money-only");
  });

  it("is on when the local overlay sets decision-keep-money-only true", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "decision-keep-money-only": true }),
    );
    expect(await decisionKeepMoneyOnlyOn(fs, "/repo")).toBe(true);
  });

  it("is off when the local overlay sets it false, so the keep rule stays as it is", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "decision-keep-money-only": false }),
    );
    expect(await decisionKeepMoneyOnlyOn(fs, "/repo")).toBe(false);
  });

  it("is off when the local overlay does not name the flag", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlayWith({}));
    expect(await decisionKeepMoneyOnlyOn(fs, "/repo")).toBe(false);
  });

  it("is off without reading the overlay when the repository has no local environment", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);
    vi.mocked(readOverlay).mockClear();
    expect(await decisionKeepMoneyOnlyOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("lets a malformed overlay fail the read, so the flag never reads as on", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockRejectedValue(
      new FlagError("the local overlay is malformed"),
    );
    await expect(decisionKeepMoneyOnlyOn(fs, "/repo")).rejects.toThrow(
      "the local overlay is malformed",
    );
  });
});
