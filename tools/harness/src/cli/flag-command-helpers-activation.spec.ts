import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearanceAccepted,
  pickActivationProof,
  proofEnvironments,
  type Overlay,
  type ReleaseLock,
} from "../flag/index.js";
import { IdeaRepository } from "../idea/index.js";
import { activationFor, type ActivationAsk } from "./flag-command-helpers.js";
import { fakeContext } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("../judge/index.js");
vi.mock("../flag/index.js", () => ({
  pickActivationProof: vi.fn(),
  clearanceAccepted: vi.fn(),
  proofEnvironments: vi.fn(),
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
  vi.mocked(pickActivationProof).mockResolvedValue({
    proof: PROOF,
    refused: [],
  });
});

describe("activationFor asks the shared pick for the proof of a flag", () => {
  it("builds the outcome repository on the base the root names, with the context's clock", async () => {
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    expect(IdeaRepository).toHaveBeenCalledWith(
      context.deps.fs,
      context.deps.clock,
      "/repo",
    );
  });

  it("asks about the flag, the outcome environments, the environment, the release lock and production", async () => {
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    expect(pickActivationProof).toHaveBeenCalledWith(
      expect.any(IdeaRepository),
      FLAG,
      OUTCOME_ENVIRONMENTS,
      "vps",
      expect.objectContaining({ release: RELEASE, production: true }),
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

  it("returns the shared pick's answer unchanged, refusals included", async () => {
    const answer = { proof: undefined, refused: ["a refused live run"] };
    vi.mocked(pickActivationProof).mockResolvedValue(answer);
    const { context } = fakeContext();
    expect(await activationFor(context, "/repo", ask)).toEqual(answer);
  });

  it("reads clearance acceptance from the base when the shared pick asks", async () => {
    vi.mocked(clearanceAccepted).mockResolvedValue(true);
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    const pick = vi.mocked(pickActivationProof).mock.calls[0]?.[4];
    expect(await pick?.clearance()).toBe(true);
    expect(clearanceAccepted).toHaveBeenCalledWith(context.deps.fs, "/repo");
  });
});
