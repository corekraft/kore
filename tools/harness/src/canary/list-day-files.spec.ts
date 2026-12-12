import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { listDayFiles, type DayFileRange } from "./list-day-files.js";

const RANGE: DayFileRange = {
  context: "kore-vps",
  namespace: "canary-prober",
  fromDay: "2026-12-05",
  toDay: "2026-12-07",
};

const ALLOWED_CALL = [
  "--context",
  "kore-vps",
  "-n",
  "canary-prober",
  "exec",
  "deploy/canary-log-reader",
  "--",
  "ls",
  "/var/lib/canary/logs",
];

const WRITE_OR_SHELL_WORDS = ["tee", "cp", "rm", "touch", "sh", "bash"];

function fakeRunner(result: Partial<RunResult> = {}) {
  const run = vi.fn<Runner["run"]>(async () => ({
    stdout: "",
    stderr: "",
    code: 0,
    ...result,
  }));
  return { runner: { run }, run };
}

describe("listDayFiles", () => {
  it("passes --context before the verb, so the call names its context", async () => {
    const { runner, run } = fakeRunner();

    await listDayFiles(runner, RANGE);

    const [command, args] = run.mock.calls[0] ?? [];
    expect(command).toBe("kubectl");
    expect(args?.[0]).toBe("--context");
    expect(args?.[1]).toBe("kore-vps");
    expect(args?.indexOf("--context")).toBeLessThan(args?.indexOf("exec") ?? 0);
  });

  it("makes only one call, a read-only ls of the log directory", async () => {
    const { runner, run } = fakeRunner();

    await listDayFiles(runner, RANGE);

    expect(run.mock.calls).toHaveLength(1);
    for (const [command, args] of run.mock.calls) {
      expect(command).toBe("kubectl");
      expect(args).toEqual(ALLOWED_CALL);
      for (const word of WRITE_OR_SHELL_WORDS) {
        expect(args).not.toContain(word);
      }
    }
  });

  it("returns the day files in range, in order, and ignores every other name", async () => {
    const { runner } = fakeRunner({
      stdout: [
        "2026-12-07",
        "README.txt",
        "2026-12-04",
        "2026-12-06.gz",
        "2026-12-06",
        "2026-12-05",
        "2026-12-08",
        "",
      ].join("\n"),
    });

    await expect(listDayFiles(runner, RANGE)).resolves.toEqual([
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
    ]);
  });

  it("gives an error that names the --context flag and how to set it, and makes no call, when the context is empty", async () => {
    const { runner, run } = fakeRunner();

    await expect(
      listDayFiles(runner, { ...RANGE, context: "" }),
    ).rejects.toThrow("--context <name>");
    expect(run).not.toHaveBeenCalled();
  });
});

describe("listDayFiles when kubectl fails", () => {
  it("gives an error with the command name and the exit code when kubectl fails, saying the pod and the flag", async () => {
    const { runner } = fakeRunner({
      code: 1,
      stderr:
        'Error from server (NotFound): pods "canary-log-reader" not found',
    });

    const failure = listDayFiles(runner, RANGE);

    await expect(failure).rejects.toThrow("kubectl");
    await expect(failure).rejects.toThrow("exit code 1");
    await expect(failure).rejects.toThrow(
      "If the log reader pod is not running, the flag canary-prober must be on in this environment.",
    );
    await expect(failure).rejects.toThrow(
      "describe pod -l app.kubernetes.io/name=canary-log-reader",
    );
  });

  it("leads the error with kubectl's own stderr, and keeps the command name and exit code, when the failure is not about the pod", async () => {
    const { runner } = fakeRunner({
      code: 1,
      stderr: "Unable to connect to the server: dial tcp: i/o timeout",
    });

    const failure = listDayFiles(runner, RANGE);

    await expect(failure).rejects.toThrow(
      /^Unable to connect to the server: dial tcp: i\/o timeout/,
    );
    await expect(failure).rejects.toThrow("kubectl failed with exit code 1");
  });
});
