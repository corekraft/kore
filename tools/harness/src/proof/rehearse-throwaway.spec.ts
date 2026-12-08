import { beforeEach, describe, expect, it, vi } from "vitest";
import { offlineRender } from "./offline-render.js";
import { rehearseFlag } from "./rehearse.js";
import { arrange, KORE, REQUEST } from "./rehearse-support.js";

const THROWAWAY = "rehearsal-throwaway-value";

vi.mock("../evidence/index.js", () => ({ runCommands: vi.fn() }));
vi.mock("../flag/index.js", () => ({
  FlagError: class FlagFault extends Error {},
  readManifest: vi.fn(),
  readOverlay: vi.fn(),
  withFlagOn: vi.fn(),
}));
vi.mock("./offline-render.js", () => ({
  fetchLocks: vi.fn(),
  locksAt: vi.fn(),
  offlineRender: vi.fn(),
  releaseLocks: vi.fn(),
  RENDER_ENVIRONMENT: "local",
}));
vi.mock("./git-checkout.js", () => ({
  checkout: vi.fn(),
  uncheckout: vi.fn(),
  git: vi.fn(),
  gitOut: vi.fn(),
  KORE_DIST: "tools/kore/dist",
}));
vi.mock("./rehearsal-outcome.js", () => ({
  recordVerdict: vi.fn(),
  EVIDENCE_DIRECTORY: ".kore/rehearsal",
}));

function passwordsOfRenders(): unknown[] {
  return vi
    .mocked(offlineRender)
    .mock.calls.map(([, input]) => input.throwawayAdminPassword);
}

function withPassword(
  password: string | undefined,
  runner: ReturnType<typeof arrange>,
) {
  return {
    deps: {
      runner: runner.runner,
      fs: runner.fs,
      env: runner.env,
      throwawayPassword: vi.fn(() => Promise.resolve(password)),
    },
  };
}

describe("rehearseFlag: one throwaway admin password per rehearsal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("gives all four renders of the rehearsal the same password, on stdin, since they are one comparison", async () => {
    const arranged = arrange();
    const { deps } = withPassword(THROWAWAY, arranged);
    await rehearseFlag(deps, REQUEST);

    expect(passwordsOfRenders()).toEqual([
      THROWAWAY,
      THROWAWAY,
      THROWAWAY,
      THROWAWAY,
    ]);
  });

  it("asks the built CLI for a password once per rehearsal, so the next rehearsal gets its own", async () => {
    const first = withPassword(THROWAWAY, arrange());
    await rehearseFlag(first.deps, REQUEST);
    const second = withPassword(THROWAWAY, arrange());
    await rehearseFlag(second.deps, REQUEST);

    expect(first.deps.throwawayPassword).toHaveBeenCalledTimes(1);
    expect(second.deps.throwawayPassword).toHaveBeenCalledTimes(1);
    expect(first.deps.throwawayPassword).toHaveBeenCalledWith(
      first.deps.runner,
      KORE,
    );
  });

  it("renders with no password, and says so in its result, when the built CLI has no such flag", async () => {
    const { deps } = withPassword(undefined, arrange());
    const result = await rehearseFlag(deps, REQUEST);

    expect(passwordsOfRenders()).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(result.throwawayGiven).toBe(false);
  });

  it("reports in its result that a password was given, when the built CLI takes one", async () => {
    const { deps } = withPassword(THROWAWAY, arrange());
    const result = await rehearseFlag(deps, REQUEST);

    expect(result.throwawayGiven).toBe(true);
  });

  it("renders with no password when no lookup is given, so a caller that never asks keeps the render as it was", async () => {
    const { runner, fs, env } = arrange();
    const result = await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(passwordsOfRenders()).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(result.throwawayGiven).toBe(false);
  });
});
