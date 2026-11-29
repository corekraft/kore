import { beforeEach, describe, expect, it, vi } from "vitest";
import { runCommands } from "../evidence/index.js";
import { readManifest } from "../flag/index.js";
import { checkout, uncheckout } from "./git-checkout.js";
import { ProofError } from "./error.js";
import { offlineRender } from "./offline-render.js";
import { rehearseFlag } from "./rehearse.js";
import { recordVerdict } from "./rehearsal-outcome.js";
import { arrange, HEAD_DIR, REQUEST, ROOT } from "./rehearse-support.js";

// Factory mocks: each collaborator is a unit of its own, so this spec runs only the refusals.
vi.mock("../evidence/index.js", () => ({ runCommands: vi.fn() }));
vi.mock("../flag/index.js", () => ({
  FlagError: class FlagFault extends Error {},
  readManifest: vi.fn(),
  readOverlay: vi.fn(),
  withFlagOn: vi.fn(),
}));
vi.mock("./offline-render.js", () => ({
  offlineRender: vi.fn(),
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

describe("rehearseFlag: refusals before anything runs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("refuses a flag whose applies list leaves out local, naming the list, and checks nothing out", async () => {
    const { runner, fs, env } = arrange({ applies: ["vps"] });

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      ProofError,
    );
    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /applies to vps, which leaves out local/,
    );
    expect(checkout).not.toHaveBeenCalled();
    expect(runCommands).not.toHaveBeenCalled();
  });

  it("refuses a flag the manifest does not declare", async () => {
    const { runner, fs, env } = arrange();
    vi.mocked(readManifest).mockResolvedValue([]);

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /flag-x is not declared/,
    );
    expect(checkout).not.toHaveBeenCalled();
  });

  it("refuses a rehearsal with no test, since it would prove nothing", async () => {
    const { runner, fs, env } = arrange();

    await expect(
      rehearseFlag({ runner, fs, env }, { ...REQUEST, tests: [] }),
    ).rejects.toThrow(/--test/);
    expect(checkout).not.toHaveBeenCalled();
  });

  it("refuses uncommitted changes, since the rehearsal runs at the head commit only", async () => {
    const { runner, fs, env } = arrange({ status: " M src/x.ts\n" });

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /uncommitted changes/,
    );
    expect(checkout).not.toHaveBeenCalled();
  });

  it("refuses when origin/main cannot be read, naming the fetch that fixes it", async () => {
    const { runner, fs, env } = arrange({ mainCode: 128 });

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /origin\/main .* git fetch origin main/,
    );
    expect(checkout).not.toHaveBeenCalled();
  });

  it("refuses when kore is not built, since the render needs its CLI", async () => {
    const { runner, fs, exists, env } = arrange();
    vi.mocked(exists).mockResolvedValue(false);

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /build/,
    );
    expect(checkout).not.toHaveBeenCalled();
  });
});

describe("rehearseFlag: a failed checkout or test", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("runs no test and renders nothing when the head cannot be checked out", async () => {
    const { runner, fs, env } = arrange();
    vi.mocked(checkout).mockRejectedValueOnce(
      new ProofError("Cannot check out the head"),
    );

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /Cannot check out the head/,
    );
    expect(runCommands).not.toHaveBeenCalled();
    expect(offlineRender).not.toHaveBeenCalled();
    expect(uncheckout).not.toHaveBeenCalledWith(
      expect.anything(),
      ROOT,
      HEAD_DIR,
    );
  });

  it("removes its head checkout even when a test cannot run, and records nothing", async () => {
    const { runner, fs, env } = arrange();
    vi.mocked(runCommands).mockRejectedValue(new Error("spawn failed"));

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      "spawn failed",
    );
    expect(uncheckout).toHaveBeenCalledWith(
      { runner, fs, env },
      ROOT,
      HEAD_DIR,
    );
    expect(recordVerdict).not.toHaveBeenCalled();
  });
});
