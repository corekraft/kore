import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MEASUREMENT_FLAG,
  measurementAccepted,
  readLocalSwitch,
} from "./measurement-flag.js";
import { FlagError, readOverlay } from "./overlay.js";
import type { FileSystem } from "../runtime/index.js";

vi.mock("./overlay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./overlay.js")>()),
  readOverlay: vi.fn(),
}));

const FS = {} as FileSystem;

function localFeatures(features: Record<string, boolean>): void {
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features,
  });
}

describe("measurementAccepted", () => {
  beforeEach(() => {
    vi.mocked(readOverlay).mockReset();
  });

  it("accepts the measurement wiring while its flag is on in the local overlay", async () => {
    localFeatures({ "flag-activate-measurement": true });
    expect(await measurementAccepted(FS, "/repo")).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(FS, "/repo", "local");
  });

  it("refuses the measurement wiring while its flag is off in the local overlay", async () => {
    localFeatures({ "flag-activate-measurement": false });
    expect(await measurementAccepted(FS, "/repo")).toBe(false);
  });

  it("refuses the measurement wiring while the local overlay does not name its flag", async () => {
    localFeatures({});
    expect(await measurementAccepted(FS, "/repo")).toBe(false);
  });

  it("names the measurement flag the local overlay must set", () => {
    expect(MEASUREMENT_FLAG).toBe("flag-activate-measurement");
  });
});

describe("readLocalSwitch", () => {
  beforeEach(() => {
    vi.mocked(readOverlay).mockReset();
  });

  it("reads a named switch as on when the local overlay sets it on", async () => {
    localFeatures({ "some-switch": true });
    expect(await readLocalSwitch(FS, "/repo", "some-switch")).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(FS, "/repo", "local");
  });

  it("reads a named switch as off when the local overlay sets it off", async () => {
    localFeatures({ "some-switch": false });
    expect(await readLocalSwitch(FS, "/repo", "some-switch")).toBe(false);
  });

  it("reads a switch the local overlay does not name as off", async () => {
    localFeatures({ "other-switch": true });
    expect(await readLocalSwitch(FS, "/repo", "some-switch")).toBe(false);
  });

  it("passes a flag error from the local overlay to the caller, so the caller decides", async () => {
    vi.mocked(readOverlay).mockRejectedValue(
      new FlagError("Cannot read infra/environments/local/environment.yaml"),
    );
    await expect(readLocalSwitch(FS, "/repo", "some-switch")).rejects.toThrow(
      "Cannot read infra/environments/local/environment.yaml",
    );
  });
});
