import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  measurementAccepted,
  measuresInLocal,
  measuringRule,
  proofMeasuringRule,
} from "./measurement.js";
import { readManifest, type ManifestEntry } from "./manifest.js";
import { FlagError, readOverlay } from "./overlay.js";
import { progressOf } from "./progress.js";
import { renderProgress } from "./progress-text.js";
import { fakeFileSystem } from "./flag-support.js";
import type { FileSystem } from "../runtime/index.js";

vi.mock("./manifest.js");
vi.mock("./overlay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./overlay.js")>()),
  readOverlay: vi.fn(),
}));

const HARNESS = { kind: "harness" as const };
const LOCAL = { environment: "local", production: false };
const LOCAL_PATH = "infra/environments/local/environment.yaml";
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
  it("measures each harness, feature and environment flag the manifest declares, and no other flag", async () => {
    vi.mocked(readManifest).mockResolvedValue([
      manifestEntry("review-delta", "harness"),
      manifestEntry("ingress-agentgateway", "feature"),
      manifestEntry("gateway-namespace", "environment"),
      manifestEntry("staged-rollout", "staged"),
    ]);
    const measures = await measuringRule(FS, "/repo");
    expect(measures("review-delta", LOCAL)).toBe(true);
    expect(measures("ingress-agentgateway", LOCAL)).toBe(true);
    expect(measures("gateway-namespace", LOCAL)).toBe(true);
    expect(measures("staged-rollout", LOCAL)).toBe(false);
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
  ])("measures %s in local with no verification outcome", (_, entry) => {
    expect(measuresInLocal(entry, LOCAL)).toBe(true);
  });

  it("does not measure a staged flag, which keeps its own stage record", () => {
    expect(measuresInLocal({ kind: "staged" as const }, LOCAL)).toBe(false);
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

const RECORD = (environment: string, proof: string) =>
  JSON.stringify({
    activations: [
      {
        flag: "ingress-agentgateway",
        environment,
        activatedAt: "2026-12-27T00:00:00.000Z",
        proof,
      },
    ],
  });

function switchIs(on: boolean): void {
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features: { "flag-activate-measurement": on },
  });
}

function filesWith(record?: string): FileSystem {
  return fakeFileSystem(
    record === undefined ? {} : { "/repo/infra/activations.yaml": record },
  );
}

describe("proofMeasuringRule", () => {
  beforeEach(() => {
    vi.mocked(readManifest).mockResolvedValue([
      manifestEntry("ingress-agentgateway", "feature"),
      manifestEntry("review-delta", "harness"),
    ]);
  });

  it("measures a feature flag in local when the switch is on and its record has the measurement proof", async () => {
    switchIs(true);
    const measures = await proofMeasuringRule(
      filesWith(RECORD("local", "measurement")),
      "/repo",
    );
    expect(measures("ingress-agentgateway", LOCAL)).toBe(true);
  });

  it("does not measure a feature flag in local with no record, even with the switch on", async () => {
    switchIs(true);
    const measures = await proofMeasuringRule(filesWith(), "/repo");
    expect(measures("ingress-agentgateway", LOCAL)).toBe(false);
  });

  it("does not measure a feature flag in local when the switch is off, even with its record", async () => {
    switchIs(false);
    const measures = await proofMeasuringRule(
      filesWith(RECORD("local", "measurement")),
      "/repo",
    );
    expect(measures("ingress-agentgateway", LOCAL)).toBe(false);
  });

  it("does not measure a feature flag whose record names another environment or proof", async () => {
    switchIs(true);
    const other = await proofMeasuringRule(
      filesWith(RECORD("vps", "measurement")),
      "/repo",
    );
    const live = await proofMeasuringRule(
      filesWith(RECORD("local", "0178")),
      "/repo",
    );
    expect(other("ingress-agentgateway", LOCAL)).toBe(false);
    expect(live("ingress-agentgateway", LOCAL)).toBe(false);
  });

  it("does not measure a feature flag in another environment, even with the switch and its record", async () => {
    switchIs(true);
    const measures = await proofMeasuringRule(
      filesWith(RECORD("vps", "measurement")),
      "/repo",
    );
    expect(
      measures("ingress-agentgateway", {
        environment: "vps",
        production: false,
      }),
    ).toBe(false);
  });

  it("measures a harness flag in local with no record and the switch off, as on main", async () => {
    switchIs(false);
    const measures = await proofMeasuringRule(filesWith(), "/repo");
    expect(measures("review-delta", LOCAL)).toBe(true);
  });

  it("refuses to read a record file that is broken, and names the file to fix", async () => {
    switchIs(true);
    await expect(
      proofMeasuringRule(filesWith("{ activations: ["), "/repo"),
    ).rejects.toThrow(
      "infra/activations.yaml is not JSON-compatible YAML. Fix the syntax, then rerun.",
    );
  });
});

const RECORDS = (...proofs: string[]) =>
  JSON.stringify({
    activations: proofs.map((proof) => ({
      flag: "ingress-agentgateway",
      environment: "local",
      activatedAt: "2026-12-27T00:00:00.000Z",
      proof,
    })),
  });

describe("proofMeasuringRule with the switch off and with the last record", () => {
  beforeEach(() => {
    vi.mocked(readManifest).mockResolvedValue([
      manifestEntry("ingress-agentgateway", "feature"),
      manifestEntry("review-delta", "harness"),
    ]);
  });

  it("reads no record file while the switch is off, so a broken file gives the result on main", async () => {
    switchIs(false);
    const measures = await proofMeasuringRule(
      filesWith("{ activations: ["),
      "/repo",
    );
    expect(measures("ingress-agentgateway", LOCAL)).toBe(false);
    expect(measures("review-delta", LOCAL)).toBe(true);
  });

  it("measures a feature flag whose last record in local is the measurement proof, after an earlier live proof", async () => {
    switchIs(true);
    const measures = await proofMeasuringRule(
      filesWith(RECORDS("0217", "measurement")),
      "/repo",
    );
    expect(measures("ingress-agentgateway", LOCAL)).toBe(true);
  });

  it("does not measure a feature flag whose last record in local is a live proof, after an earlier measurement", async () => {
    switchIs(true);
    const measures = await proofMeasuringRule(
      filesWith(RECORDS("measurement", "0217")),
      "/repo",
    );
    expect(measures("ingress-agentgateway", LOCAL)).toBe(false);
  });
});

describe("proofMeasuringRule with the switch missing from the overlay", () => {
  beforeEach(() => {
    vi.mocked(readManifest).mockResolvedValue([
      manifestEntry("ingress-agentgateway", "feature"),
    ]);
  });

  it("does not measure a feature flag in local when the switch is missing, even with its record", async () => {
    vi.mocked(readOverlay).mockResolvedValue({
      environment: "local",
      path: "infra/environments/local/environment.yaml",
      text: "",
      features: {},
    });
    const measures = await proofMeasuringRule(
      filesWith(RECORD("local", "measurement")),
      "/repo",
    );
    expect(measures("ingress-agentgateway", LOCAL)).toBe(false);
  });
});

describe("flag progress text with the switch off", () => {
  it("prints no live run for a flag on in local with a measurement record, and no measuring label", async () => {
    switchIs(false);
    const entries = [
      manifestEntry("ingress-agentgateway", "feature"),
      manifestEntry("review-delta", "harness"),
    ];
    vi.mocked(readManifest).mockResolvedValue(entries);
    const measures = await proofMeasuringRule(
      filesWith(RECORD("local", "measurement")),
      "/repo",
    );
    const text = renderProgress(
      progressOf({
        environment: "local",
        path: LOCAL_PATH,
        production: false,
        manifest: entries,
        features: { "ingress-agentgateway": true, "review-delta": true },
        proofs: new Map(),
        measures: (flag) => measures(flag, LOCAL),
      }),
    );
    expect(text.split("\n")).toContain(
      "  ingress-agentgateway: on, no live run",
    );
    expect(text).not.toContain("measuring in local");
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
