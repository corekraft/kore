import { describe, expect, it, vi } from "vitest";
import {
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
    broken.entry = () => Promise.reject(new Error("EMFILE:\ntoo many files"));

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
    deps.fs.appendFile = () => Promise.reject(new Error("EACCES: append"));

    await expect(requireJudge(deps, "merge")).resolves.toBeUndefined();

    expect(stderr.mock.calls.map(([text]) => text)).toEqual([
      expect.stringContaining("EACCES: ledger"),
      expect.stringMatching(/could not be written to .*ledger\.jsonl.*\n$/),
    ]);
    expect(LEDGER).toContain("ledger.jsonl");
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
});
