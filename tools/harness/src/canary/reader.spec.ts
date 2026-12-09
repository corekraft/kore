import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { dayRange } from "./counters.js";
import { listDayFiles, readDayFiles, type DayFileRange } from "./reader.js";

vi.mock("./counters.js", () => ({ dayRange: vi.fn() }));

const CALENDAR_DAYS = ["2026-12-05", "2026-12-06", "2026-12-07"];

beforeEach(() => {
  vi.mocked(dayRange).mockReturnValue(CALENDAR_DAYS);
});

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

const LISTED_DAYS = "2026-12-05\n2026-12-07\n";

function answeringRunner(
  answer: (args: readonly string[]) => Partial<RunResult>,
) {
  const run = vi.fn<Runner["run"]>(async (_command, args) => ({
    stdout: "",
    stderr: "",
    code: 0,
    ...answer(args),
  }));
  return { runner: { run }, run };
}

function catOf(day: string): readonly string[] {
  return [
    "--context",
    "kore-vps",
    "-n",
    "canary-prober",
    "exec",
    "deploy/canary-log-reader",
    "--",
    "cat",
    `/var/lib/canary/logs/${day}`,
  ];
}

function answerFor(
  files: Record<string, string>,
  listed = LISTED_DAYS,
): (args: readonly string[]) => Partial<RunResult> {
  return (args) => {
    if (args.at(-1) === "/var/lib/canary/logs") {
      return { stdout: listed };
    }
    const day = args.at(-1)?.split("/").at(-1) ?? "";
    return { stdout: files[day] ?? "" };
  };
}

describe("readDayFiles day list", () => {
  it("asks the day list for the days from the first day to the last day of the range", async () => {
    const { runner } = answeringRunner(answerFor({}, ""));

    await readDayFiles(runner, RANGE);

    expect(dayRange).toHaveBeenCalledWith("2026-12-05", "2026-12-07");
  });
});

describe("readDayFiles", () => {
  it("returns one entry for each calendar day in range, with the lines of each listed day and none for a day with no file", async () => {
    const { runner } = answeringRunner(
      answerFor({ "2026-12-05": "a\nb\n", "2026-12-07": "c\n" }),
    );

    await expect(readDayFiles(runner, RANGE)).resolves.toEqual([
      { day: "2026-12-05", lines: ["a", "b"] },
      { day: "2026-12-06", lines: [] },
      { day: "2026-12-07", lines: ["c"] },
    ]);
  });

  it("makes one ls call, then one cat call for each listed day in day order, and no cat call for a day with no file", async () => {
    const { runner, run } = answeringRunner(
      answerFor({ "2026-12-05": "a\n", "2026-12-07": "c\n" }),
    );

    await readDayFiles(runner, RANGE);

    expect(run.mock.calls.map(([, args]) => args)).toEqual([
      ALLOWED_CALL,
      catOf("2026-12-05"),
      catOf("2026-12-07"),
    ]);
  });

  it("passes --context before the verb on every call, and every call is a read-only ls or cat", async () => {
    const { runner, run } = answeringRunner(
      answerFor({ "2026-12-05": "a\n", "2026-12-07": "c\n" }),
    );

    await readDayFiles(runner, RANGE);

    for (const [command, args] of run.mock.calls) {
      expect(command).toBe("kubectl");
      expect(args?.[0]).toBe("--context");
      expect(args?.[1]).toBe("kore-vps");
      expect(args?.indexOf("--context")).toBeLessThan(
        args?.indexOf("exec") ?? 0,
      );
      expect(["ls", "cat"]).toContain(args?.at(-2));
      for (const word of WRITE_OR_SHELL_WORDS) {
        expect(args).not.toContain(word);
      }
    }
  });

  it("keeps an empty line in the middle of a file, and drops only the empty item after the last newline", async () => {
    const { runner } = answeringRunner(
      answerFor(
        {
          "2026-12-05": "a\n\nb\n",
          "2026-12-06": "",
          "2026-12-07": "c",
        },
        "2026-12-05\n2026-12-06\n2026-12-07\n",
      ),
    );

    await expect(readDayFiles(runner, RANGE)).resolves.toEqual([
      { day: "2026-12-05", lines: ["a", "", "b"] },
      { day: "2026-12-06", lines: [] },
      { day: "2026-12-07", lines: ["c"] },
    ]);
  });

  it("returns an empty list for every day, and makes one call, when no day file is listed", async () => {
    const { runner, run } = answeringRunner(answerFor({}, ""));

    await expect(readDayFiles(runner, RANGE)).resolves.toEqual([
      { day: "2026-12-05", lines: [] },
      { day: "2026-12-06", lines: [] },
      { day: "2026-12-07", lines: [] },
    ]);
    expect(run.mock.calls).toHaveLength(1);
  });
});

describe("readDayFiles when a call fails or is refused", () => {
  it("leads the error with kubectl's stderr, then names the command, when a cat call fails", async () => {
    const { runner } = answeringRunner((args) =>
      args.at(-2) === "cat"
        ? { code: 1, stderr: "boom" }
        : { stdout: "2026-12-05\n2026-12-06\n" },
    );

    await expect(readDayFiles(runner, RANGE)).rejects.toThrow(/^boom\n/);
    await expect(readDayFiles(runner, RANGE)).rejects.toThrow("kubectl failed");
  });

  it("names the exit code and the day file, and makes no call after the failed one", async () => {
    const { runner, run } = answeringRunner((args) =>
      args.at(-2) === "cat"
        ? { code: 1, stderr: "boom" }
        : { stdout: "2026-12-05\n2026-12-06\n" },
    );

    const failure = readDayFiles(runner, RANGE);

    await expect(failure).rejects.toThrow(
      "exit code 1 reading /var/lib/canary/logs/2026-12-05",
    );
    expect(run.mock.calls).toHaveLength(2);
  });

  it("starts the error with the exit code when kubectl wrote nothing to stderr", async () => {
    const { runner } = answeringRunner((args) =>
      args.at(-2) === "cat"
        ? { code: 1, stderr: "" }
        : { stdout: "2026-12-05\n" },
    );

    await expect(readDayFiles(runner, RANGE)).rejects.toThrow(
      /^kubectl failed with exit code 1/,
    );
  });

  it("gives an error that names the --context flag, and makes no call, when the context is empty", async () => {
    const { runner, run } = answeringRunner(answerFor({}));

    await expect(
      readDayFiles(runner, { ...RANGE, context: "" }),
    ).rejects.toThrow("--context <name>");
    expect(run).not.toHaveBeenCalled();
  });
});
