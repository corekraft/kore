import { describe, expect, it, vi } from "vitest";
import {
  JUDGE_START,
  LEAD_START,
  LEDGER,
  claude,
  depsOf,
  judge,
  lead,
  reportsOf,
  shell,
  table,
  writer,
  type Setup,
} from "./caller-support.js";
import { report } from "./caller-report.js";
import { requireJudge, type JudgeAct } from "./caller.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

const ACTS: JudgeAct[] = ["merge", "approve", "send back", "land"];

async function observed(setup: Setup, act: JudgeAct = "merge") {
  const deps = await depsOf({ ...setup, on: false });
  const stderr = vi.fn<(text: string) => void>();
  const stdout = vi.fn<(text: string) => void>();
  deps.stderr = stderr;
  deps.stdout = stdout;

  await expect(requireJudge(deps, act)).resolves.toBeUndefined();

  expect(stdout).not.toHaveBeenCalled();
  return {
    lines: stderr.mock.calls.map(([text]) => text),
    reports: await reportsOf(deps),
  };
}

describe("the role check reports and refuses nothing while the flag is off", () => {
  it.each(ACTS)("lets another role %s and reports it", async (act) => {
    const { lines, reports } = await observed(
      { processes: table(shell, writer) },
      act,
    );

    expect(lines).toEqual([
      expect.stringMatching(
        new RegExp(
          `^judge-role-check reports only: ${act}: would refuse: yes.*writer.*\\n$`,
        ),
      ),
    ]);
    expect(reports).toEqual([
      {
        act,
        cause: "wrong-role",
        roleFound: "writer",
        wouldRefuse: true,
      },
    ]);
  });

  it.each([
    ["merge" as const, "judge", { processes: table(shell, judge) }],
    [
      "land" as const,
      "product-lead",
      {
        processes: table(lead),
        launches: [["lead-a", "product-lead"] as [string, string]],
      },
    ],
  ])("records a pass to %s too", async (act, roleFound, setup) => {
    const { lines, reports } = await observed(setup, act);

    expect(lines).toEqual([
      `judge-role-check reports only: ${act}: would refuse: no, role ${roleFound}.\n`,
    ]);
    expect(reports).toEqual([{ act, roleFound, wouldRefuse: false }]);
  });

  it("records a send back with no claude process as a pass", async () => {
    const { reports } = await observed(
      { processes: table(shell) },
      "send back",
    );

    expect(reports).toEqual([
      { act: "send back", cause: "no-claude", wouldRefuse: false },
    ]);
  });
});

describe("the causes the report names while the flag is off", () => {
  it.each([
    ["no-claude", { processes: table(shell) }],
    ["processes-unreadable", { processes: table(undefined) }],
    ["start-unreadable", { processes: table({ name: "claude" }) }],
    ["no-role", { processes: table(claude(undefined, "a")) }],
    ["no-name", { processes: table(claude("judge")) }],
    ["sessions-differ", { processes: table(judge, writer) }],
    ["no-launch-record", { launches: [] }],
    ["record-differs", { launches: [["judge-a", "writer"]] }],
  ] as [string, Setup][])("records the cause %s", async (cause, setup) => {
    const { reports } = await observed(setup);

    expect(reports).toEqual([
      expect.objectContaining({ cause, wouldRefuse: true }),
    ]);
  });

  it("goes on when the process table fails", async () => {
    const broken = table(judge);
    broken.entry = () =>
      Promise.reject(
        Object.assign(new Error("EMFILE:\ntoo many files"), { code: "EMFILE" }),
      );

    const { lines, reports } = await observed({ processes: broken });

    expect(lines).toEqual([expect.stringContaining("EMFILE: too many files")]);
    expect(reports).toEqual([
      { act: "merge", cause: "processes-unreadable", wouldRefuse: true },
    ]);
  });

  it("goes on when the check itself fails", async () => {
    const values = new Map<string, string>();
    values.get = () => {
      throw new Error("broken values");
    };

    const { lines, reports } = await observed({
      processes: table({ name: "claude", values }),
    });

    expect(lines).toEqual([expect.stringContaining("broken values")]);
    expect(reports).toEqual([
      { act: "merge", cause: "check-failed", wouldRefuse: true },
    ]);
  });

  it("keeps the role of the event free of other environment text", async () => {
    const { reports } = await observed({
      processes: table(claude("a b; c", "judge-a")),
    });

    expect(reports).toEqual([
      { act: "merge", cause: "wrong-role", wouldRefuse: true },
    ]);
  });

  it("says in one line each that the ledger cannot be read or written", async () => {
    const deps = await depsOf({ on: false });
    const stderr = vi.fn<(text: string) => void>();
    deps.stderr = stderr;
    deps.fs.readLines = () => {
      throw new Error("EACCES: ledger");
    };
    deps.fs.appendFile = () =>
      Promise.reject(
        Object.assign(new Error("EACCES: append"), { code: "EACCES" }),
      );

    await expect(requireJudge(deps, "merge")).resolves.toBeUndefined();

    expect(stderr.mock.calls.map(([text]) => text)).toEqual([
      expect.stringContaining("EACCES: ledger"),
      expect.stringMatching(/could not be written to .*ledger\.jsonl.*\n$/),
    ]);
    expect(LEDGER).toContain("ledger.jsonl");
  });
});

describe("the fix the report names for each fault that has none of its own", () => {
  it.each([
    ["wrong-role", "merge", { processes: table(shell, writer) }, JUDGE_START],
    [
      "record-differs",
      "merge",
      { launches: [["judge-a", "writer"]] },
      JUDGE_START,
    ],
    ["no-launch-record", "merge", { launches: [] }, JUDGE_START],
    ["no-claude", "merge", { processes: table(shell) }, JUDGE_START],
    [
      "no-role",
      "merge",
      { processes: table(claude(undefined, "judge-a")) },
      JUDGE_START,
    ],
    ["no-name", "merge", { processes: table(claude("judge")) }, JUDGE_START],
    [
      "sessions-differ",
      "merge",
      { processes: table(judge, writer) },
      JUDGE_START,
    ],
    ["wrong-role", "land", { processes: table(judge) }, LEAD_START],
  ] as [string, JudgeAct, Setup, string][])(
    "names the fix of %s on %s",
    async (cause, act, setup, fix) => {
      const { lines, reports } = await observed(setup, act);
      const [line = ""] = lines;

      expect(reports).toEqual([expect.objectContaining({ cause })]);
      expect(lines).toHaveLength(1);
      expect(line).toContain(`${act}: would refuse: yes: `);
      expect(line.endsWith(` ${fix}\n`)).toBe(true);
    },
  );

  it("names the fix when the report cannot be written", async () => {
    const deps = await depsOf({ on: false });
    const stderr = vi.fn<(text: string) => void>();
    deps.stderr = stderr;
    deps.fs.appendFile = () =>
      Promise.reject(
        Object.assign(new Error("EACCES: append"), { code: "EACCES" }),
      );

    await expect(requireJudge(deps, "merge")).resolves.toBeUndefined();

    expect(stderr.mock.calls.map(([text]) => text)).toEqual([
      "judge-role-check reports only: merge: would refuse: no, role judge.\n",
      `judge-role-check reports only: the report could not be written to ${LEDGER}: EACCES: append. Make that file writable by this user, then rerun the command.\n`,
    ]);
  });
});

describe("the fix the report names with each fault, in its line", () => {
  it("says the fix of a process table that cannot be read", async () => {
    const { lines } = await observed({ processes: table(undefined) });

    expect(lines).toEqual([
      "judge-role-check reports only: merge: would refuse: yes: the processes above this command cannot be read. Rerun the command. If it fails again, run it on the Linux host.\n",
    ]);
  });

  it("says the fix of a check that fails", async () => {
    const values = new Map<string, string>();
    values.get = () => {
      throw new Error("broken values");
    };

    const { lines } = await observed({
      processes: table({ name: "claude", values }),
    });

    expect(lines).toEqual([
      "judge-role-check reports only: merge: would refuse: yes: the check failed (broken values). Rerun the command. If it fails again, report the message above to the one who started this session.\n",
    ]);
  });

  it("reports an error that is no file or process code as the check failing", async () => {
    const broken = table(judge);
    broken.entry = () => Promise.reject(new TypeError("no entry"));

    const { lines, reports } = await observed({ processes: broken });

    expect(lines).toEqual([
      "judge-role-check reports only: merge: would refuse: yes: the check failed (no entry). Rerun the command. If it fails again, report the message above to the one who started this session.\n",
    ]);
    expect(reports).toEqual([
      { act: "merge", cause: "check-failed", wouldRefuse: true },
    ]);
  });
});

describe("the fix the report names for each way the record fails", () => {
  it("names the fix of a record that the ledger refuses", async () => {
    const deps = await depsOf({ on: false });
    const stderr = vi.fn<(text: string) => void>();
    deps.stderr = stderr;

    await report(deps, "/repo", "bogus" as JudgeAct, { role: "judge" });

    expect(stderr.mock.calls.map(([text]) => text)).toEqual([
      "judge-role-check reports only: bogus: would refuse: no, role judge.\n",
      expect.stringMatching(
        new RegExp(
          `^judge-role-check reports only: the report could not be written to ${LEDGER}: .+\\. Correct the record as the message above says, then rerun the command\\.\\n$`,
        ),
      ),
    ]);
  });

  it.each([
    ["EACCES", "Make that file writable by this user, then rerun the command."],
    ["EPERM", "Make that file writable by this user, then rerun the command."],
    [
      "ENOSPC",
      `Check that ${LEDGER} exists, has room and is writable (ENOSPC), then rerun.`,
    ],
  ])("names the fix of a write that fails with %s", async (code, fix) => {
    const deps = await depsOf({ on: false });
    const stderr = vi.fn<(text: string) => void>();
    deps.stderr = stderr;
    deps.fs.appendFile = () =>
      Promise.reject(Object.assign(new Error(`${code}: append`), { code }));

    await expect(requireJudge(deps, "merge")).resolves.toBeUndefined();

    expect(stderr.mock.calls.at(-1)).toEqual([
      `judge-role-check reports only: the report could not be written to ${LEDGER}: ${code}: append. ${fix}\n`,
    ]);
  });

  it("names the fix of an unexpected error and does not stop", async () => {
    const deps = await depsOf({ on: false });
    const stderr = vi.fn<(text: string) => void>();
    deps.stderr = stderr;
    deps.fs.appendFile = () => Promise.reject(new TypeError("no append"));

    await expect(requireJudge(deps, "merge")).resolves.toBeUndefined();

    expect(stderr.mock.calls.map(([text]) => text)).toEqual([
      "judge-role-check reports only: merge: would refuse: no, role judge.\n",
      `judge-role-check reports only: the report could not be written to ${LEDGER}: no append. Report the message above to the one who started this session.\n`,
    ]);
  });
});
