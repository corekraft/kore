import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activationProof,
  clearanceProof,
  lockJudge,
  nonprodProof,
  type OutcomeRecords,
  type ReleaseLock,
} from "../flag/index.js";
import { activationGate, type ProofTarget } from "./activation-gate.js";

vi.mock("../flag/index.js", () => ({
  activationProof: vi.fn(),
  clearanceProof: vi.fn(),
  lockJudge: vi.fn(),
  nonprodProof: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const REASON =
  "docs/ideas/0001-proof.md: its main-lock charts differ from the release lock: cilium (version 9.9.9, release lock 1.0.0)";
const RELEASE: ReleaseLock = {
  cilium: { version: "1.0.0", digest: "sha256:a" },
};
const PROOF = {
  idea: "0001",
  path: "docs/ideas/0001-proof.md",
  source: "live-run" as const,
};
const CLEARED = {
  idea: "0002",
  path: "docs/ideas/0002-proof.md",
  source: "live-run" as const,
};

const repo = { tag: "outcome repository" } as unknown as OutcomeRecords;
const accepted = vi.fn(() => Promise.resolve(false));

function target(overrides: Partial<ProofTarget> = {}): ProofTarget {
  return {
    flag: FLAG,
    environment: "local",
    release: RELEASE,
    production: false,
    accepted,
    ...overrides,
  };
}

const NONPROD_REASON = "docs/ideas/0009-proof.md: a refused nonprod run";
const NONPROD_PROOF = {
  idea: "0009",
  path: "docs/ideas/0009-proof.md",
  source: "nonprod-clearance" as const,
};
const JUDGE = () => undefined;

beforeEach(() => {
  vi.mocked(activationProof).mockResolvedValue({ proof: PROOF, refused: [] });
  vi.mocked(clearanceProof).mockResolvedValue(undefined);
  vi.mocked(lockJudge).mockReturnValue(JUDGE);
  vi.mocked(nonprodProof).mockReset();
});

describe("activationGate returns a live run that counts", () => {
  it("returns the live proof and never asks for clearance", async () => {
    expect(await activationGate(repo, target())).toEqual({
      proof: PROOF,
      refused: [],
    });
    expect(clearanceProof).not.toHaveBeenCalled();
  });
});

describe("activationGate falls back to clearance when no live run counts", () => {
  it("asks clearance about the flag in its environment and keeps the refusals", async () => {
    vi.mocked(activationProof).mockResolvedValue({
      proof: undefined,
      refused: [REASON],
    });
    vi.mocked(clearanceProof).mockResolvedValue(CLEARED);
    expect(await activationGate(repo, target())).toEqual({
      proof: CLEARED,
      refused: [REASON],
    });
    expect(clearanceProof).toHaveBeenCalledWith(repo, FLAG, "local", accepted);
  });

  it("returns no proof and keeps the refusals when clearance does not count either", async () => {
    vi.mocked(activationProof).mockResolvedValue({
      proof: undefined,
      refused: [REASON],
    });
    vi.mocked(clearanceProof).mockResolvedValue(undefined);
    expect(await activationGate(repo, target())).toEqual({
      proof: undefined,
      refused: [REASON],
    });
  });

  it("asks clearance under the environment even when the live run is read from outcome environments", async () => {
    vi.mocked(activationProof).mockResolvedValue({
      proof: undefined,
      refused: [],
    });
    await activationGate(
      repo,
      target({ outcomeEnvironment: ["vps", "kore-vps"] }),
    );
    expect(clearanceProof).toHaveBeenCalledWith(repo, FLAG, "local", accepted);
  });
});

describe("activationGate reads the live run under the names it is given", () => {
  it("reads the live run under the outcome environments when they are given", async () => {
    await activationGate(
      repo,
      target({ outcomeEnvironment: ["vps", "kore-vps"] }),
    );
    expect(activationProof).toHaveBeenCalledWith(
      repo,
      FLAG,
      ["vps", "kore-vps"],
      RELEASE,
      false,
    );
  });

  it("reads the live run under the environment alone when no outcome environments are given", async () => {
    await activationGate(repo, target());
    expect(activationProof).toHaveBeenCalledWith(
      repo,
      FLAG,
      "local",
      RELEASE,
      false,
    );
  });

  it("passes the production flag through to the live-run reading", async () => {
    await activationGate(
      repo,
      target({ production: true, release: undefined }),
    );
    expect(activationProof).toHaveBeenCalledWith(
      repo,
      FLAG,
      "local",
      undefined,
      true,
    );
  });
});

describe("activationGate asks the nonprod clearance for a production flip only while nonprod-clears-prod is on", () => {
  it("runs no nonprod proof and adds no refusal text for a prod flip while the flag is off", async () => {
    vi.mocked(activationProof).mockResolvedValue({
      proof: undefined,
      refused: [REASON],
    });
    vi.mocked(nonprodProof).mockResolvedValue({
      proof: undefined,
      refused: [NONPROD_REASON],
    });
    const off = target({
      production: true,
      release: undefined,
      nonprodAccepted: vi.fn(() => Promise.resolve(false)),
    });
    expect(await activationGate(repo, off)).toEqual({
      proof: undefined,
      refused: [REASON],
    });
    expect(nonprodProof).not.toHaveBeenCalled();
  });

  it("asks the nonprod clearance with the lock judge while the flag is on", async () => {
    vi.mocked(activationProof).mockResolvedValue({
      proof: undefined,
      refused: [REASON],
    });
    vi.mocked(nonprodProof).mockResolvedValue({
      proof: NONPROD_PROOF,
      refused: [],
    });
    const on = target({
      production: true,
      release: undefined,
      nonprodAccepted: vi.fn(() => Promise.resolve(true)),
    });
    expect(await activationGate(repo, on)).toEqual({
      proof: NONPROD_PROOF,
      refused: [REASON],
    });
    expect(nonprodProof).toHaveBeenCalledWith(repo, FLAG, JUDGE);
  });
});
