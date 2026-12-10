import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OutcomeRecords } from "./outcome-records.js";
import { lockJudge, scan, type Judge } from "./proof.js";
import { failedRuns, withRunGate, type FailedRuns } from "./run-gate.js";
import {
  activationProof,
  activationProofWithRunGate,
} from "./activation-gate.js";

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

const FLAG = "ingress-agentgateway";
const ENVIRONMENT = "local";
const RELEASE = { cilium: { version: "1.0.0", digest: "sha256:a" } };
const repo = { list: vi.fn(), source: vi.fn() } as unknown as OutcomeRecords;
const lockedJudge: Judge = () => undefined;
const gatedJudge: Judge = () => "gated";
const failed: FailedRuns = new Map();
const ANSWER = { proof: undefined, refused: [] };

beforeEach(() => {
  vi.mocked(lockJudge).mockReturnValue(lockedJudge);
  vi.mocked(failedRuns).mockResolvedValue(failed);
  vi.mocked(withRunGate).mockReturnValue(gatedJudge);
  vi.mocked(scan).mockResolvedValue(ANSWER);
});

describe("activationProof scans with the lock judge alone, as it did before the gate", () => {
  it("scans with the judge that lockJudge builds from the release lock, and returns its answer", async () => {
    expect(await activationProof(repo, FLAG, ENVIRONMENT, RELEASE, true)).toBe(
      ANSWER,
    );
    expect(lockJudge).toHaveBeenCalledWith(RELEASE);
    expect(scan).toHaveBeenCalledWith(
      repo,
      FLAG,
      ENVIRONMENT,
      lockedJudge,
      true,
    );
  });

  it("never reads the failed shared runs", async () => {
    await activationProof(repo, FLAG, ENVIRONMENT, undefined);
    expect(failedRuns).not.toHaveBeenCalled();
    expect(withRunGate).not.toHaveBeenCalled();
  });
});

describe("activationProofWithRunGate scans with the run gate wrapped around the lock judge", () => {
  it("reads the failed shared runs from the outcome records", async () => {
    await activationProofWithRunGate(repo, FLAG, ENVIRONMENT, RELEASE);
    expect(failedRuns).toHaveBeenCalledWith(repo);
  });

  it("wraps the lock judge with the failed shared runs it read", async () => {
    await activationProofWithRunGate(repo, FLAG, ENVIRONMENT, RELEASE);
    expect(withRunGate).toHaveBeenCalledWith(lockedJudge, failed);
  });

  it("scans with the wrapped judge and returns the scan's answer", async () => {
    expect(
      await activationProofWithRunGate(repo, FLAG, ENVIRONMENT, RELEASE, false),
    ).toBe(ANSWER);
    expect(scan).toHaveBeenCalledWith(
      repo,
      FLAG,
      ENVIRONMENT,
      gatedJudge,
      false,
    );
  });
});
