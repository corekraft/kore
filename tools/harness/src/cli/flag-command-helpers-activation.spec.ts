import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearanceAccepted,
  proofEnvironments,
  type Overlay,
  type ReleaseLock,
} from "../flag/index.js";
import { IdeaRepository } from "../idea/index.js";
import { activationGate } from "../judge/index.js";
import { activationFor, type ActivationAsk } from "./flag-command-helpers.js";
import { fakeContext } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("../judge/index.js");
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  clearanceAccepted: vi.fn(),
  proofEnvironments: vi.fn(),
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
  vi.mocked(proofEnvironments).mockResolvedValue(["vps", "kore-vps"]);
  vi.mocked(clearanceAccepted).mockResolvedValue(false);
  vi.mocked(activationGate).mockResolvedValue({ proof: PROOF, refused: [] });
});

describe("activationFor asks the gate for the proof of a flag", () => {
  it("builds the outcome repository on the base the root names, with the context's clock", async () => {
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    expect(IdeaRepository).toHaveBeenCalledWith(
      context.deps.fs,
      context.deps.clock,
      "/repo",
    );
  });

  it("asks the gate about the flag, the environment and the release lock it was given", async () => {
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    expect(activationGate).toHaveBeenCalledWith(
      expect.any(IdeaRepository),
      expect.objectContaining({
        flag: FLAG,
        environment: "vps",
        release: RELEASE,
      }),
    );
  });

  it("asks for the outcome environments that the overlay names, reading them from the base", async () => {
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    expect(proofEnvironments).toHaveBeenCalledWith(
      context.deps.fs,
      "/repo",
      vpsOverlay,
    );
    expect(activationGate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ outcomeEnvironment: ["vps", "kore-vps"] }),
    );
  });

  it("tells the gate the overlay is production when the overlay says so", async () => {
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    expect(activationGate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ production: true }),
    );
  });

  it("tells the gate the overlay is not production when the overlay is not", async () => {
    const { context } = fakeContext();
    await activationFor(context, "/repo", {
      ...ask,
      environment: "local",
      overlay: { ...vpsOverlay, environment: "local", production: false },
    });
    expect(activationGate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ production: false }),
    );
  });

  it("reads clearance from the base when the gate asks whether it is accepted", async () => {
    vi.mocked(clearanceAccepted).mockResolvedValue(true);
    const { context } = fakeContext();
    await activationFor(context, "/repo", ask);
    const target = vi.mocked(activationGate).mock.calls[0]?.[1];
    expect(await target?.accepted()).toBe(true);
    expect(clearanceAccepted).toHaveBeenCalledWith(context.deps.fs, "/repo");
  });

  it("returns the gate's answer unchanged, refusals included", async () => {
    const answer = { proof: undefined, refused: ["a refused live run"] };
    vi.mocked(activationGate).mockResolvedValue(answer);
    const { context } = fakeContext();
    expect(await activationFor(context, "/repo", ask)).toEqual(answer);
  });
});
