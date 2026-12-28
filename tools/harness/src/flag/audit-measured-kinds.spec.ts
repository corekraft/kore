import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Clock, FileSystem } from "../runtime/index.js";
import { proofAudit } from "./audit.js";
import { readManifest, type ManifestEntry } from "./manifest.js";
import { readOverlay, type Overlay } from "./overlay.js";
import { findProof } from "./proof.js";
import { proofEnvironments } from "./proof-names-switch.js";
import { readOverlays } from "./read-overlays.js";
import { fakeFileSystem } from "./flag-support.js";

vi.mock("../idea/index.js");
vi.mock("./manifest.js");
vi.mock("./overlay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./overlay.js")>()),
  readOverlay: vi.fn(),
}));
vi.mock("./proof-names-switch.js");
vi.mock("./read-overlays.js");
vi.mock("./proof.js");
vi.mock("./clearance.js");

const BASE = "/repo";
const clock: Clock = { now: () => new Date(0), sleep: () => Promise.resolve() };

const measured = (flag: string, environment = "local") => ({
  flag,
  environment,
  activatedAt: "2026-12-27T00:00:00.000Z",
  proof: "measurement",
});

const RECORD = JSON.stringify({
  activations: [
    measured("ingress-agentgateway"),
    measured("gateway-namespace"),
    measured("staged-rollout"),
  ],
});

function entry(name: string, kind: ManifestEntry["kind"]): ManifestEntry {
  return {
    name,
    kind,
    applies: ["local", "vps"],
    requires: [],
    pending: false,
    notApplicable: [],
  };
}

function overlayFor(environment: string, flag: string): Overlay {
  return {
    environment,
    path: `infra/environments/${environment}/environment.yaml`,
    text: "",
    features: { [flag]: true },
    production: environment === "vps",
  };
}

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

async function auditOf(overlay: Overlay, switchOn: boolean, record?: string) {
  switchIs(switchOn);
  vi.mocked(readOverlays).mockResolvedValue([overlay]);
  return await proofAudit(filesWith(record), clock, BASE);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(proofEnvironments).mockImplementation((_fs, _root, overlay) =>
    Promise.resolve(overlay.environment),
  );
  vi.mocked(findProof).mockResolvedValue(undefined);
  vi.mocked(readManifest).mockResolvedValue([
    entry("ingress-agentgateway", "feature"),
    entry("gateway-namespace", "environment"),
    entry("staged-rollout", "staged"),
    entry("review-delta", "harness"),
  ]);
});

describe("flag audit measures a feature or environment flag in local with the switch and its record", () => {
  it("lists a feature flag on in local as measuring when the switch is on and its record has the measurement proof", async () => {
    const audit = await auditOf(
      overlayFor("local", "ingress-agentgateway"),
      true,
      RECORD,
    );
    expect(audit.unproven).toEqual([]);
    expect(audit.measuring.map((m) => m.flag)).toEqual([
      "ingress-agentgateway",
    ]);
  });

  it("lists a feature flag on in local with no record as unproven, even with the switch on", async () => {
    const audit = await auditOf(
      overlayFor("local", "ingress-agentgateway"),
      true,
    );
    expect(audit.measuring).toEqual([]);
    expect(audit.unproven.map((u) => u.flag)).toEqual(["ingress-agentgateway"]);
  });

  it("lists a feature flag on in local with the switch off as unproven, even with its record", async () => {
    const audit = await auditOf(
      overlayFor("local", "ingress-agentgateway"),
      false,
      RECORD,
    );
    expect(audit.measuring).toEqual([]);
    expect(audit.unproven.map((u) => u.flag)).toEqual(["ingress-agentgateway"]);
  });

  it("lists an environment flag on in local as measuring with the switch and its record", async () => {
    const audit = await auditOf(
      overlayFor("local", "gateway-namespace"),
      true,
      RECORD,
    );
    expect(audit.unproven).toEqual([]);
    expect(audit.measuring.map((m) => m.flag)).toEqual(["gateway-namespace"]);
  });

  it("lists a staged flag on in local as unproven, even with the switch and its record", async () => {
    const audit = await auditOf(
      overlayFor("local", "staged-rollout"),
      true,
      RECORD,
    );
    expect(audit.measuring).toEqual([]);
    expect(audit.unproven.map((u) => u.flag)).toEqual(["staged-rollout"]);
  });

  it("lists a feature flag on in vps as unproven, even with the switch and a measurement record for vps", async () => {
    const audit = await auditOf(
      overlayFor("vps", "ingress-agentgateway"),
      true,
      JSON.stringify({
        activations: [measured("ingress-agentgateway", "vps")],
      }),
    );
    expect(audit.measuring).toEqual([]);
    expect(audit.unproven.map((u) => u.flag)).toEqual(["ingress-agentgateway"]);
  });

  it("lists a harness flag on in local as measuring with no record and the switch off, as on main", async () => {
    const audit = await auditOf(overlayFor("local", "review-delta"), false);
    expect(audit.unproven).toEqual([]);
    expect(audit.measuring.map((m) => m.flag)).toEqual(["review-delta"]);
  });
});
