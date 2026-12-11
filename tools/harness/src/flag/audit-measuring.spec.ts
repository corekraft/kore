import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Clock, FileSystem } from "../runtime/index.js";
import { measuringLine, proofAudit } from "./audit.js";
import { readManifest } from "./manifest.js";
import type { ManifestEntry } from "./manifest.js";
import { proofEnvironments } from "./proof-names-switch.js";
import type { Overlay } from "./overlay.js";
import { readOverlays } from "./read-overlays.js";
import { findProof } from "./proof.js";
import { fakeFileSystem } from "./flag-support.js";

vi.mock("../idea/index.js");
vi.mock("./proof-names-switch.js");
vi.mock("./read-overlays.js");
vi.mock("./proof.js");
vi.mock("./clearance.js");
vi.mock("./manifest.js");

const BASE = "/repo";
const fs: FileSystem = fakeFileSystem();
const clock: Clock = { now: () => new Date(0), sleep: () => Promise.resolve() };
const FLAG = "review-delta";

function entry(kind: ManifestEntry["kind"]): ManifestEntry {
  return {
    name: FLAG,
    kind,
    applies: ["local", "vps"],
    requires: [],
    pending: false,
    notApplicable: [],
  };
}

function overlayFor(environment: string, production = false): Overlay {
  return {
    environment,
    path: `infra/environments/${environment}/environment.yaml`,
    text: "",
    features: { [FLAG]: true },
    production,
  };
}

function overlays(...byEnvironment: Overlay[]): void {
  vi.mocked(readOverlays).mockResolvedValue(byEnvironment);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(proofEnvironments).mockImplementation((_fs, _root, overlay) =>
    Promise.resolve(overlay.environment),
  );
  vi.mocked(findProof).mockResolvedValue(undefined);
});

describe("proofAudit measuring a harness flag in local", () => {
  it("lists a harness flag on in local with no outcome as measuring, not as unproven", async () => {
    vi.mocked(readManifest).mockResolvedValue([entry("harness")]);
    overlays(overlayFor("local"));
    const audit = await proofAudit(fs, clock, BASE);
    expect(audit.unproven).toEqual([]);
    expect(audit.measuring).toEqual([
      {
        flag: FLAG,
        environment: "local",
        path: "infra/environments/local/environment.yaml",
        production: false,
      },
    ]);
  });

  it("keeps a feature flag on in local with no outcome as unproven", async () => {
    vi.mocked(readManifest).mockResolvedValue([entry("feature")]);
    overlays(overlayFor("local"));
    const audit = await proofAudit(fs, clock, BASE);
    expect(audit.unproven.map((u) => u.flag)).toEqual([FLAG]);
    expect(audit.measuring).toEqual([]);
  });

  it("keeps a harness flag on in vps with no outcome as unproven", async () => {
    vi.mocked(readManifest).mockResolvedValue([entry("harness")]);
    overlays(overlayFor("vps", true));
    const audit = await proofAudit(fs, clock, BASE);
    expect(audit.unproven.map((u) => u.environment)).toEqual(["vps"]);
    expect(audit.measuring).toEqual([]);
  });

  it("does not list a harness flag in local as measuring once it has an outcome", async () => {
    vi.mocked(readManifest).mockResolvedValue([entry("harness")]);
    vi.mocked(findProof).mockResolvedValue({
      idea: "0001",
      path: "docs/ideas/0001-proof.md",
      source: "live-run",
    });
    overlays(overlayFor("local"));
    const audit = await proofAudit(fs, clock, BASE);
    expect(audit).toEqual({ unproven: [], waived: [], measuring: [] });
  });
});

describe("measuringLine", () => {
  it("says a measuring flag is not a violation, and that leaving local needs an outcome", () => {
    expect(
      measuringLine({
        flag: FLAG,
        environment: "local",
        path: "infra/environments/local/environment.yaml",
      }),
    ).toBe(
      `Flag ${FLAG} is on in local (infra/environments/local/environment.yaml) for measurement, with no verification outcome yet. That is not a violation. Leaving local needs a verification outcome.`,
    );
  });
});
