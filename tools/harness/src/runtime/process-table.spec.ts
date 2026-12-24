import { describe, expect, it, vi } from "vitest";
import { processTable } from "./process-table.js";
import type { RunResult } from "./runner.js";

const NAMES = ["KORE_ROLE", "KORE_AGENT"];
const STATUS = "Name:\tclaude\nUmask:\t0022\nPPid:\t12\nUid:\t1001\n";

function sources(
  platform: NodeJS.Platform,
  files: Record<string, string> = {},
  answers: Record<string, string> = {},
) {
  const answer = (args: readonly string[]): RunResult => {
    const stdout = answers[args.slice(0, -2).join(" ")];
    return stdout === undefined
      ? { code: 1, stdout: "", stderr: "no such process" }
      : { code: 0, stdout, stderr: "" };
  };
  const run = vi.fn(
    (_command: string, args: readonly string[], _env?: object) =>
      Promise.resolve(answer(args)),
  );
  return {
    run,
    table: processTable({
      platform,
      pid: 40,
      runner: { run },
      readFile: (path: string) =>
        files[path] === undefined
          ? Promise.reject(new Error(`EACCES: ${path}`))
          : Promise.resolve(files[path]),
      readlink: (path: string) =>
        files[path] === undefined
          ? Promise.reject(new Error(`EACCES: ${path}`))
          : Promise.resolve(files[path]),
    }),
  };
}

const environ = (...entries: string[]) => `${entries.join("\0")}\0`;

describe("the process table on Linux", () => {
  it("gives the parent, name and program of a process", async () => {
    const { table } = sources("linux", {
      "/proc/30/status": STATUS,
      "/proc/30/exe": "/opt/claude",
    });

    expect(table.pid).toBe(40);
    expect(await table.entry(30)).toEqual({
      parent: 12,
      name: "claude",
      program: "/opt/claude",
    });
  });

  it("gives the entry without a program when the program cannot be read", async () => {
    const { table } = sources("linux", { "/proc/30/status": STATUS });

    expect(await table.entry(30)).toEqual({
      parent: 12,
      name: "claude",
      program: undefined,
    });
  });

  it("gives no entry for a process it cannot read", async () => {
    const { table } = sources("linux", { "/proc/31/status": "Name:\tx\n" });

    expect(await table.entry(30)).toBeUndefined();
    expect(await table.entry(31)).toBeUndefined();
  });

  it("gives only the named values of the start environment", async () => {
    const { table } = sources("linux", {
      "/proc/30/environ": environ(
        "HOME=/home/a",
        "KORE_ROLE=judge",
        "OTHER=KORE_AGENT=no",
        "KORE_AGENT=judge-a",
      ),
    });

    expect(await table.startValues(30, NAMES)).toEqual(
      new Map([
        ["KORE_ROLE", "judge"],
        ["KORE_AGENT", "judge-a"],
      ]),
    );
  });

  it.each([
    ["cannot be read", {}],
    ["is empty", { "/proc/30/environ": "" }],
    [
      "names a variable twice",
      { "/proc/30/environ": environ("KORE_ROLE=judge", "KORE_ROLE=writer") },
    ],
  ])("gives nothing when the start environment %s", async (_case, files) => {
    const { table } = sources("linux", files);

    expect(await table.startValues(30, NAMES)).toBeUndefined();
  });
});

const PARENT_AND_NAME = "-ww -o ppid= -o comm=";
const ARGUMENTS = "-ww -o command=";
const WITH_ENVIRONMENT = "-E -ww -o command=";

describe("the process table on macOS", () => {
  it("asks the system ps, with no inherited variable, for the parent and program", async () => {
    const { table, run } = sources(
      "darwin",
      {},
      { [PARENT_AND_NAME]: "   12 /opt/tools/claude\n" },
    );

    expect(await table.entry(30)).toEqual({
      parent: 12,
      name: "claude",
      program: "/opt/tools/claude",
    });
    expect(run).toHaveBeenCalledWith(
      "/bin/ps",
      ["-ww", "-o", "ppid=", "-o", "comm=", "-p", "30"],
      { env: {} },
    );
  });

  it("gives no entry when ps cannot show the process", async () => {
    const { table } = sources("darwin");

    expect(await table.entry(30)).toBeUndefined();
  });

  it("gives the named values shown after the arguments, and none from the arguments", async () => {
    const args = "claude say KORE_ROLE=writer";
    const { table } = sources(
      "darwin",
      {},
      {
        [ARGUMENTS]: `${args}\n`,
        [WITH_ENVIRONMENT]: `${args} HOME=/Users/a KORE_ROLE=judge KORE_AGENT=judge-a\n`,
      },
    );

    expect(await table.startValues(30, NAMES)).toEqual(
      new Map([
        ["KORE_ROLE", "judge"],
        ["KORE_AGENT", "judge-a"],
      ]),
    );
  });

  it.each([
    [
      "shows no environment",
      { [ARGUMENTS]: "claude\n", [WITH_ENVIRONMENT]: "claude\n" },
    ],
    [
      "cannot show the arguments",
      { [WITH_ENVIRONMENT]: "claude KORE_ROLE=judge\n" },
    ],
    ["cannot show the environment", { [ARGUMENTS]: "claude\n" }],
    [
      "shows other arguments the second time",
      {
        [ARGUMENTS]: "claude a\n",
        [WITH_ENVIRONMENT]: "claude b KORE_ROLE=judge\n",
      },
    ],
  ])("gives nothing when ps %s", async (_case, answers) => {
    const { table } = sources("darwin", {}, answers);

    expect(await table.startValues(30, NAMES)).toBeUndefined();
  });
});

describe("the process table on another platform", () => {
  it("gives no entry and no values", async () => {
    const { table } = sources("win32", { "/proc/30/status": STATUS });

    expect(await table.entry(30)).toBeUndefined();
    expect(await table.startValues(30, NAMES)).toBeUndefined();
  });
});
