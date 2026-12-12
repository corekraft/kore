import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderCharts } from "../flag/index.js";
import { renderSection } from "./model.js";
import { outcome } from "./outcome-support.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  renderCharts: vi.fn(),
}));

const CHART = {
  name: "kore-platform-config",
  version: "0.0.0-beaff41bca0e",
  digest: `sha256:${"c".repeat(64)}`,
};
const BUILD = "a".repeat(40);
const WIRING = `proof-provenance on; features sha256:${"b".repeat(64)}`;

beforeEach(() => {
  vi.mocked(renderCharts).mockReturnValue("RENDERED");
});

describe("renderSection", () => {
  it("renders the outcome section exactly, with the date it was recorded", () => {
    expect(renderSection(outcome(), "2026-11-14")).toBe(
      [
        "## Outcome",
        "",
        "- Result: confirmed",
        "- Kind: experiment",
        "- Source: comparison",
        "- Evidence: kore local up p50 41s before, 29s after",
        "- Recorded: 2026-11-14",
        "",
        "Up time fell from 41s to 29s.",
      ].join("\n"),
    );
  });

  it("puts the flag and environment lines after the source, and only for a flag outcome", () => {
    const flagged = outcome({
      kind: "verification",
      source: "live-run",
      flag: { name: "ingress-agentgateway", environment: "local" },
    });
    expect(renderSection(flagged, "2026-11-14")).toBe(
      [
        "## Outcome",
        "",
        "- Result: confirmed",
        "- Kind: verification",
        "- Source: live-run",
        "- Flag: ingress-agentgateway",
        "- Environment: local",
        "- Evidence: kore local up p50 41s before, 29s after",
        "- Recorded: 2026-11-14",
        "",
        "Up time fell from 41s to 29s.",
      ].join("\n"),
    );
  });
});

describe("renderSection run", () => {
  it("puts the run line after the environment line, and only when a run is named", () => {
    const flagged = outcome({
      kind: "verification",
      source: "live-run",
      flag: { name: "ingress-agentgateway", environment: "local" },
      run: "run-2026-12-10",
    });
    expect(renderSection(flagged, "2026-11-14")).toBe(
      [
        "## Outcome",
        "",
        "- Result: confirmed",
        "- Kind: verification",
        "- Source: live-run",
        "- Flag: ingress-agentgateway",
        "- Environment: local",
        "- Run: run-2026-12-10",
        "- Evidence: kore local up p50 41s before, 29s after",
        "- Recorded: 2026-11-14",
        "",
        "Up time fell from 41s to 29s.",
      ].join("\n"),
    );
  });
});

describe("renderSection provenance", () => {
  it("puts the build, wiring and path lines after the charts and before the evidence", () => {
    const proven = outcome({
      kind: "verification",
      source: "live-run",
      flag: { name: "proof-provenance", environment: "local" },
      lock: { kind: "release", charts: [CHART] },
      provenance: { build: BUILD, wiring: WIRING, path: "flagged_export" },
    });
    expect(renderSection(proven, "2026-11-14")).toBe(
      [
        "## Outcome",
        "",
        "- Result: confirmed",
        "- Kind: verification",
        "- Source: live-run",
        "- Flag: proof-provenance",
        "- Environment: local",
        "- Lock: release",
        "- Charts: RENDERED",
        `- Build: ${BUILD}`,
        `- Wiring: ${WIRING}`,
        "- Path: flagged_export",
        "- Evidence: kore local up p50 41s before, 29s after",
        "- Recorded: 2026-11-14",
        "",
        "Up time fell from 41s to 29s.",
      ].join("\n"),
    );
  });

  it("renders no provenance line for an outcome that carries none", () => {
    const plain = renderSection(
      outcome({
        kind: "verification",
        source: "live-run",
        flag: { name: "proof-provenance", environment: "local" },
      }),
      "2026-11-14",
    );
    expect(plain).not.toMatch(/^- (Build|Wiring|Path):/m);
  });
});
