import { beforeEach, describe, expect, it, vi } from "vitest";
import { IdeaRepository } from "../idea/index.js";
import type { CliDeps, CommandContext } from "../runtime/index.js";
import { exitAfterCleanupTicket } from "./cleanup-ticket-activation.js";
import { exitAfterActivation } from "./cleanup-sweep-activation.js";
import { sweepCleanupTickets } from "./cleanup-sweep.js";
import type { Overlay } from "./overlay.js";
import { recordedProofs } from "./proof.js";
import { proofEnvironments } from "./proof-names-switch.js";
import type { ReleaseLock } from "./release-lock.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));

vi.mock("./cleanup-ticket-activation.js", () => ({
  exitAfterCleanupTicket: vi.fn(),
}));

vi.mock("./cleanup-sweep.js", () => ({
  sweepCleanupTickets: vi.fn(),
}));

vi.mock("./proof.js", () => ({ recordedProofs: vi.fn() }));

vi.mock("./proof-names-switch.js", () => ({ proofEnvironments: vi.fn() }));

const BASE = "/repo";
const FLAG = "ingress-agentgateway";
const LOCK: ReleaseLock = {};

function overlayWith(features: Record<string, boolean>): Overlay {
  return {
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features,
    production: false,
  };
}

function fakeContext(): CommandContext {
  const deps = { fs: { label: "fs" }, clock: { label: "clock" } };
  return {
    json: false,
    options: {},
    deps: deps as unknown as CliDeps,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(exitAfterCleanupTicket).mockResolvedValue(0);
  vi.mocked(proofEnvironments).mockResolvedValue("local" as never);
  vi.mocked(recordedProofs).mockResolvedValue(new Map());
});

describe("exit after an activation that turned the flag on", () => {
  it("returns the exit code of the cleanup ticket step and sweeps nothing", async () => {
    vi.mocked(exitAfterCleanupTicket).mockResolvedValue(0);
    const loadRelease = vi.fn(() => Promise.resolve(LOCK));
    const code = await exitAfterActivation(
      fakeContext(),
      BASE,
      FLAG,
      overlayWith({ [FLAG]: false }),
      loadRelease,
    );
    expect(code).toBe(0);
    expect(sweepCleanupTickets).not.toHaveBeenCalled();
    expect(loadRelease).not.toHaveBeenCalled();
  });
});

describe("exit after a rerun on a flag already on", () => {
  it("sweeps the backlog, naming the rerun flag and handing over the overlay", async () => {
    const context = fakeContext();
    const overlay = overlayWith({ [FLAG]: true });
    await exitAfterActivation(context, BASE, FLAG, overlay, () =>
      Promise.resolve(LOCK),
    );
    expect(exitAfterCleanupTicket).toHaveBeenCalledWith(
      context,
      BASE,
      FLAG,
      overlay,
    );
    expect(sweepCleanupTickets).toHaveBeenCalledWith(
      context,
      BASE,
      overlay,
      FLAG,
      expect.any(Function),
    );
  });

  it("reads the recorded proofs only when the sweep asks for them, with the release lock and the production mark", async () => {
    const context = fakeContext();
    const loadRelease = vi.fn(() => Promise.resolve(LOCK));
    await exitAfterActivation(
      context,
      BASE,
      FLAG,
      overlayWith({ [FLAG]: true }),
      loadRelease,
    );
    expect(recordedProofs).not.toHaveBeenCalled();
    const load = vi.mocked(sweepCleanupTickets).mock.calls[0]?.[4];
    await load?.();
    expect(IdeaRepository).toHaveBeenCalledWith(
      context.deps.fs,
      context.deps.clock,
      BASE,
    );
    expect(loadRelease).toHaveBeenCalledTimes(1);
    expect(recordedProofs).toHaveBeenCalledWith(
      expect.anything(),
      "local",
      LOCK,
      false,
    );
  });
});
