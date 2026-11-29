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
  const deps = {
    fs: { appendFile },
    root: () => Promise.resolve("/work/tree"),
    clock: { now: () => NOW },
  } as unknown as CliDeps;
  return { deps, appendFile };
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

  it("swallows a failed write, so a timing never changes a hook's verdict", async () => {
    const { deps, appendFile } = depsOf();
    appendFile.mockRejectedValue(new Error("disk full"));
    await expect(
      recordHookTime(deps, "guard", undefined, payload, () => 1),
    ).resolves.toBeUndefined();
  });
});
