import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OutcomeRecords } from "./outcome-records.js";
import {
  clearanceProof,
  lockJudge,
  scan,
  type ActivationProof,
  type Judge,
} from "./proof.js";
import { nonprodProof } from "./nonprod-proof.js";
import { failedRuns, withRunGate, type FailedRuns } from "./run-gate.js";
import { pickActivationProof } from "./activation-gate.js";

vi.mock("./proof.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./proof.js")>()),
  clearanceProof: vi.fn(),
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
const ENVIRONMENT = "vps";
const OUTCOME_ENVIRONMENTS = ["vps", "kore-vps"];
const RELEASE = { cilium: { version: "1.0.0", digest: "sha256:a" } };
const REASON = "docs/ideas/0005-proof.md: its main-lock charts differ";
const NONPROD_REASON = "docs/ideas/0009-proof.md: a refused nonprod run";
const repo: OutcomeRecords = { list: vi.fn(), source: vi.fn() };
const lockedJudge: Judge = () => undefined;
const gatedJudge: Judge = () => "gated";
const failing: FailedRuns = new Map([
  [
    "run-7",
    { flag: "other-flag", path: "docs/ideas/0002-proof.md", result: "refuted" },
  ],
]);
const accepted = vi.fn(() => Promise.resolve(true));
const ANSWER = { proof: undefined, refused: [] };
const OWN: ActivationProof = {
  proof: { idea: "0003", path: "docs/ideas/0003-proof.md", source: "live-run" },
  refused: [],
};
const CLEARED = {
  idea: "0006",
  path: "docs/ideas/0006-proof.md",
  source: "release-gate-clearance" as const,
};
const NONPROD: ActivationProof = {
  proof: {
    idea: "0004",
    path: "docs/ideas/0004-proof.md",
    source: "nonprod-clearance",
  },
  refused: [NONPROD_REASON],
};

const local = { release: RELEASE, production: false, clearance: accepted };
const prod = {
  release: RELEASE,
  production: true,
  nonprodAccepted: vi.fn(() => Promise.resolve(true)),
  clearance: accepted,
};

beforeEach(() => {
  vi.mocked(lockJudge).mockReturnValue(lockedJudge);
  vi.mocked(failedRuns).mockResolvedValue(new Map());
  vi.mocked(withRunGate).mockReturnValue(gatedJudge);
  vi.mocked(scan).mockResolvedValue(ANSWER);
  vi.mocked(clearanceProof).mockResolvedValue(undefined);
  vi.mocked(nonprodProof).mockReset();
  accepted.mockClear();
  prod.nonprodAccepted.mockResolvedValue(true);
});

describe("pickActivationProof returns the proof of its own scan first", () => {
  it("returns the scan's proof and asks neither clearance nor nonprod", async () => {
    vi.mocked(scan).mockResolvedValue(OWN);
    expect(
      await pickActivationProof(
        repo,
        FLAG,
        OUTCOME_ENVIRONMENTS,
        ENVIRONMENT,
        prod,
      ),
    ).toEqual(OWN);
    expect(clearanceProof).not.toHaveBeenCalled();
    expect(nonprodProof).not.toHaveBeenCalled();
  });

  it("wraps the lock judge with the failed shared runs when one failed", async () => {
    vi.mocked(failedRuns).mockResolvedValue(failing);
    await pickActivationProof(
      repo,
      FLAG,
      OUTCOME_ENVIRONMENTS,
      ENVIRONMENT,
      local,
    );
    expect(withRunGate).toHaveBeenCalledWith(lockedJudge, failing);
    expect(scan).toHaveBeenCalledWith(
      repo,
      FLAG,
      OUTCOME_ENVIRONMENTS,
      gatedJudge,
      false,
    );
  });

  it("reads the scan under the outcome environments and the lock judge when no shared run failed", async () => {
    await pickActivationProof(
      repo,
      FLAG,
      OUTCOME_ENVIRONMENTS,
      ENVIRONMENT,
      local,
    );
    expect(withRunGate).not.toHaveBeenCalled();
    expect(scan).toHaveBeenCalledWith(
      repo,
      FLAG,
      OUTCOME_ENVIRONMENTS,
      lockedJudge,
      false,
    );
  });

  it("passes the production flag through to the scan", async () => {
    await pickActivationProof(repo, FLAG, "local", "local", {
      release: undefined,
      production: true,
      clearance: accepted,
    });
    expect(scan).toHaveBeenCalledWith(repo, FLAG, "local", lockedJudge, true);
  });
});

describe("pickActivationProof asks the clearance when no run counts", () => {
  it("returns the clearance and keeps the scan's refusals", async () => {
    vi.mocked(scan).mockResolvedValue({ proof: undefined, refused: [REASON] });
    vi.mocked(clearanceProof).mockResolvedValue(CLEARED);
    expect(
      await pickActivationProof(
        repo,
        FLAG,
        OUTCOME_ENVIRONMENTS,
        ENVIRONMENT,
        local,
      ),
    ).toEqual({ proof: CLEARED, refused: [REASON] });
  });

  it("asks the clearance under the bare environment with the target's acceptance", async () => {
    await pickActivationProof(
      repo,
      FLAG,
      OUTCOME_ENVIRONMENTS,
      ENVIRONMENT,
      local,
    );
    expect(clearanceProof).toHaveBeenCalledWith(
      repo,
      FLAG,
      ENVIRONMENT,
      accepted,
    );
  });

  it("returns no proof and keeps the refusals when the clearance does not count either", async () => {
    vi.mocked(scan).mockResolvedValue({ proof: undefined, refused: [REASON] });
    expect(
      await pickActivationProof(
        repo,
        FLAG,
        OUTCOME_ENVIRONMENTS,
        ENVIRONMENT,
        local,
      ),
    ).toEqual({ proof: undefined, refused: [REASON] });
  });
});

describe("pickActivationProof asks nonprod before the clearance, for a production target only", () => {
  it("returns the nonprod proof and never asks the clearance", async () => {
    vi.mocked(scan).mockResolvedValue({ proof: undefined, refused: [REASON] });
    vi.mocked(nonprodProof).mockResolvedValue(NONPROD);
    vi.mocked(clearanceProof).mockResolvedValue(CLEARED);
    expect(
      await pickActivationProof(
        repo,
        FLAG,
        OUTCOME_ENVIRONMENTS,
        ENVIRONMENT,
        prod,
      ),
    ).toEqual({ proof: NONPROD.proof, refused: [REASON, NONPROD_REASON] });
    expect(clearanceProof).not.toHaveBeenCalled();
  });

  it("asks the clearance when nonprod finds no proof, keeping both refusals", async () => {
    vi.mocked(scan).mockResolvedValue({ proof: undefined, refused: [REASON] });
    vi.mocked(nonprodProof).mockResolvedValue({
      proof: undefined,
      refused: [NONPROD_REASON],
    });
    vi.mocked(clearanceProof).mockResolvedValue(CLEARED);
    expect(
      await pickActivationProof(
        repo,
        FLAG,
        OUTCOME_ENVIRONMENTS,
        ENVIRONMENT,
        prod,
      ),
    ).toEqual({ proof: CLEARED, refused: [REASON, NONPROD_REASON] });
  });

  it("asks nonprod with the failed shared runs gating the lock judge", async () => {
    vi.mocked(failedRuns).mockResolvedValue(failing);
    vi.mocked(scan).mockResolvedValue({ proof: undefined, refused: [] });
    vi.mocked(nonprodProof).mockResolvedValue({
      proof: undefined,
      refused: [],
    });
    await pickActivationProof(
      repo,
      FLAG,
      OUTCOME_ENVIRONMENTS,
      ENVIRONMENT,
      prod,
    );
    expect(nonprodProof).toHaveBeenCalledWith(repo, FLAG, gatedJudge);
  });
});

describe("pickActivationProof skips nonprod while nonprod-clears-prod is off or the target is not production", () => {
  it("runs no nonprod proof and adds no refusal text while nonprod-clears-prod is off", async () => {
    vi.mocked(scan).mockResolvedValue({ proof: undefined, refused: [REASON] });
    vi.mocked(nonprodProof).mockResolvedValue(NONPROD);
    const off = {
      ...prod,
      nonprodAccepted: vi.fn(() => Promise.resolve(false)),
    };
    expect(
      await pickActivationProof(
        repo,
        FLAG,
        OUTCOME_ENVIRONMENTS,
        ENVIRONMENT,
        off,
      ),
    ).toEqual({ proof: undefined, refused: [REASON] });
    expect(nonprodProof).not.toHaveBeenCalled();
  });

  it("runs no nonprod proof for a target that is not production", async () => {
    await pickActivationProof(
      repo,
      FLAG,
      OUTCOME_ENVIRONMENTS,
      ENVIRONMENT,
      local,
    );
    expect(nonprodProof).not.toHaveBeenCalled();
  });
});
