import { describe, expect, it } from "vitest";
import type { ManifestEntry } from "./manifest.js";
import type { Proof } from "./proof.js";
import type { ProgressReport } from "./progress.js";
import { progressOf, type ProgressInput } from "./progress.js";
import { renderProgress } from "./progress-text.js";

const PATH = "infra/environments/local/environment.yaml";
const SHARED = "platform-shared-gateway";
const PORTAL = "platform-portal";

function feature(name: string): ManifestEntry {
  return {
    name,
    kind: "feature",
    applies: ["local"],
    requires: [],
    pending: false,
    notApplicable: [],
  };
}

const LIVE_RUN: Proof = {
  idea: "0001",
  path: "docs/ideas/0001-proof.md",
  source: "live-run",
};

const input = (overrides: Partial<ProgressInput> = {}): ProgressInput => ({
  environment: "local",
  path: PATH,
  production: false,
  manifest: [feature(SHARED), feature(PORTAL)],
  features: { [SHARED]: true },
  proofs: new Map(),
  measures: () => false,
  ...overrides,
});

const proofsOf = (report: ProgressReport) =>
  report.features.map((row) => row.proof);

describe("progressOf names the measurement proof of a flag that local measures", () => {
  it("names the measurement proof for a flag that is on and measured, with no live run", () => {
    const report = progressOf(input({ measures: (flag) => flag === SHARED }));
    expect(proofsOf(report)).toEqual(["measurement", "none"]);
  });

  it("names the live run over the measurement proof when a measured flag also has one", () => {
    const report = progressOf(
      input({
        proofs: new Map([[SHARED, LIVE_RUN]]),
        measures: () => true,
      }),
    );
    expect(proofsOf(report)).toEqual(["live-run", "none"]);
  });

  it("names none for a measured flag that is off, since nothing is measured yet", () => {
    const report = progressOf(input({ features: {}, measures: () => true }));
    expect(proofsOf(report)).toEqual(["none", "none"]);
  });

  it("names none for a flag that is on but that local does not measure", () => {
    const report = progressOf(input({ measures: () => false }));
    expect(proofsOf(report)).toEqual(["none", "none"]);
  });

  it("prints the measurement proof in the text report, beside the flag's state", () => {
    const report = progressOf(input({ measures: (flag) => flag === SHARED }));
    expect(renderProgress(report).split("\n")).toContain(
      `  ${SHARED}: on, measuring in local, no live run yet`,
    );
  });
});
