import { describe, expect, it, vi } from "vitest";
import { measuresInLocal, measuringRule } from "./measurement.js";
import { readManifest, type ManifestEntry } from "./manifest.js";
import { FlagError } from "./overlay.js";
import type { FileSystem } from "../runtime/index.js";

vi.mock("./manifest.js");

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

const HARNESS = manifestEntry("review-delta", "harness");

describe("measuringRule", () => {
  it("measures every flag the manifest declares, and no undeclared flag", async () => {
    vi.mocked(readManifest).mockResolvedValue([
      manifestEntry("review-delta", "harness"),
      manifestEntry("ingress-agentgateway", "feature"),
    ]);
    const measures = await measuringRule(FS, "/repo");
    expect(measures("review-delta", LOCAL)).toBe(true);
    expect(measures("ingress-agentgateway", LOCAL)).toBe(true);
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
    ["a feature flag", manifestEntry("ingress-agentgateway", "feature")],
    ["an environment flag", manifestEntry("node-port-range", "environment")],
  ])("measures %s in local with no verification outcome", (_, entry) => {
    expect(measuresInLocal(entry, LOCAL)).toBe(true);
  });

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
