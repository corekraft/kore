import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  pickActivationProof,
  type OutcomeRecords,
  type ReleaseLock,
} from "../flag/index.js";
import { activationGate, type ProofTarget } from "./activation-gate.js";

vi.mock("../flag/index.js", () => ({
  pickActivationProof: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const RELEASE: ReleaseLock = {
  cilium: { version: "1.0.0", digest: "sha256:a" },
};
const PROOF = {
  idea: "0001",
  path: "docs/ideas/0001-proof.md",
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

beforeEach(() => {
  vi.mocked(pickActivationProof).mockResolvedValue({
    proof: PROOF,
    refused: [],
  });
});

describe("activationGate asks the shared pick for the proof of the flip", () => {
  it("asks about the flag under its environment, with the release lock and the clearance of the target", async () => {
    await activationGate(repo, target());
    expect(pickActivationProof).toHaveBeenCalledWith(
      repo,
      FLAG,
      "local",
      "local",
      expect.objectContaining({ release: RELEASE, clearance: accepted }),
    );
  });

  it("reads the outcome records under the outcome environments when they are given", async () => {
    await activationGate(
      repo,
      target({ outcomeEnvironment: ["vps", "kore-vps"] }),
    );
    expect(pickActivationProof).toHaveBeenCalledWith(
      repo,
      FLAG,
      ["vps", "kore-vps"],
      "local",
      expect.any(Object),
    );
  });

  it("passes the production flag and the nonprod acceptance through to the shared pick", async () => {
    const nonprodAccepted = vi.fn(() => Promise.resolve(true));
    await activationGate(
      repo,
      target({ production: true, release: undefined, nonprodAccepted }),
    );
    expect(pickActivationProof).toHaveBeenCalledWith(
      repo,
      FLAG,
      "local",
      "local",
      expect.objectContaining({
        production: true,
        release: undefined,
        nonprodAccepted,
      }),
    );
  });

  it("returns the shared pick's answer unchanged, refusals included", async () => {
    const answer = { proof: undefined, refused: ["a refused live run"] };
    vi.mocked(pickActivationProof).mockResolvedValue(answer);
    expect(await activationGate(repo, target())).toEqual(answer);
  });
});
