import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OutcomeRecords } from "./outcome-records.js";
import { lockJudge, scan, type ActivationProof, type Judge } from "./proof.js";
import { nonprodProof } from "./nonprod-proof.js";
import { failedRuns, withRunGate, type FailedRuns } from "./run-gate.js";
import { activationProofWithRunGate } from "./activation-gate.js";

vi.mock("./proof.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./proof.js")>()),
  lockJudge: vi.fn(),
  scan: vi.fn(),
}));
vi.mock("./run-gate.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./run-gate.js")>()),
  failedRuns: vi.fn(),
  withRunGate: vi.fn(),
}));
vi.mock("./nonprod-proof.js", () => ({ nonprodProof: vi.fn() }));

const FLAG = "ingress-agentgateway";
const ENVIRONMENT = "local";
const RELEASE = { cilium: { version: "1.0.0", digest: "sha256:a" } };
const repo: OutcomeRecords = { list: vi.fn(), source: vi.fn() };
const lockedJudge: Judge = () => undefined;
const gatedJudge: Judge = () => "gated";
const failing: FailedRuns = new Map([
  [
    "run-7",
    { flag: "other-flag", path: "docs/ideas/0002-proof.md", result: "refuted" },
  ],
]);
const ANSWER = { proof: undefined, refused: [] };
const OWN: ActivationProof = {
  proof: { idea: "0003", path: "docs/ideas/0003-proof.md", source: "live-run" },
  refused: [],
};
const NONPROD: ActivationProof = {
  proof: {
    idea: "0004",
    path: "docs/ideas/0004-proof.md",
    source: "nonprod-clearance",
  },
  refused: ["a refused nonprod run"],
};

const target = { release: RELEASE, production: false };

beforeEach(() => {
  vi.mocked(lockJudge).mockReturnValue(lockedJudge);
  vi.mocked(failedRuns).mockResolvedValue(new Map());
  vi.mocked(withRunGate).mockReturnValue(gatedJudge);
  vi.mocked(scan).mockResolvedValue(ANSWER);
  vi.mocked(nonprodProof).mockReset();
});

describe("activationProofWithRunGate wraps the lock judge only when a shared run failed", () => {
  it("reads the failed shared runs and, with none, scans with the lock judge, unwrapped", async () => {
    await activationProofWithRunGate(repo, FLAG, ENVIRONMENT, target);
    expect(failedRuns).toHaveBeenCalledWith(repo);
    expect(withRunGate).not.toHaveBeenCalled();
    expect(scan).toHaveBeenCalledWith(
      repo,
      FLAG,
      ENVIRONMENT,
      lockedJudge,
      false,
    );
  });

  it("wraps the lock judge with the failed shared runs when one failed", async () => {
    vi.mocked(failedRuns).mockResolvedValue(failing);
    await activationProofWithRunGate(repo, FLAG, ENVIRONMENT, target);
    expect(withRunGate).toHaveBeenCalledWith(lockedJudge, failing);
    expect(scan).toHaveBeenCalledWith(
      repo,
      FLAG,
      ENVIRONMENT,
      gatedJudge,
      false,
    );
  });

  it("returns the scan's answer unchanged", async () => {
    vi.mocked(failedRuns).mockResolvedValue(failing);
    expect(
      await activationProofWithRunGate(repo, FLAG, ENVIRONMENT, target),
    ).toBe(ANSWER);
  });
});

describe("activationProofWithRunGate asks the nonprod clearance for prod only, after its own scan finds no proof", () => {
  const accepted = vi.fn(() => Promise.resolve(true));
  const prod = {
    release: RELEASE,
    production: true,
    nonprodAccepted: accepted,
  };

  it("asks the nonprod clearance for a production target with no proof of its own", async () => {
    vi.mocked(nonprodProof).mockResolvedValue(NONPROD);
    expect(
      await activationProofWithRunGate(repo, FLAG, ENVIRONMENT, prod),
    ).toEqual({
      proof: NONPROD.proof,
      refused: NONPROD.refused,
    });
    expect(nonprodProof).toHaveBeenCalledWith(repo, FLAG, lockedJudge);
  });

  it("keeps its own proof and never asks the nonprod clearance", async () => {
    vi.mocked(scan).mockResolvedValue(OWN);
    expect(
      await activationProofWithRunGate(repo, FLAG, ENVIRONMENT, prod),
    ).toBe(OWN);
    expect(nonprodProof).not.toHaveBeenCalled();
  });

  it("runs no nonprod proof and adds no refusal text while nonprod-clears-prod is off", async () => {
    const REFUSED = "docs/ideas/0005-proof.md: its lock differs";
    vi.mocked(scan).mockResolvedValue({ proof: undefined, refused: [REFUSED] });
    vi.mocked(nonprodProof).mockResolvedValue(NONPROD);
    const off = {
      release: RELEASE,
      production: true,
      nonprodAccepted: vi.fn(() => Promise.resolve(false)),
    };
    expect(
      await activationProofWithRunGate(repo, FLAG, ENVIRONMENT, off),
    ).toEqual({ proof: undefined, refused: [REFUSED] });
    expect(nonprodProof).not.toHaveBeenCalled();
  });
});
