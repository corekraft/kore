import { describe, expect, it } from "vitest";
import { Ledger } from "../ledger/index.js";
import type { CliDeps, ProcessTable } from "../runtime/index.js";
import { overlay, testHarness } from "../testing/index.js";
import { requireJudge, type JudgeAct } from "./caller.js";
import { JudgeError } from "./errors.js";

const ACTS: JudgeAct[] = ["merge", "approve", "send back"];
const OVERLAY = "/repo/infra/environments/local/environment.yaml";
const LEDGER = "/repo/.kore/state/ledger.jsonl";

interface Fake {
  name: string;
  program?: string;
  values?: Map<string, string>;
}

const shell: Fake = { name: "bash", program: "/usr/bin/bash" };

function claude(role?: string, name?: string): Fake {
  const values = new Map<string, string>();
  if (role !== undefined) {
    values.set("KORE_ROLE", role);
  }
  if (name !== undefined) {
    values.set("KORE_AGENT", name);
  }
  return { name: "claude", program: "/opt/claude/claude", values };
}

const judge = claude("judge", "judge-a");
const writer = claude("writer", "writer-a");

function table(...above: (Fake | undefined)[]): ProcessTable {
  const all: (Fake | undefined)[] = [{ name: "node" }, ...above];
  return {
    pid: 100,
    entry: (pid) => {
      const found = all[pid - 100];
      const parent = pid - 99 < all.length ? pid + 1 : 0;
      return Promise.resolve(
        found && { parent, name: found.name, program: found.program },
      );
    },
    startValues: (pid) => Promise.resolve(all[pid - 100]?.values),
  };
}

interface Setup {
  processes?: ProcessTable | undefined;
  on?: boolean;
  launches?: [name: string, role: string][];
  files?: Record<string, string>;
  env?: Record<string, string>;
  bundle?: string;
  cwd?: string;
}

async function depsOf(setup: Setup = {}): Promise<CliDeps> {
  const { on = true, launches = [["judge-a", "judge"]] } = setup;
  const { deps } = testHarness({
    env: setup.env ?? {},
    files: {
      "/repo/.git/HEAD": "ref: refs/heads/main\n",
      [OVERLAY]: overlay({ "judge-role-check": on }),
      ...setup.files,
    },
  });
  const ledger = new Ledger(deps.fs, deps.clock, deps.ids, LEDGER);
  for (const [agent, role] of launches) {
    await ledger.record({
      source: "terminal",
      kind: "session.launch",
      occurredAt: deps.clock.now().toISOString(),
      pane: "p1",
      agent,
      role,
      tier: "claude-sonnet-5-6",
    });
  }
  return {
    ...deps,
    cwd: setup.cwd ?? deps.cwd,
    bundleUrl: setup.bundle ?? "file:///repo/skills/bin/harness.mjs",
    ...("processes" in setup
      ? { processes: setup.processes }
      : { processes: table(shell, judge) }),
  } as CliDeps;
}

const refusal = async (setup: Setup, act: JudgeAct = "merge") => {
  const deps = await depsOf(setup);
  const error = await requireJudge(deps, act).then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(JudgeError);
  return (error as JudgeError).message;
};

describe("where the role check applies", () => {
  it.each(ACTS)("lets a launched judge session %s", async (act) => {
    await expect(requireJudge(await depsOf(), act)).resolves.toBeUndefined();
  });

  it("checks nothing while the flag is off", async () => {
    const deps = await depsOf({ on: false, processes: table(writer) });

    await expect(requireJudge(deps, "merge")).resolves.toBeUndefined();
  });

  it("checks nothing with no bundle location", async () => {
    const deps = await depsOf({ processes: table(writer) });
    delete deps.bundleUrl;

    await expect(requireJudge(deps, "merge")).resolves.toBeUndefined();
  });

  it("reads the checkout the command runs in when the bundle is in none", async () => {
    const message = await refusal({
      bundle: "file:///elsewhere/skills/bin/x.mjs",
      cwd: "/repo/tools/harness",
      processes: table(writer),
    });

    expect(message).toContain('the wrong role, "writer"');
  });

  it("checks nothing when neither the bundle nor the command is in a checkout", async () => {
    const deps = await depsOf({
      bundle: "file:///elsewhere/skills/bin/x.mjs",
      processes: table(writer),
    });

    await expect(requireJudge(deps, "merge")).resolves.toBeUndefined();
  });

  it("reads the flag and the ledger of the main checkout from a worktree", async () => {
    const message = await refusal({
      bundle: "file:///repo/.claude/worktrees/w/skills/bin/harness.mjs",
      processes: table(writer),
      files: {
        "/repo/.claude/worktrees/w/.git": "gitdir: /repo/.git/worktrees/w\n",
        "/repo/.git/worktrees/w/commondir": "../..\n",
      },
    });

    expect(message).toContain('the wrong role, "writer"');
  });

  it("refuses when the checkout names no main checkout", async () => {
    const message = await refusal({
      bundle: "file:///repo/w/skills/bin/harness.mjs",
      files: { "/repo/w/.git": "not a pointer\n" },
    });

    expect(message).toContain("the main checkout cannot be found");
  });
});

describe("the role the commands ask for", () => {
  it.each([
    ["merge" as const, "no claude process is above this command"],
    ["approve" as const, "no claude process is above this command"],
  ])("refuses to %s with no claude process above", async (act, reason) => {
    const message = await refusal({ processes: table(shell) }, act);

    expect(message).toContain(`Not allowed to ${act} this pull request`);
    expect(message).toContain(reason);
    expect(message).toContain("harness session spawn --role judge");
  });

  it("lets a command with no claude process above send back", async () => {
    const deps = await depsOf({ processes: table(shell) });

    await expect(requireJudge(deps, "send back")).resolves.toBeUndefined();
  });

  it.each(ACTS)(
    "refuses to %s under a claude process with no role",
    async (act) => {
      const message = await refusal(
        { processes: table(claude(undefined, "judge-a")) },
        act,
      );

      expect(message).toContain("has no KORE_ROLE");
    },
  );

  it.each(ACTS)("refuses to %s for another role", async (act) => {
    const message = await refusal({ processes: table(writer) }, act);

    expect(message).toContain('the wrong role, "writer"');
    expect(message).toContain("Only a session with the role judge may");
    expect(message).toContain("harness session spawn --role judge");
  });

  it.each([
    ["a judge started under a writer", [judge, shell, writer]],
    ["a writer started under a judge", [writer, shell, judge]],
    ["two judges with two names", [judge, claude("judge", "judge-b")]],
  ])("refuses %s", async (_case, above) => {
    const message = await refusal({ processes: table(...above) });

    expect(message).toContain("differ in role or name");
  });
});

describe("the claude processes the role check reads", () => {
  it.each([
    [
      "whose start environment cannot be read",
      { name: "claude" },
      "the start environment of a claude process above this command cannot be read",
    ],
    ["with no name", claude("judge"), "has no KORE_AGENT"],
  ])("refuses a claude process %s", async (_case, above, reason) => {
    const message = await refusal({ processes: table(above, judge) });

    expect(message).toContain(reason);
  });

  it.each([
    ["by its name", { name: "claude", program: "/opt/other" }],
    ["by its program", { name: "renamed", program: "/opt/x/claude" }],
    ["by a replaced program", { name: "r", program: "/opt/claude (deleted)" }],
    ["with no readable program", { name: "claude" }],
  ])("takes a process as claude %s", async (_case, above) => {
    const message = await refusal({
      processes: table({ ...above, values: new Map() }),
    });

    expect(message).toContain("has no KORE_ROLE");
  });

  it.each([
    ["no table", undefined],
    ["no entry for the command itself", table()],
  ])("refuses with %s of processes", async (_case, processes) => {
    const blind = processes && {
      ...processes,
      entry: () => Promise.resolve(undefined),
    };

    const message = await refusal({ processes: blind }, "send back");

    expect(message).toContain(
      "the processes above this command cannot be read",
    );
  });

  it.each(ACTS)(
    "refuses to %s when a process above cannot be read",
    async (act) => {
      const message = await refusal(
        { processes: table(shell, judge, undefined, writer) },
        act,
      );

      expect(message).toContain(
        "the processes above this command cannot be read",
      );
    },
  );
});

describe("the launch record the role check matches", () => {
  it("refuses a judge session with no launch record", async () => {
    const message = await refusal({ launches: [["judge-b", "judge"]] });

    expect(message).toContain('there is no launch record for "judge-a"');
    expect(message).not.toContain("wrong role");
  });

  it("goes by the newest launch record of the name", async () => {
    const message = await refusal({
      launches: [
        ["judge-a", "judge"],
        ["judge-a", "writer"],
      ],
    });

    expect(message).toContain('newest launch record of "judge-a"');
    expect(message).toContain('the role "writer"');
  });

  it("refuses when the ledger cannot be read", async () => {
    const deps = await depsOf();
    deps.fs.readLines = () => {
      throw new Error("EACCES: ledger");
    };

    await expect(requireJudge(deps, "merge")).rejects.toThrow(
      "the launch records cannot be read (EACCES: ledger)",
    );
  });

  it("refuses when the flag cannot be read", async () => {
    const message = await refusal({ files: { [OVERLAY]: "{" } });

    expect(message).toContain("judge-role-check flag cannot be read");
  });

  it("takes no role or name from the variables of the command", async () => {
    const forged = await refusal({
      env: { KORE_ROLE: "judge", KORE_AGENT: "judge-a" },
      processes: table(writer),
    });
    const cleared = await depsOf({ env: { KORE_ROLE: "writer" } });

    expect(forged).toContain('the wrong role, "writer"');
    await expect(requireJudge(cleared, "merge")).resolves.toBeUndefined();
  });
});
