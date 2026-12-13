import { describe, expect, it, vi } from "vitest";
import {
  measurementAccepted,
  measuresInLocal,
  measuringRule,
} from "./measurement.js";
import { readManifest, type ManifestEntry } from "./manifest.js";
import { FlagError, readOverlay } from "./overlay.js";
import type { FileSystem } from "../runtime/index.js";

vi.mock("./manifest.js");
vi.mock("./overlay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./overlay.js")>()),
  readOverlay: vi.fn(),
}));

const HARNESS = { kind: "harness" as const };
const LOCAL = { environment: "local", production: false };
const FS = {} as FileSystem;

function manifestEntry(
  name: string,
  kind: ManifestEntry["kind"],
): ManifestEntry {
  return {
    name,
    kind,
    applies: ["local"],
    requires: [],
    pending: false,
    notApplicable: [],
  };
}

describe("measuringRule", () => {
  it("measures a harness flag the manifest declares, and no other flag", async () => {
    vi.mocked(readManifest).mockResolvedValue([
      manifestEntry("review-delta", "harness"),
      manifestEntry("ingress-agentgateway", "feature"),
    ]);
    const measures = await measuringRule(FS, "/repo");
    expect(measures("review-delta", LOCAL)).toBe(true);
    expect(measures("ingress-agentgateway", LOCAL)).toBe(false);
    expect(measures("undeclared", LOCAL)).toBe(false);
  });

  it("measures nothing when the manifest cannot be read, so every flag stays unproven", async () => {
    vi.mocked(readManifest).mockRejectedValue(
      new FlagError("Cannot read infra/catalog/flags.yaml"),
    );
    const measures = await measuringRule(FS, "/repo");
    expect(measures("review-delta", LOCAL)).toBe(false);
  });

  it("rethrows an error that is not a flag error, rather than hiding it", async () => {
    vi.mocked(readManifest).mockRejectedValue(new Error("disk on fire"));
    await expect(measuringRule(FS, "/repo")).rejects.toThrow("disk on fire");
  });
});

describe("measuresInLocal", () => {
  it("measures a harness flag in local with no verification outcome", () => {
    expect(measuresInLocal(HARNESS, LOCAL)).toBe(true);
  });

  it.each([
    ["a feature flag", { kind: "feature" as const }],
    ["an environment flag", { kind: "environment" as const }],
  ])(
    "does not measure %s, which still needs an outcome in local",
    (_, entry) => {
      expect(measuresInLocal(entry, LOCAL)).toBe(false);
    },
  );

  it("does not measure a flag the manifest does not declare", () => {
    expect(measuresInLocal(undefined, LOCAL)).toBe(false);
  });

  it("does not measure a harness flag in another environment", () => {
    expect(
      measuresInLocal(HARNESS, {
        environment: "managed-example",
        production: false,
      }),
    ).toBe(false);
  });

  it("does not measure in an overlay marked production", () => {
    expect(
      measuresInLocal(HARNESS, { environment: "local", production: true }),
    ).toBe(false);
  });
});

describe("measurementAccepted", () => {
  it("accepts the measurement wiring while its flag is on in the local overlay", async () => {
    vi.mocked(readOverlay).mockResolvedValue({
      environment: "local",
      path: "infra/environments/local/environment.yaml",
      text: "",
      features: { "flag-activate-measurement": true },
    });
    expect(await measurementAccepted(FS, "/repo")).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(FS, "/repo", "local");
  });

  it("refuses the measurement wiring while its flag is off in the local overlay", async () => {
    vi.mocked(readOverlay).mockResolvedValue({
      environment: "local",
      path: "infra/environments/local/environment.yaml",
      text: "",
      features: { "flag-activate-measurement": false },
    });
    expect(await measurementAccepted(FS, "/repo")).toBe(false);
  });
});
