import { beforeEach, describe, expect, it, vi } from "vitest";
import { runCommands } from "../evidence/index.js";
import { withFlagOn } from "../flag/index.js";
import { offlineRender } from "./offline-render.js";
import { rehearseFlag } from "./rehearse.js";
import { buildRehearsalRecord } from "./rehearsal-record.js";
import { compareRenders } from "./render-compare.js";
import {
  arrange,
  HEAD,
  HEAD_DIR,
  KORE,
  MAIN_DIR,
  OVERLAY,
  RECORD,
  REQUEST,
  ROOT,
} from "./rehearse-support.js";

// Factory mocks: each collaborator is a unit of its own, so these specs run only the orchestration.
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
vi.mock("./rehearsal-record.js", () => ({
  buildRehearsalRecord: vi.fn((input: Record<string, unknown>) => ({
    flag: input["flag"],
    head: input["head"],
    onRenderOk: input["onRenderOk"],
  })),
}));

describe("rehearseFlag: a passing rehearsal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("runs the tests in a checkout of the head, renders off and on, compares off with main, and passes", async () => {
    const { runner, fs, env } = arrange();
    const result = await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(result.passed).toBe(true);
    expect(result.failures).toEqual([]);
    expect(runCommands).toHaveBeenCalledWith(runner, HEAD_DIR, REQUEST.tests);
    expect(compareRenders).toHaveBeenCalledWith("OFF\n", "MAIN\n");
  });

  it("writes the record at the end, tied to the head SHA, and names its path", async () => {
    const { runner, fs, writeFile, env } = arrange();
    const result = await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(result.path).toBe(RECORD);
    expect(writeFile).toHaveBeenLastCalledWith(
      RECORD,
      expect.stringContaining(`"head": "${HEAD}"`),
    );
    expect(buildRehearsalRecord).toHaveBeenCalledWith(
      expect.objectContaining({ head: HEAD, flag: "flag-x", onRenderOk: true }),
    );
  });

  it("links this checkout's built kore into the head and main checkouts, since a chart's post-renderer runs kore from its checkout", async () => {
    const { runner, fs, run, env } = arrange();
    await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(run).toHaveBeenCalledWith(
      "ln",
      ["-s", `${ROOT}/tools/kore/dist`, `${HEAD_DIR}/tools/kore/dist`],
      { cwd: ROOT },
    );
    expect(run).toHaveBeenCalledWith(
      "ln",
      ["-s", `${ROOT}/tools/kore/dist`, `${MAIN_DIR}/tools/kore/dist`],
      { cwd: ROOT },
    );
  });

  it("turns the flag on only in the head's checkout, never in the tracked overlay", async () => {
    const { runner, fs, writeFile, env } = arrange();
    await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(withFlagOn).toHaveBeenCalledWith(expect.anything(), "flag-x");
    expect(writeFile).toHaveBeenCalledWith(
      `${HEAD_DIR}/${OVERLAY}`,
      '{"flag-x": true}',
    );
    expect(writeFile).not.toHaveBeenCalledWith(
      `${ROOT}/${OVERLAY}`,
      expect.anything(),
    );
  });

  it("removes the main checkout it made, and renders main from that checkout", async () => {
    const { runner, fs, run, env } = arrange();
    await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(offlineRender).toHaveBeenLastCalledWith(
      { runner, fs },
      expect.objectContaining({ checkout: MAIN_DIR, kore: KORE }),
    );
    expect(vi.mocked(run).mock.calls).toContainEqual([
      "git",
      ["worktree", "remove", "--force", MAIN_DIR],
      expect.objectContaining({ cwd: ROOT }),
    ]);
  });
});

describe("rehearseFlag: parts that fail are named", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("names a test that exits non-zero, and fails the rehearsal", async () => {
    const { runner, fs, env } = arrange();
    vi.mocked(runCommands).mockResolvedValue([
      { command: REQUEST.tests[0] ?? "", code: 1, output: "fail\n" },
    ]);
    const result = await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(result.passed).toBe(false);
    expect(result.failures).toEqual([
      "test 1 failed: npx vitest run src/x.spec.ts exited 1",
    ]);
  });

  it("names a flag-off render that differs from main, with the object that differs", async () => {
    const { runner, fs, env } = arrange();
    vi.mocked(compareRenders).mockReturnValue({
      identical: false,
      change: "changed",
      object: { kind: "ConfigMap", namespace: "kore", name: "app" },
    });
    const result = await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(result.passed).toBe(false);
    expect(result.failures).toEqual([
      "flag-off render differs from main: ConfigMap kore/app is changed",
    ]);
  });

  it("names a flag-on render that fails, and records it as not ok", async () => {
    const { runner, fs, env } = arrange();
    vi.mocked(offlineRender)
      .mockReset()
      .mockResolvedValueOnce({ ok: true, text: "OFF\n" })
      .mockResolvedValueOnce({ ok: false, reason: "kore exited 1: boom" })
      .mockResolvedValueOnce({ ok: true, text: "MAIN\n" });
    const result = await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(result.passed).toBe(false);
    expect(result.failures).toEqual([
      "flag-on render failed: kore exited 1: boom",
    ]);
    expect(buildRehearsalRecord).toHaveBeenCalledWith(
      expect.objectContaining({ onRenderOk: false }),
    );
  });

  it("writes no record when the flag-off render at head fails, since nothing was compared", async () => {
    const { runner, fs, writeFile, env } = arrange();
    vi.mocked(offlineRender)
      .mockReset()
      .mockResolvedValueOnce({ ok: false, reason: "kore exited 1: helm" });

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /flag-off render at head .* Nothing was recorded/,
    );
    expect(writeFile).not.toHaveBeenCalledWith(RECORD, expect.anything());
  });
});
