import { beforeEach, describe, expect, it, vi } from "vitest";
import { runCommands } from "../evidence/index.js";
import { withFlagOn } from "../flag/index.js";
import { checkout, git, uncheckout } from "./git-checkout.js";
import { fetchLocks, offlineRender, releaseLocks } from "./offline-render.js";
import { rehearseFlag } from "./rehearse.js";
import { recordVerdict } from "./rehearsal-outcome.js";
import {
  arrange,
  ENV,
  HEAD,
  HEAD_DIR,
  KORE,
  LOCKS,
  MAIN,
  MAIN_DIR,
  OVERLAY,
  passingVerdict,
  REQUEST,
  ROOT,
} from "./rehearse-support.js";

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

describe("rehearseFlag: a passing rehearsal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("checks out the head, runs the tests there, renders the head off and on, then renders main", async () => {
    const { runner, fs, env } = arrange();
    await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(checkout).toHaveBeenNthCalledWith(
      1,
      { runner, fs, env },
      ROOT,
      HEAD_DIR,
      HEAD,
      "head",
    );
    expect(runCommands).toHaveBeenCalledWith(runner, HEAD_DIR, REQUEST.tests);
    expect(
      vi.mocked(offlineRender).mock.calls.map(([, input]) => input.checkout),
    ).toEqual([HEAD_DIR, HEAD_DIR, MAIN_DIR, MAIN_DIR]);
    expect(checkout).toHaveBeenNthCalledWith(
      2,
      { runner, fs, env },
      ROOT,
      MAIN_DIR,
      MAIN,
      "main",
    );
  });

  it("hands the verdict the head, the tests, both renders and the time, and returns its result", async () => {
    const { runner, fs, env } = arrange();
    const result = await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(recordVerdict).toHaveBeenCalledWith(
      fs,
      ROOT,
      expect.objectContaining({
        flag: "flag-x",
        head: HEAD,
        runs: [expect.objectContaining({ code: 0 })],
        off: "OFF\n",
        main: "MAIN\n",
        mainAgain: "MAIN AGAIN\n",
        on: { ok: true, text: "ON\n" },
        at: REQUEST.at,
      }),
    );
    expect(result.passed).toBe(true);
    expect(result.path).toBe(passingVerdict().path);
  });
});

describe("rehearseFlag: the flag, the checkouts and git", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("turns the flag on only in the head's checkout, never in the tracked overlay", async () => {
    const { runner, fs, env, writeFile } = arrange();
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

  it("removes the head and main checkouts it made, through the checkout module", async () => {
    const { runner, fs, env } = arrange();
    await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(uncheckout).toHaveBeenCalledWith(
      { runner, fs, env },
      ROOT,
      HEAD_DIR,
    );
    expect(uncheckout).toHaveBeenCalledWith(
      { runner, fs, env },
      ROOT,
      MAIN_DIR,
    );
  });

  it("gives git the process environment, and reads origin/main through it", async () => {
    const { runner, fs, env } = arrange();
    await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(git).toHaveBeenCalledWith(
      expect.objectContaining({ env: ENV }),
      ROOT,
      ["rev-parse", "origin/main"],
    );
  });
});

describe("rehearseFlag: the verdict's failures are its own", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reports the failures the verdict names, and passes only when the verdict does", async () => {
    const { runner, fs, env } = arrange();
    vi.mocked(recordVerdict).mockResolvedValue({
      ...passingVerdict(),
      passed: false,
      failures: [
        "flag-off render differs from main: ConfigMap kore/app is changed",
      ],
    });
    const result = await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(result.passed).toBe(false);
    expect(result.failures).toEqual([
      "flag-off render differs from main: ConfigMap kore/app is changed",
    ]);
  });
});

describe("rehearseFlag: the failures and the cleanup after them", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hands the verdict a test that exits non-zero, so the verdict names it", async () => {
    const { runner, fs, env } = arrange();
    vi.mocked(runCommands).mockResolvedValue([
      { command: REQUEST.tests[0] ?? "", code: 1, output: "fail\n" },
    ]);
    await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(recordVerdict).toHaveBeenCalledWith(
      fs,
      ROOT,
      expect.objectContaining({
        runs: [expect.objectContaining({ code: 1 })],
      }),
    );
  });

  it("hands the verdict a flag-on render that failed, and returns it beside the verdict", async () => {
    const { runner, fs, env } = arrange();
    vi.mocked(offlineRender)
      .mockReset()
      .mockResolvedValueOnce({ ok: true, text: "OFF\n" })
      .mockResolvedValueOnce({ ok: false, reason: "kore exited 1: boom" })
      .mockResolvedValueOnce({ ok: true, text: "MAIN\n" })
      .mockResolvedValueOnce({ ok: true, text: "MAIN AGAIN\n" });
    const result = await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(recordVerdict).toHaveBeenCalledWith(
      fs,
      ROOT,
      expect.objectContaining({
        on: { ok: false, reason: "kore exited 1: boom" },
      }),
    );
    expect(result.onRender).toEqual({
      ok: false,
      reason: "kore exited 1: boom",
    });
  });

  it("removes the head checkout and records nothing when the flag-off render at head fails", async () => {
    const { runner, fs, env } = arrange();
    vi.mocked(offlineRender)
      .mockReset()
      .mockResolvedValueOnce({ ok: false, reason: "kore exited 1: helm" })
      .mockResolvedValueOnce({ ok: true, text: "ON\n" });

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /flag-off render at head .* Nothing was recorded/,
    );
    expect(recordVerdict).not.toHaveBeenCalled();
    expect(uncheckout).toHaveBeenCalledWith(
      { runner, fs, env },
      ROOT,
      HEAD_DIR,
    );
  });

  it("records nothing when main's render fails, since there is nothing to compare with", async () => {
    const { runner, fs, env } = arrange();
    vi.mocked(offlineRender)
      .mockReset()
      .mockResolvedValueOnce({ ok: true, text: "OFF\n" })
      .mockResolvedValueOnce({ ok: true, text: "ON\n" })
      .mockResolvedValueOnce({ ok: false, reason: "kore exited 1: helm" });

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /render of main .* Nothing was recorded/,
    );
    expect(recordVerdict).not.toHaveBeenCalled();
  });
});

describe("rehearseFlag: the two renders of main", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("records nothing when the second render of main fails, since two renders of main are what can be compared", async () => {
    const { runner, fs, env } = arrange();
    vi.mocked(offlineRender)
      .mockReset()
      .mockResolvedValueOnce({ ok: true, text: "OFF\n" })
      .mockResolvedValueOnce({ ok: true, text: "ON\n" })
      .mockResolvedValueOnce({ ok: true, text: "MAIN\n" })
      .mockResolvedValueOnce({ ok: false, reason: "kore exited 1: helm" });

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /second render of main .* Nothing was recorded/,
    );
    expect(recordVerdict).not.toHaveBeenCalled();
  });
});

describe("rehearseFlag: the platform locks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fetches the two locks for main before the head is checked out", async () => {
    const { runner, fs, env } = arrange();
    await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(fetchLocks).toHaveBeenCalledWith(
      { runner, fs },
      { root: ROOT, kore: KORE, main: MAIN, locks: LOCKS },
    );
    expect(vi.mocked(fetchLocks).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(checkout).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("hands both locks to the head's flag-off and flag-on renders and to main's render", async () => {
    const { runner, fs, env } = arrange();
    await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(
      vi.mocked(offlineRender).mock.calls.map(([, input]) => input.locks),
    ).toEqual([LOCKS, LOCKS, LOCKS, LOCKS]);
  });

  it("gives each render its own checkout's commit, so the render can be compared without it", async () => {
    const { runner, fs, env } = arrange();
    await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(
      vi.mocked(offlineRender).mock.calls.map(([, input]) => input.commit),
    ).toEqual([HEAD, HEAD, MAIN, MAIN]);
  });

  it("renders main twice, both times flag-off, with the same locks as the head's renders", async () => {
    const { runner, fs, env } = arrange();
    await rehearseFlag({ runner, fs, env }, REQUEST);

    const mainRenders = vi
      .mocked(offlineRender)
      .mock.calls.slice(2)
      .map(([, input]) => ({ commit: input.commit, locks: input.locks }));
    expect(mainRenders).toEqual([
      { commit: MAIN, locks: LOCKS },
      { commit: MAIN, locks: LOCKS },
    ]);
  });

  it("removes the lock directory when the rehearsal is done", async () => {
    const { runner, fs, env } = arrange();
    await rehearseFlag({ runner, fs, env }, REQUEST);

    expect(releaseLocks).toHaveBeenCalledWith({ runner }, LOCKS);
  });

  it("removes the lock directory when a render fails, so nothing stale is left behind", async () => {
    const { runner, fs, env } = arrange();
    vi.mocked(offlineRender)
      .mockReset()
      .mockResolvedValueOnce({ ok: false, reason: "kore exited 1: helm" })
      .mockResolvedValueOnce({ ok: true, text: "ON\n" });

    await expect(rehearseFlag({ runner, fs, env }, REQUEST)).rejects.toThrow(
      /flag-off render at head/,
    );
    expect(releaseLocks).toHaveBeenCalledWith({ runner }, LOCKS);
  });
});
