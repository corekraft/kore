import { describe, expect, it, vi } from "vitest";
import { environments, readOverlay, type Overlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  decisionMoneyScreenZeroCostOn,
  MONEY_SCREEN_ZERO_COST_FLAG,
} from "./money-screen-zero-cost-flag.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const untouched = (): never => {
  throw new Error(
    "the money screen zero-cost flag reads no file: its overlay is mocked",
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

describe("decisionMoneyScreenZeroCostOn", () => {
  it("names the harness flag decision-money-screen-zero-cost", () => {
    expect(MONEY_SCREEN_ZERO_COST_FLAG).toBe("decision-money-screen-zero-cost");
  });

  it("is on when the local overlay sets the flag true", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "decision-money-screen-zero-cost": true }),
    );
    await expect(decisionMoneyScreenZeroCostOn(fs, "/repo")).resolves.toBe(
      true,
    );
  });

  it("is off when the local overlay sets the flag false, which is the shipped value", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "decision-money-screen-zero-cost": false }),
    );
    await expect(decisionMoneyScreenZeroCostOn(fs, "/repo")).resolves.toBe(
      false,
    );
  });

  it("is off when the flag is not set in the local overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlayWith({}));
    await expect(decisionMoneyScreenZeroCostOn(fs, "/repo")).resolves.toBe(
      false,
    );
  });

  it("is off when there is no local environment, and reads no overlay", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);
    vi.mocked(readOverlay).mockClear();
    await expect(decisionMoneyScreenZeroCostOn(fs, "/repo")).resolves.toBe(
      false,
    );
    expect(readOverlay).not.toHaveBeenCalled();
  });
});
