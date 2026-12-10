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

beforeEach(() => {
  vi.mocked(lockJudge).mockReturnValue(lockedJudge);
  vi.mocked(failedRuns).mockResolvedValue(new Map());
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

describe("activationProofWithRunGate wraps the lock judge only when a shared run failed", () => {
  const target = (gateOn: () => Promise<boolean>) => ({
    release: RELEASE,
    production: false,
    gateOn,
  });

  it("reads the failed shared runs from the outcome records", async () => {
    await activationProofWithRunGate(
      repo,
      FLAG,
      ENVIRONMENT,
      target(async () => true),
    );
    expect(failedRuns).toHaveBeenCalledWith(repo);
  });

  it("asks the gate flag only when a shared run failed, and scans with the lock judge when none did", async () => {
    const gateOn = vi.fn(async () => true);
    await activationProofWithRunGate(repo, FLAG, ENVIRONMENT, target(gateOn));
    expect(gateOn).not.toHaveBeenCalled();
    expect(withRunGate).not.toHaveBeenCalled();
    expect(scan).toHaveBeenCalledWith(
      repo,
      FLAG,
      ENVIRONMENT,
      lockedJudge,
      false,
    );
  });

  it("wraps the lock judge with the failed shared runs while the gate is on", async () => {
    vi.mocked(failedRuns).mockResolvedValue(failing);
    await activationProofWithRunGate(
      repo,
      FLAG,
      ENVIRONMENT,
      target(async () => true),
    );
    expect(withRunGate).toHaveBeenCalledWith(lockedJudge, failing);
    expect(scan).toHaveBeenCalledWith(
      repo,
      FLAG,
      ENVIRONMENT,
      gatedJudge,
      false,
    );
  });

  it("scans with the lock judge, unwrapped, while the gate is off", async () => {
    vi.mocked(failedRuns).mockResolvedValue(failing);
    expect(
      await activationProofWithRunGate(
        repo,
        FLAG,
        ENVIRONMENT,
        target(async () => false),
      ),
    ).toBe(ANSWER);
    expect(withRunGate).not.toHaveBeenCalled();
    expect(scan).toHaveBeenCalledWith(
      repo,
      FLAG,
      ENVIRONMENT,
      lockedJudge,
      false,
    );
  });
});
