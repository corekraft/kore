import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import type { PushedMerge } from "./report.js";
import {
  CallLogError,
  parseCallLog,
  readCallLog,
  requestReport,
  requestsOf,
} from "./requests.js";

const PUSHED = "2027-01-02T08:00:00Z";
const at = (time: string) => Date.parse(time);
const clock = (minutes: number, seconds = 0) =>
  new Date(at(PUSHED) + (minutes * 60 + seconds) * 1000).toISOString();

const merge = (number: number, pushedAt: string, mergedAt: string) => ({
  number,
  pushedAt,
  mergedAt,
});

const logLine = (stamp: string, outcome = "reader") =>
  [stamp, outcome, "-", "-", "pr view 1"].join("\t");

function logOf(stamps: string[], outcome?: string): string {
  return `${stamps.map((stamp) => logLine(stamp, outcome)).join("\n")}\n`;
}

describe("the GitHub requests of each merge", () => {
  it("gives 20 requests for each merge of a log with 40 calls and 2 merges", () => {
    const first = Array.from({ length: 20 }, (_, i) => clock(0, 30 * (i + 1)));
    const second = Array.from({ length: 20 }, (_, i) =>
      clock(20, 30 * (i + 1)),
    );
    const merges: PushedMerge[] = [
      merge(1, PUSHED, clock(10)),
      merge(2, clock(20), clock(30)),
    ];
    const report = requestReport(
      merges,
      parseCallLog(logOf([...first, ...second])),
    );
    expect(report.merges).toEqual([
      { number: 1, requests: 20 },
      { number: 2, requests: 20 },
    ]);
    expect(report.sum).toBe(40);
    expect(report.notKnown).toBe(0);
  });

  it("counts a call at the merge time, and no call at the push time", () => {
    const times = [at(PUSHED), at(clock(10))];
    expect(requestsOf(merge(1, PUSHED, clock(10)), times)).toBe(1);
  });

  it("gives not known, and not zero, for a merge with no call in its window", () => {
    const merges = [merge(1, clock(20), clock(30))];
    const report = requestReport(merges, parseCallLog(logOf([clock(5)])));
    expect(report.merges).toEqual([{ number: 1, requests: null }]);
    expect(report.notKnown).toBe(1);
    expect(report.sum).toBe(0);
  });

  it("leaves out a refused call, because it never reached GitHub", () => {
    const text = logOf([clock(1)], "refused");
    expect(parseCallLog(text)).toEqual({ times: [], malformed: 0 });
  });

  it("counts a line with no time or with the wrong fields as malformed, and reads the rest", () => {
    const text = [
      logLine(clock(1)),
      "not a time\treader\t-\t-\tgh api rate_limit",
      "a line with two fields\treader",
      "",
    ].join("\n");
    expect(parseCallLog(text)).toEqual({ times: [at(clock(1))], malformed: 2 });
  });
});

describe("reading the call log", () => {
  it("reads each day file of the log, and skips a file that is not a day", async () => {
    const files: Record<string, string> = {
      "2027-01-01.tsv": logOf([clock(1)]),
      "2027-01-02.tsv": logOf([clock(2), clock(3)]),
    };
    const readFile = vi.fn(
      async (path: string) => files[path.split("/").at(-1) ?? ""] ?? "",
    );
    const fs: Pick<FileSystem, "readdir" | "readFile"> = {
      readdir: async () => ["2027-01-02.tsv", "notes.txt", "2027-01-01.tsv"],
      readFile,
    };
    const read = await readCallLog(fs, "/log");
    expect(read.times).toHaveLength(3);
    expect(readFile).not.toHaveBeenCalledWith(
      expect.stringContaining("notes.txt"),
    );
  });

  it("names the directory, the cause and the check when the directory cannot be read", async () => {
    const missing = Object.assign(
      new Error("ENOENT: no such file or directory, scandir '/missing'"),
      { code: "ENOENT" },
    );
    const fs: Pick<FileSystem, "readdir" | "readFile"> = {
      readdir: async () => {
        throw missing;
      },
      readFile: async () => "",
    };
    const failure = readCallLog(fs, "/missing");
    await expect(failure).rejects.toBeInstanceOf(CallLogError);
    await expect(failure).rejects.toThrow(
      "cannot read the call log at `/missing`: ENOENT: no such file or directory, scandir '/missing'. Check that the directory exists and is readable, and that it is the directory that the gh wrapper writes its call log to.",
    );
  });

  it("passes on an error that is not a file error, so a fault in the reader is not hidden", async () => {
    const fs: Pick<FileSystem, "readdir" | "readFile"> = {
      readdir: async () => {
        throw new TypeError("a fault in the reader");
      },
      readFile: async () => "",
    };
    const failure = readCallLog(fs, "/log");
    await expect(failure).rejects.toBeInstanceOf(TypeError);
    await expect(failure).rejects.toThrow("a fault in the reader");
  });
});
