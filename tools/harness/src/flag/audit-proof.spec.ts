import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IdeaRepository } from "../idea/index.js";
import type { FileSystem } from "../runtime/index.js";
import { auditProof } from "./audit-proof.js";
import { NO_SOURCES } from "./app-windows.js";
import { clearanceAccepted, nonprodClearanceAccepted } from "./clearance.js";
import { nonprodProof } from "./nonprod-proof.js";
import { clearanceProof, findProof } from "./proof.js";
import type { Overlay } from "./overlay.js";
import { fakeFileSystem } from "./flag-support.js";

vi.mock("./proof.js");
vi.mock("./clearance.js");
vi.mock("./nonprod-proof.js");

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

function overlayFor(production: boolean): Overlay {
  return {
    environment: "vps",
    path: "infra/environments/vps/environment.yaml",
    text: "",
    features: { [FLAG]: true },
    production,
  };
}

function proofFor(overlay: Overlay) {
  return auditProof(
    { fs, repo, base: BASE, overlay, names: "vps", sources: NO_SOURCES },
    FLAG,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(findProof).mockResolvedValue(undefined);
  vi.mocked(clearanceProof).mockResolvedValue(undefined);
  vi.mocked(clearanceAccepted).mockResolvedValue(true);
  vi.mocked(nonprodClearanceAccepted).mockResolvedValue(false);
  vi.mocked(nonprodProof).mockResolvedValue({ proof: undefined, refused: [] });
});

describe("auditProof finds a flag's proof in order", () => {
  it("returns the flag's own proof before it reads any nonprod run or clearance", async () => {
    vi.mocked(findProof).mockResolvedValue(OWN);
    expect(await proofFor(overlayFor(true))).toEqual(OWN);
    expect(nonprodProof).not.toHaveBeenCalled();
    expect(clearanceProof).not.toHaveBeenCalled();
  });

  it("counts a confirmed nonprod run for a prod overlay while nonprod-clears-prod is on", async () => {
    vi.mocked(nonprodClearanceAccepted).mockResolvedValue(true);
    vi.mocked(nonprodProof).mockResolvedValue({
      proof: NONPROD_RUN,
      refused: [],
    });
    expect(await proofFor(overlayFor(true))).toEqual(NONPROD_RUN);
    expect(clearanceProof).not.toHaveBeenCalled();
  });

  it("reads no nonprod run for a prod overlay while nonprod-clears-prod is off", async () => {
    vi.mocked(nonprodClearanceAccepted).mockResolvedValue(false);
    expect(await proofFor(overlayFor(true))).toBeUndefined();
    expect(nonprodProof).not.toHaveBeenCalled();
  });

  it("reads no nonprod run for an overlay that is not production", async () => {
    vi.mocked(nonprodClearanceAccepted).mockResolvedValue(true);
    vi.mocked(nonprodProof).mockResolvedValue({
      proof: NONPROD_RUN,
      refused: [],
    });
    expect(await proofFor(overlayFor(false))).toBeUndefined();
    expect(nonprodClearanceAccepted).not.toHaveBeenCalled();
    expect(nonprodProof).not.toHaveBeenCalled();
  });

  it("falls back to a release-gate clearance when no nonprod run is confirmed", async () => {
    vi.mocked(nonprodClearanceAccepted).mockResolvedValue(true);
    vi.mocked(clearanceProof).mockResolvedValue(CLEARANCE);
    expect(await proofFor(overlayFor(true))).toEqual(CLEARANCE);
  });
});
