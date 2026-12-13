import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Clock, FileSystem } from "../runtime/index.js";
import { auditProof } from "./audit-proof.js";
import { unprovenFlags } from "./audit.js";
import { environments, readOverlay, type Overlay } from "./overlay.js";
import { fakeFileSystem } from "./flag-support.js";

vi.mock("../idea/index.js");
vi.mock("./overlay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./overlay.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));
vi.mock("./audit-proof.js");

const BASE = "/repo";
const fs: FileSystem = fakeFileSystem();
const clock: Clock = { now: () => new Date(0), sleep: () => Promise.resolve() };
const PROOF = {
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

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(auditProof).mockResolvedValue(undefined);
});

describe("unprovenFlags reports a flag by the proof auditProof finds for it", () => {
  it("reports no problem for a flag whose proof auditProof finds in a non-prod environment", async () => {
    overlayAt(overlayFor("managed-example"));
    vi.mocked(auditProof).mockResolvedValue(PROOF);
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([]);
  });

  it("reports no problem for a prod flag whose proof auditProof finds", async () => {
    overlayAt(overlayFor("vps", true));
    vi.mocked(auditProof).mockResolvedValue(PROOF);
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([]);
  });

  it("lists a prod flag that auditProof finds no proof for, marked production", async () => {
    overlayAt(overlayFor("vps", true));
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([
      {
        flag: "a",
        environment: "vps",
        path: "infra/environments/vps/environment.yaml",
        production: true,
      },
    ]);
  });

  it("lists a non-prod flag that auditProof finds no proof for", async () => {
    overlayAt(overlayFor("managed-example"));
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([
      {
        flag: "a",
        environment: "managed-example",
        path: "infra/environments/managed-example/environment.yaml",
        production: false,
      },
    ]);
  });

  it("asks auditProof about the flag in the overlay that turns it on", async () => {
    overlayAt(overlayFor("vps", true));
    await unprovenFlags(fs, clock, BASE);
    expect(auditProof).toHaveBeenCalledWith(
      expect.objectContaining({
        base: BASE,
        overlay: expect.objectContaining({
          environment: "vps",
          production: true,
        }),
      }),
      "a",
    );
  });
});
