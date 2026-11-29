import { beforeEach, describe, expect, it, vi } from "vitest";
import { runCommands } from "../evidence/index.js";
import { readManifest } from "../flag/index.js";
import { ProofError } from "./error.js";
import { rehearseFlag } from "./rehearse.js";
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
vi.mock("./render-compare.js", () => ({ compareRenders: vi.fn() }));
vi.mock("./rehearsal-record.js", () => ({ buildRehearsalRecord: vi.fn() }));

describe("rehearseFlag: refusals before anything runs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("refuses a flag whose applies list leaves out local, naming the list, and runs nothing", async () => {
    const { runner, fs, run, env } = arrange({ applies: ["vps"] });

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      ProofError,
    );
    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /applies to vps, which leaves out local/,
    );
    expect(run).not.toHaveBeenCalled();
    expect(runCommands).not.toHaveBeenCalled();
  });

  it("refuses a flag the manifest does not declare", async () => {
    const { runner, fs, run, env } = arrange();
    vi.mocked(readManifest).mockResolvedValue([]);

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /flag-x is not declared/,
    );
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses a rehearsal with no test, since it would prove nothing", async () => {
    const { runner, fs, run, env } = arrange();

    await expect(
      rehearseFlag({ runner, fs, env }, { ...REQUEST, tests: [] }),
    ).rejects.toThrow(/--test/);
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses uncommitted changes, since the rehearsal runs at the head commit only", async () => {
    const { runner, fs, run, env } = arrange({ status: " M src/x.ts\n" });

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /uncommitted changes/,
    );
    const adds = vi
      .mocked(run)
      .mock.calls.filter(([, args]) => args.includes("add"));
    expect(adds).toEqual([]);
  });

  it("refuses when origin/main cannot be read, naming the fetch that fixes it", async () => {
    const { runner, fs, env } = arrange({ mainCode: 128 });

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /origin\/main .* git fetch origin main/,
    );
  });

  it("refuses when kore is not built, since the render needs its CLI", async () => {
    const { runner, fs, exists, env } = arrange();
    vi.mocked(exists).mockResolvedValue(false);

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /build/,
    );
  });
});

describe("rehearseFlag: what it sends the runner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends the runner no kubectl, helm, k3d, kind or tofu command, and no kore local", async () => {
    const { runner, fs, run, env } = arrange();
    await rehearseFlag({ runner, fs, env }, REQUEST);

    const sent = vi
      .mocked(run)
      .mock.calls.map(([command, args]) => [command, ...args].join(" "));
    for (const forbidden of ["kubectl", "helm", "k3d", "kind", "tofu"]) {
      expect(sent.some((line) => line.split(" ").includes(forbidden))).toBe(
        false,
      );
    }
    expect(sent.some((line) => line.includes("local up"))).toBe(false);
  });

  it("removes its head checkout even when a test cannot run", async () => {
    const { runner, fs, run, env } = arrange();
    vi.mocked(runCommands).mockRejectedValue(new Error("spawn failed"));

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      "spawn failed",
    );
    expect(vi.mocked(run).mock.calls).toContainEqual([
      "git",
      ["worktree", "remove", "--force", HEAD_DIR],
      expect.objectContaining({ cwd: ROOT }),
    ]);
  });

  it("removes the worktree it added when kore's build cannot be linked, so a rerun at the same head is not blocked", async () => {
    const { runner, fs, env, run } = arrange({ linkCode: 1 });

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /Cannot link kore's build/,
    );
    const calls = vi.mocked(run).mock.calls;
    const added = calls.findIndex(([, args]) => args[1] === "add");
    const removed = calls.findIndex(
      ([, args]) => args[1] === "remove" && args[3] === HEAD_DIR,
    );
    expect(added).toBeGreaterThanOrEqual(0);
    expect(removed).toBeGreaterThan(added);
    expect(runCommands).not.toHaveBeenCalled();
  });

  it("gives every git call the process environment without its GIT_* variables, so a hook's GIT_DIR cannot point git at the real repository", async () => {
    const { runner, fs, env, run } = arrange();
    await rehearseFlag({ runner, fs, env }, REQUEST);

    const gitCalls = vi
      .mocked(run)
      .mock.calls.filter(([command]) => command === "git");
    expect(gitCalls.length).toBeGreaterThan(0);
    for (const [, , options] of gitCalls) {
      expect(options?.env).toEqual({ PATH: "/usr/bin" });
    }
  });
});
