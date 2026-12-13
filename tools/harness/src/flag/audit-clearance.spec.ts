import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Clock, FileSystem } from "../runtime/index.js";
import { clearanceAccepted, nonprodClearanceAccepted } from "./clearance.js";
import { unprovenFlags } from "./audit.js";
import { nonprodProof } from "./nonprod-proof.js";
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
vi.mock("./nonprod-proof.js");

const BASE = "/repo";
const fs: FileSystem = fakeFileSystem();
const clock: Clock = { now: () => new Date(0), sleep: () => Promise.resolve() };
const CLEARANCE = {
  idea: "0003",
  path: "docs/ideas/0003-proof.md",
  source: "release-gate-clearance" as const,
};
const NONPROD_RUN = {
  idea: "0004",
  path: "docs/ideas/0004-proof.md",
  source: "nonprod-clearance" as const,
};

function overlayFor(
  environment: string,
  production = false,
  flag = "a",
): Overlay {
  return {
    environment,
    path: `infra/environments/${environment}/environment.yaml`,
    text: "",
    features: { [flag]: true },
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

function nonprodRunWhen(clears: boolean, proven = true): void {
  vi.mocked(nonprodClearanceAccepted).mockResolvedValue(clears);
  vi.mocked(nonprodProof).mockResolvedValue({
    proof: proven ? NONPROD_RUN : undefined,
    refused: [],
  });
}

beforeEach(() => {
  vi.mocked(findProof).mockResolvedValue(undefined);
  vi.mocked(clearanceProof).mockResolvedValue(undefined);
  vi.mocked(nonprodClearanceAccepted).mockResolvedValue(false);
  vi.mocked(nonprodProof).mockResolvedValue({ proof: undefined, refused: [] });
  vi.mocked(nonprodProof).mockClear();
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

describe("unprovenFlags under a confirmed nonprod live run for prod (ADR 0268)", () => {
  it("reports no problem for a prod flag when nonprod-clears-prod is on", async () => {
    overlayAt(overlayFor("vps", true));
    nonprodRunWhen(true);
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([]);
  });

  it("lists the prod flag when nonprod-clears-prod is off, and reads no nonprod run", async () => {
    overlayAt(overlayFor("vps", true));
    nonprodRunWhen(false);
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([
      {
        flag: "a",
        environment: "vps",
        path: "infra/environments/vps/environment.yaml",
        production: true,
      },
    ]);
    expect(nonprodProof).not.toHaveBeenCalled();
  });

  it("reports no problem for a prod flag that needs a public name, as flag activate accepts it", async () => {
    overlayAt(overlayFor("vps", true, "public-ingress-example"));
    nonprodRunWhen(true);
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([]);
  });

  it("lists the prod flag when no outcome exists at all", async () => {
    overlayAt(overlayFor("vps", true));
    nonprodRunWhen(true, false);
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([
      {
        flag: "a",
        environment: "vps",
        path: "infra/environments/vps/environment.yaml",
        production: true,
      },
    ]);
  });

  it("gives a flag on in nonprod the same result as before, and reads no nonprod run", async () => {
    overlayAt(overlayFor("nonprod"));
    nonprodRunWhen(true);
    expect(await unprovenFlags(fs, clock, BASE)).toEqual([
      {
        flag: "a",
        environment: "nonprod",
        path: "infra/environments/nonprod/environment.yaml",
        production: false,
      },
    ]);
    expect(nonprodProof).not.toHaveBeenCalled();
  });
});
