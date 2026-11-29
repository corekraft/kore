// Records one hook run's CPU in the hook-times file, and only while hook-server is on in the local overlay: with it off,
// nothing is measured, resolved or written (#2354). The flag read, the main root and the line format are mocks (ADR 0098).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mainRoot, type CliDeps } from "../runtime/index.js";
import { localFlagOn } from "./guard-local-flag.js";
import { hookTimeLine } from "./hook-time-file.js";
import { HOOK_SERVER_FLAG, hookTimeName, recordHookTime } from "./hook-time.js";

vi.mock("./guard-local-flag.js", () => ({ localFlagOn: vi.fn() }));
vi.mock("../runtime/index.js", () => ({ mainRoot: vi.fn() }));
vi.mock("./hook-time-file.js", () => ({
  HOOK_TIMES_FILE: ".kore/state/hook-times.jsonl",
  hookTimeLine: vi.fn(),
}));

const NOW = new Date("2026-11-29T10:30:00.000Z");
const payload = { session_id: "s1", tool_name: "Bash" };

function depsOf() {
  const appendFile = vi.fn().mockResolvedValue(undefined);
  const stderr = vi.fn();
  const deps = {
    fs: { appendFile },
    root: () => Promise.resolve("/work/tree"),
    clock: { now: () => NOW },
    stderr,
  } as unknown as CliDeps;
  return { deps, appendFile, stderr };
}

/** A file-system error with the code Node gives it. */
function fsError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(`${code}: refused`), { code });
}

describe("hook time name", () => {
  it("names a hook by its name alone when it has no operand", () => {
    expect(hookTimeName("guard", undefined)).toBe("guard");
  });

  it("joins the operand after a colon, the way the feedback hook's mode is read", () => {
    expect(hookTimeName("feedback", "post-edit")).toBe("feedback:post-edit");
  });
});

describe("recording a hook run's CPU with hook-server off", () => {
  beforeEach(() => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
  });

  it("writes nothing, reads no CPU and resolves no main root, so the hooks behave as before", async () => {
    const { deps, appendFile } = depsOf();
    const meter = vi.fn(() => 412);
    await recordHookTime(deps, "guard", undefined, payload, meter);
    expect(localFlagOn).toHaveBeenCalledWith(
      deps.fs,
      "/work/tree",
      HOOK_SERVER_FLAG,
    );
    expect(HOOK_SERVER_FLAG).toBe("hook-server");
    expect(appendFile).not.toHaveBeenCalled();
    expect(meter).not.toHaveBeenCalled();
    expect(mainRoot).not.toHaveBeenCalled();
  });
});

describe("recording a hook run's CPU with hook-server on", () => {
  beforeEach(() => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(mainRoot).mockResolvedValue("/main");
    vi.mocked(hookTimeLine).mockReturnValue("LINE\n");
  });

  it("appends one line to the hook-times file under the main checkout, never to the ledger", async () => {
    const { deps, appendFile } = depsOf();
    await recordHookTime(deps, "feedback", "post-edit", payload, () => 412.34);
    expect(hookTimeLine).toHaveBeenCalledWith({
      at: "2026-11-29T10:30:00.000Z",
      hook: "feedback:post-edit",
      cpuMs: 412.3,
      session: "s1",
    });
    expect(appendFile).toHaveBeenCalledTimes(1);
    expect(appendFile).toHaveBeenCalledWith(
      "/main/.kore/state/hook-times.jsonl",
      "LINE\n",
    );
  });

  it("names no session when the host sent no payload, and still records the run", async () => {
    const { deps, appendFile } = depsOf();
    await recordHookTime(deps, "context", undefined, undefined, () => 5);
    expect(hookTimeLine).toHaveBeenCalledWith({
      at: "2026-11-29T10:30:00.000Z",
      hook: "context",
      cpuMs: 5,
    });
    expect(appendFile).toHaveBeenCalledTimes(1);
  });

  it("writes nothing when no main checkout root can be found", async () => {
    vi.mocked(mainRoot).mockResolvedValue(undefined);
    const { deps, appendFile } = depsOf();
    await recordHookTime(deps, "guard", undefined, payload, () => 1);
    expect(appendFile).not.toHaveBeenCalled();
  });

  it.each(["ENOENT", "EACCES", "EROFS"])(
    "skips the timing quietly when the append fails with %s, an expected file-system refusal",
    async (code) => {
      const { deps, appendFile, stderr } = depsOf();
      appendFile.mockRejectedValue(fsError(code));
      await expect(
        recordHookTime(deps, "guard", undefined, payload, () => 1),
      ).resolves.toBeUndefined();
      expect(stderr).not.toHaveBeenCalled();
    },
  );

  it("names a non-file-system failure on stderr in one line without the state hint, and still never throws into the hook's verdict", async () => {
    const { deps, appendFile, stderr } = depsOf();
    appendFile.mockRejectedValue(new TypeError("line is not a string"));
    await expect(
      recordHookTime(deps, "guard", undefined, payload, () => 1),
    ).resolves.toBeUndefined();
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(stderr).toHaveBeenCalledWith(
      "[hook:guard] timing not recorded: line is not a string\n",
    );
  });

  it("names an unexpected file-system failure such as ENOSPC with the state hint, since only the three expected codes stay quiet", async () => {
    const { deps, appendFile, stderr } = depsOf();
    appendFile.mockRejectedValue(fsError("ENOSPC"));
    await recordHookTime(deps, "guard", undefined, payload, () => 1);
    expect(stderr).toHaveBeenCalledWith(
      "[hook:guard] timing not recorded: ENOSPC: refused (unexpected; check .kore/state is writable)\n",
    );
  });
});

describe("recording a hook run's CPU when the flag read fails", () => {
  it.each(["ENOENT", "EACCES", "EROFS"])(
    "skips the timing quietly when reading the overlay fails with %s",
    async (code) => {
      vi.mocked(localFlagOn).mockRejectedValue(fsError(code));
      const { deps, appendFile, stderr } = depsOf();
      await expect(
        recordHookTime(deps, "guard", undefined, payload, () => 1),
      ).resolves.toBeUndefined();
      expect(appendFile).not.toHaveBeenCalled();
      expect(stderr).not.toHaveBeenCalled();
    },
  );

  it("names a failed root lookup on stderr in its own words, without the state hint, and writes no timing", async () => {
    const { deps, appendFile, stderr } = depsOf();
    deps.root = () => Promise.reject(new Error("not inside a git checkout"));
    await expect(
      recordHookTime(deps, "feedback", "post-edit", payload, () => 1),
    ).resolves.toBeUndefined();
    expect(localFlagOn).not.toHaveBeenCalled();
    expect(appendFile).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledWith(
      "[hook:feedback] timing not recorded: not inside a git checkout\n",
    );
  });
});
