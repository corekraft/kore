import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Clock, FileSystem } from "../runtime/index.js";
import { clearanceAccepted } from "./clearance.js";
import { unprovenFlags } from "./audit.js";
import { clearanceProof, findProof } from "./proof.js";
import { environments, readOverlay, type Overlay } from "./overlay.js";
import { fakeFileSystem } from "./flag-support.js";

vi.mock("../idea/index.js");
vi.mock("./overlay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./overlay.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));
vi.mock("./proof.js");
vi.mock("./clearance.js");

const BASE = "/repo";
const fs: FileSystem = fakeFileSystem();
const clock: Clock = { now: () => new Date(0), sleep: () => Promise.resolve() };
const CLEARANCE = {
  idea: "0003",
  path: "docs/ideas/0003-proof.md",
  source: "release-gate-clearance" as const,
};

function overlayFor(environment: string, production = false): Overlay {
  return {
    environment,
    path: `infra/environments/${environment}/environment.yaml`,
    text: "",
    features: { a: true },
    production,
  };
}

function overlayAt(overlay: Overlay): void {
  vi.mocked(environments).mockResolvedValue([overlay.environment]);
  vi.mocked(readOverlay).mockResolvedValue(overlay);
}

function clearanceWhen(accepted: boolean): void {
  vi.mocked(clearanceAccepted).mockResolvedValue(accepted);
  vi.mocked(clearanceProof).mockImplementation(
    async (_repo, _flag, _environment, flagOn) =>
      (await flagOn()) ? CLEARANCE : undefined,
  );
}

beforeEach(() => {
  vi.mocked(findProof).mockResolvedValue(undefined);
  vi.mocked(clearanceProof).mockResolvedValue(undefined);
});

describe("unprovenFlags under a release-gate clearance (ADR 0188)", () => {
  it("passes a flag that is on under an accepted clearance in a non-local environment", async () => {
    overlayAt(overlayFor("managed-example"));
    vi.mocked(clearanceProof).mockResolvedValue(CLEARANCE);
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([]);
  });

  it("passes such a clearance in a production environment too, as activation does", async () => {
    overlayAt(overlayFor("vps", true));
    clearanceWhen(true);
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([]);
  });

  it("lists the flag when no local overlay accepts a clearance, as before", async () => {
    overlayAt(overlayFor("managed-example"));
    clearanceWhen(false);
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([
      {
        flag: "a",
        environment: "managed-example",
        path: "infra/environments/managed-example/environment.yaml",
        production: false,
      },
    ]);
  });
});
