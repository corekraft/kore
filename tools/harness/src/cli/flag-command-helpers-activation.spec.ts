import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activationProof,
  activationProofWithRunGate,
  clearanceAccepted,
  clearanceProof,
  proofEnvironments,
  runGateOn,
  type Overlay,
  type ReleaseLock,
} from "../flag/index.js";
import { IdeaRepository } from "../idea/index.js";
import { activationFor, type ActivationAsk } from "./flag-command-helpers.js";
import { fakeContext } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("../judge/index.js");
vi.mock("../flag/index.js", () => ({
  activationProof: vi.fn(),
  activationProofWithRunGate: vi.fn(),
  clearanceAccepted: vi.fn(),
  clearanceProof: vi.fn(),
  proofEnvironments: vi.fn(),
  runGateOn: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const OUTCOME_ENVIRONMENTS = ["vps", "kore-vps"];
const RELEASE: ReleaseLock = {
  cilium: { version: "1.0.0", digest: "sha256:a" },
};
const PROOF = {
  idea: "0001",
  path: "docs/ideas/0001-proof.md",
  source: "live-run" as const,
};
const CLEARANCE = {
  idea: "0002",
  path: "docs/ideas/0002-proof.md",
  source: "release-gate-clearance" as const,
};

const vpsOverlay: Overlay = {
  environment: "vps",
  path: "infra/environments/vps/environment.yaml",
  text: "",
  features: { [FLAG]: false },
  production: true,
};

const ask: ActivationAsk = {
  flag: FLAG,
  environment: "vps",
  overlay: vpsOverlay,
  release: RELEASE,
};

beforeEach(() => {
  vi.mocked(proofEnvironments).mockResolvedValue(OUTCOME_ENVIRONMENTS);
  vi.mocked(clearanceAccepted).mockResolvedValue(false);
  vi.mocked(runGateOn).mockResolvedValue(false);
  vi.mocked(activationProof).mockResolvedValue({ proof: PROOF, refused: [] });
  vi.mocked(activationProofWithRunGate).mockResolvedValue({
    proof: PROOF,
    refused: [],
  });
  vi.mocked(clearanceProof).mockResolvedValue(undefined);
});

describe("activationFor asks the scan for the proof of a flag", () => {
  it("builds the outcome repository on the base the root names, with the context's clock", async () => {
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    expect(IdeaRepository).toHaveBeenCalledWith(
      context.deps.fs,
      context.deps.clock,
      "/repo",
    );
  });

  it("asks about the flag, the outcome environments, the release lock and production", async () => {
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    expect(activationProof).toHaveBeenCalledWith(
      expect.any(IdeaRepository),
      FLAG,
      OUTCOME_ENVIRONMENTS,
      RELEASE,
      true,
    );
  });

  it("reads the outcome environments the overlay names from the base", async () => {
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    expect(proofEnvironments).toHaveBeenCalledWith(
      context.deps.fs,
      "/repo",
      vpsOverlay,
    );
  });

  it("tells the scan the overlay is not production when the overlay is not", async () => {
    const { context } = fakeContext();
    await activationFor(context, "/repo", {
      ...ask,
      environment: "local",
      overlay: { ...vpsOverlay, environment: "local", production: false },
    });
    expect(activationProof).toHaveBeenCalledWith(
      expect.anything(),
      FLAG,
      OUTCOME_ENVIRONMENTS,
      RELEASE,
      false,
    );
  });

  it("returns the scan's answer unchanged, refusals included", async () => {
    const answer = { proof: undefined, refused: ["a refused live run"] };
    vi.mocked(activationProof).mockResolvedValue(answer);
    const { context } = fakeContext();
    expect(await activationFor(context, "/repo", ask)).toEqual(answer);
  });
});

describe("activationFor chooses the scan by the proof-run-gate flag", () => {
  it("reads the flag from the base", async () => {
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    expect(runGateOn).toHaveBeenCalledWith(context.deps.fs, "/repo");
  });

  it("scans without the run gate while the flag is off", async () => {
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    expect(activationProof).toHaveBeenCalledTimes(1);
    expect(activationProofWithRunGate).not.toHaveBeenCalled();
  });

  it("scans with the run gate while the flag is on, and not without it", async () => {
    vi.mocked(runGateOn).mockResolvedValue(true);
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    expect(activationProofWithRunGate).toHaveBeenCalledWith(
      expect.any(IdeaRepository),
      FLAG,
      OUTCOME_ENVIRONMENTS,
      RELEASE,
      true,
    );
    expect(activationProof).not.toHaveBeenCalled();
  });
});

describe("activationFor falls back to a clearance when the scan finds no proof", () => {
  beforeEach(() => {
    vi.mocked(activationProof).mockResolvedValue({
      proof: undefined,
      refused: [],
    });
    vi.mocked(clearanceProof).mockResolvedValue(CLEARANCE);
  });

  it("returns the clearance, asking for it by the flag and the environment", async () => {
    const { context } = fakeContext();
    expect(await activationFor(context, "/repo", ask)).toEqual({
      proof: CLEARANCE,
      refused: [],
    });
    expect(clearanceProof).toHaveBeenCalledWith(
      expect.any(IdeaRepository),
      FLAG,
      "vps",
      expect.any(Function),
    );
  });

  it("reads clearance acceptance from the base when the clearance lookup asks", async () => {
    vi.mocked(clearanceAccepted).mockResolvedValue(true);
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    const accepted = vi.mocked(clearanceProof).mock.calls[0]?.[3];
    expect(await accepted?.()).toBe(true);
    expect(clearanceAccepted).toHaveBeenCalledWith(context.deps.fs, "/repo");
  });

  it("does not look for a clearance when the scan found a proof", async () => {
    vi.mocked(activationProof).mockResolvedValue({ proof: PROOF, refused: [] });
    const { context } = fakeContext();
    expect(await activationFor(context, "/repo", ask)).toEqual({
      proof: PROOF,
      refused: [],
    });
    expect(clearanceProof).not.toHaveBeenCalled();
  });
});
