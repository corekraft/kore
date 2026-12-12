import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { dayRange } from "./counters.js";
import * as listDayFilesModule from "./list-day-files.js";
import * as reader from "./reader.js";
import { readDayFiles, type DayFileRange } from "./reader.js";

vi.mock("./counters.js", () => ({ dayRange: vi.fn() }));

const { listDayFilesMock } = vi.hoisted(() => ({
  listDayFilesMock: vi.fn(async () => ["2026-12-05"]),
}));

vi.mock("./list-day-files.js", () => ({
  listDayFiles: listDayFilesMock,
}));

const RANGE: DayFileRange = {
  context: "kore-vps",
  namespace: "canary-prober",
  fromDay: "2026-12-05",
  toDay: "2026-12-07",
};

const CALENDAR_DAYS = ["2026-12-05", "2026-12-06", "2026-12-07"];

const WRITE_OR_SHELL_WORDS = ["tee", "cp", "rm", "touch", "sh", "bash"];

beforeEach(() => {
  vi.mocked(dayRange).mockReturnValue(CALENDAR_DAYS);
  listDayFilesMock.mockResolvedValue(["2026-12-05", "2026-12-07"]);
});

describe("reader", () => {
  it("exports listDayFiles from the list-day-files module, the same function", () => {
    expect(reader.listDayFiles).toBe(listDayFilesModule.listDayFiles);
    expect(reader.listDayFiles).toBe(listDayFilesMock);
  });

  it("exposes exactly the two exports listDayFiles and readDayFiles", () => {
    expect(Object.keys(reader).sort()).toEqual([
      "listDayFiles",
      "readDayFiles",
    ]);
  });
});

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

function fakeRunner(files: Record<string, string>) {
  const run = vi.fn<Runner["run"]>(
    async (_command, args): Promise<RunResult> => {
      const day = args.at(-1)?.split("/").at(-1) ?? "";
      return { stdout: files[day] ?? "", stderr: "", code: 0 };
    },
  );
  return { runner: { run }, run };
}

describe("readDayFiles day list", () => {
  it("asks the day list for the days from the first day to the last day of the range", async () => {
    const { runner } = fakeRunner({});

    await readDayFiles(runner, RANGE);

    expect(dayRange).toHaveBeenCalledWith("2026-12-05", "2026-12-07");
    expect(listDayFilesMock).toHaveBeenCalledWith(runner, RANGE);
  });
});

describe("readDayFiles", () => {
  it("returns one entry for each calendar day in range, with the lines of each listed day and none for a day with no file", async () => {
    const { runner } = fakeRunner({
      "2026-12-05": "a\nb\n",
      "2026-12-07": "c\n",
    });

    await expect(readDayFiles(runner, RANGE)).resolves.toEqual([
      { day: "2026-12-05", lines: ["a", "b"] },
      { day: "2026-12-06", lines: [] },
      { day: "2026-12-07", lines: ["c"] },
    ]);
  });

  it("makes one cat call for each listed day in day order, and no cat call for a day with no file", async () => {
    const { runner, run } = fakeRunner({
      "2026-12-05": "a\n",
      "2026-12-07": "c\n",
    });

    await readDayFiles(runner, RANGE);

    expect(run.mock.calls.map(([, args]) => args)).toEqual([
      catOf("2026-12-05"),
      catOf("2026-12-07"),
    ]);
  });

  it("passes --context before the verb on every call, and every call is a read-only cat", async () => {
    const { runner, run } = fakeRunner({
      "2026-12-05": "a\n",
      "2026-12-07": "c\n",
    });

    await readDayFiles(runner, RANGE);

    for (const [command, args] of run.mock.calls) {
      expect(command).toBe("kubectl");
      expect(args?.[0]).toBe("--context");
      expect(args?.[1]).toBe("kore-vps");
      expect(args?.indexOf("--context")).toBeLessThan(
        args?.indexOf("exec") ?? 0,
      );
      expect(args?.at(-2)).toBe("cat");
      for (const word of WRITE_OR_SHELL_WORDS) {
        expect(args).not.toContain(word);
      }
    }
  });

  it("keeps an empty line in the middle of a file, and drops only the empty item after the last newline", async () => {
    listDayFilesMock.mockResolvedValue([
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
    ]);
    const { runner } = fakeRunner({
      "2026-12-05": "a\n\nb\n",
      "2026-12-06": "",
      "2026-12-07": "c",
    });

    await expect(readDayFiles(runner, RANGE)).resolves.toEqual([
      { day: "2026-12-05", lines: ["a", "", "b"] },
      { day: "2026-12-06", lines: [] },
      { day: "2026-12-07", lines: ["c"] },
    ]);
  });

  it("returns an empty list for every day, and makes no cat call, when listDayFiles lists no day file", async () => {
    listDayFilesMock.mockResolvedValue([]);
    const { runner, run } = fakeRunner({});

    await expect(readDayFiles(runner, RANGE)).resolves.toEqual([
      { day: "2026-12-05", lines: [] },
      { day: "2026-12-06", lines: [] },
      { day: "2026-12-07", lines: [] },
    ]);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("readDayFiles when a call fails or is refused", () => {
  function failingCatRunner(stderr: string) {
    const run = vi.fn<Runner["run"]>(async (_command, args) =>
      args.at(-2) === "cat"
        ? { stdout: "", stderr, code: 1 }
        : { stdout: "", stderr: "", code: 0 },
    );
    return { runner: { run }, run };
  }

  it("leads the error with kubectl's stderr, then names the command, when a cat call fails", async () => {
    const { runner } = failingCatRunner("boom");

    await expect(readDayFiles(runner, RANGE)).rejects.toThrow(/^boom\n/);
    await expect(readDayFiles(runner, RANGE)).rejects.toThrow("kubectl failed");
  });

  it("names the exit code and the day file, and makes no call after the failed one", async () => {
    const { runner, run } = failingCatRunner("boom");

    await expect(readDayFiles(runner, RANGE)).rejects.toThrow(
      "exit code 1 reading /var/lib/canary/logs/2026-12-05",
    );
    expect(run.mock.calls).toHaveLength(1);
  });

  it("starts the error with the exit code when kubectl wrote nothing to stderr", async () => {
    const { runner } = failingCatRunner("");

    await expect(readDayFiles(runner, RANGE)).rejects.toThrow(
      /^kubectl failed with exit code 1/,
    );
  });

  it("rejects with the error listDayFiles throws, and makes no cat call, when the day list fails", async () => {
    listDayFilesMock.mockRejectedValueOnce(new Error("listing failed"));
    const { runner, run } = fakeRunner({});

    await expect(readDayFiles(runner, RANGE)).rejects.toThrow("listing failed");
    expect(run).not.toHaveBeenCalled();
  });
});
