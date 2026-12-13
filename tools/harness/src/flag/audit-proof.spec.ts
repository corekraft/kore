import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IdeaRepository } from "../idea/index.js";
import type { FileSystem } from "../runtime/index.js";
import { auditProof, type AuditTarget } from "./audit-proof.js";
import { activationProofWithRunGate } from "./activation-gate.js";
import { NO_SOURCES } from "./app-windows.js";
import { clearanceAccepted, nonprodClearanceAccepted } from "./clearance.js";
import { clearanceProof, findProof } from "./proof.js";
import type { Overlay } from "./overlay.js";
import { fakeFileSystem } from "./flag-support.js";

vi.mock("./activation-gate.js");
vi.mock("./proof.js");
vi.mock("./clearance.js");

const BASE = "/repo";
const FLAG = "a";
const fs: FileSystem = fakeFileSystem();
const repo = {} as IdeaRepository;
const OWN = {
  idea: "0001",
  path: "docs/ideas/0001-proof.md",
  source: "live-run" as const,
};
const NONPROD_RUN = {
  idea: "0004",
  path: "docs/ideas/0004-proof.md",
  source: "nonprod-clearance" as const,
};
const CLEARANCE = {
  idea: "0003",
  path: "docs/ideas/0003-proof.md",
  source: "release-gate-clearance" as const,
};

function overlayFor(production: boolean, flag = FLAG): Overlay {
  return {
    environment: "vps",
    path: "infra/environments/vps/environment.yaml",
    text: "",
    features: { [flag]: true },
    production,
  };
}

function targetFor(overlay: Overlay): AuditTarget {
  return {
    fs,
    repo,
    base: BASE,
    overlay,
    names: "vps",
    sources: NO_SOURCES,
  };
}

function nonprodRunWhen(clears: boolean, proven = true): void {
  vi.mocked(nonprodClearanceAccepted).mockResolvedValue(clears);
  vi.mocked(activationProofWithRunGate).mockResolvedValue({
    proof: proven ? NONPROD_RUN : undefined,
    refused: [],
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(findProof).mockResolvedValue(undefined);
  vi.mocked(clearanceProof).mockResolvedValue(undefined);
  vi.mocked(clearanceAccepted).mockResolvedValue(true);
  vi.mocked(activationProofWithRunGate).mockResolvedValue({
    proof: undefined,
    refused: [],
  });
});

describe("auditProof returns the proof of a flag in order", () => {
  it("returns the flag's own proof before it reads any nonprod run or clearance", async () => {
    vi.mocked(findProof).mockResolvedValue(OWN);
    expect(await auditProof(targetFor(overlayFor(true)), FLAG)).toEqual(OWN);
    expect(activationProofWithRunGate).not.toHaveBeenCalled();
    expect(clearanceProof).not.toHaveBeenCalled();
  });

  it("counts a confirmed nonprod run for a prod overlay while nonprod-clears-prod is on", async () => {
    nonprodRunWhen(true);
    expect(await auditProof(targetFor(overlayFor(true)), FLAG)).toEqual(
      NONPROD_RUN,
    );
    expect(clearanceProof).not.toHaveBeenCalled();
  });

  it("counts no nonprod run for a prod overlay while nonprod-clears-prod is off", async () => {
    nonprodRunWhen(false);
    expect(await auditProof(targetFor(overlayFor(true)), FLAG)).toBeUndefined();
    expect(nonprodClearanceAccepted).toHaveBeenCalledWith(fs, BASE);
    expect(activationProofWithRunGate).not.toHaveBeenCalled();
  });

  it("reads no nonprod run for an overlay that is not production", async () => {
    nonprodRunWhen(true);
    expect(
      await auditProof(targetFor(overlayFor(false)), FLAG),
    ).toBeUndefined();
    expect(activationProofWithRunGate).not.toHaveBeenCalled();
    expect(nonprodClearanceAccepted).not.toHaveBeenCalled();
  });

  it("passes a flag that needs a public name to the same nonprod gate as any other flag", async () => {
    const PUBLIC = "public-ingress-example";
    nonprodRunWhen(true);
    expect(
      await auditProof(targetFor(overlayFor(true, PUBLIC)), PUBLIC),
    ).toEqual(NONPROD_RUN);
    expect(activationProofWithRunGate).toHaveBeenCalledWith(
      repo,
      PUBLIC,
      "vps",
      expect.objectContaining({ release: undefined, production: true }),
    );
  });

  it("falls back to a release-gate clearance when no nonprod run is confirmed", async () => {
    nonprodRunWhen(true, false);
    vi.mocked(clearanceProof).mockResolvedValue(CLEARANCE);
    expect(await auditProof(targetFor(overlayFor(true)), FLAG)).toEqual(
      CLEARANCE,
    );
  });

  it("gives no clearance in a production overlay while no local overlay accepts one", async () => {
    vi.mocked(clearanceAccepted).mockResolvedValue(false);
    vi.mocked(clearanceProof).mockImplementation(
      async (_r, _f, _e, accepted) =>
        (await accepted()) ? CLEARANCE : undefined,
    );
    expect(await auditProof(targetFor(overlayFor(true)), FLAG)).toBeUndefined();
  });
});
