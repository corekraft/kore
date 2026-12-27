import { describe, expect, it, vi } from "vitest";
import {
  ACTS,
  JUDGE_START,
  LEAD_LAUNCH,
  LEAD_START,
  LEDGER,
  OVERLAY,
  claude,
  depsOf,
  judge,
  lead,
  refusal,
  shell,
  table,
  writer,
} from "./caller-support.js";
import { requireJudge } from "./caller.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

const PROCESS_FIX = "If it fails again, run it on the Linux host.";
const NO_RECORD =
  "This session has no launch record, so its role cannot be checked. Report to the one who started this session.";
const OUTSIDE = "/outside";
const BUNDLE_OUTSIDE = "file:///elsewhere/skills/bin/x.mjs";

describe("where the role check applies", () => {
  it.each(ACTS)("lets a launched judge session %s", async (act) => {
    await expect(requireJudge(await depsOf(), act)).resolves.toBeUndefined();
  });

  it("finds the checkout of the bundle when the command runs in none", async () => {
    const message = await refusal({ cwd: OUTSIDE, processes: table(writer) });

    expect(message).toContain('the wrong role, "writer"');
  });

  it("reads the checkout the command runs in when the bundle is in none", async () => {
    const message = await refusal({
      bundle: BUNDLE_OUTSIDE,
      cwd: "/repo/tools/harness",
      processes: table(writer),
    });

    expect(message).toContain('the wrong role, "writer"');
  });

  it.each([
    ["with the flag on", true],
    ["with the flag off", false],
  ])("refuses outside every checkout %s", async (_case, on) => {
    const message = await refusal({
      on,
      bundle: BUNDLE_OUTSIDE,
      cwd: OUTSIDE,
    });

    expect(message).toContain("no main checkout holds /elsewhere or /outside");
    expect(message).toContain("Run it from the main checkout.");
  });

  it("refuses outside every checkout when the bundle path is not known", async () => {
    const deps = await depsOf({ cwd: OUTSIDE });
    delete deps.bundleUrl;

    await expect(requireJudge(deps, "merge")).rejects.toThrow(
      "the path of the harness bundle is not known, and /outside is in no main checkout. Run it from the main checkout.",
    );
  });

  it("goes by the working folder when the bundle path is not known", async () => {
    const deps = await depsOf({ cwd: "/repo/tools", processes: table(writer) });
    delete deps.bundleUrl;

    await expect(requireJudge(deps, "merge")).rejects.toThrow(
      'the wrong role, "writer"',
    );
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
    expect(message).toContain(JUDGE_START);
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
    expect(message).toContain(JUDGE_START);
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

describe("the role the landing asks for", () => {
  it("lets a launched product-lead session land", async () => {
    const deps = await depsOf({
      launches: LEAD_LAUNCH,
      processes: table(shell, lead),
    });

    await expect(requireJudge(deps, "land")).resolves.toBeUndefined();
  });

  it.each([
    ["a judge", [shell, judge], 'the wrong role, "judge"'],
    ["a writer", [shell, writer], 'the wrong role, "writer"'],
    ["a session with no role", [claude(undefined, "a")], "has no KORE_ROLE"],
    ["no claude process", [shell], "no claude process is above this command"],
  ])("refuses to land for %s", async (_case, above, reason) => {
    const message = await refusal({ processes: table(...above) }, "land");

    expect(message).toContain("Not allowed to land this pull request");
    expect(message).toContain(reason);
    expect(message).toContain("Only a session with the role product-lead may");
    expect(message).toContain(LEAD_START);
    expect(message).not.toContain("session spawn");
  });

  it.each(ACTS)("refuses to %s for product-lead", async (act) => {
    const message = await refusal(
      { launches: LEAD_LAUNCH, processes: table(lead) },
      act,
    );

    expect(message).toContain('the wrong role, "product-lead"');
    expect(message).toContain(JUDGE_START);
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

  it("says the detail of a read that fails, then the fix", async () => {
    const broken = table(shell, judge);
    broken.startValues = () =>
      Promise.reject(new Error("Reading /proc/102/environ failed: EMFILE."));

    const message = await refusal({ processes: broken }, "merge");

    expect(message).toBe(
      "Not allowed to merge this pull request: the processes above this command cannot be read. Reading /proc/102/environ failed: EMFILE. Only a session with the role judge may. Rerun the command. If it fails again, run it on the Linux host.",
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

describe("what the role check says when it cannot read", () => {
  it.each([...ACTS, "land" as const])(
    "refuses to %s with the cause when a process cannot be read",
    async (act) => {
      const broken = table(shell, judge);
      broken.startValues = () =>
        Promise.reject(new Error("Reading /proc/102/environ failed: EMFILE."));

      const message = await refusal({ processes: broken }, act);

      expect(message).toContain(`Not allowed to ${act} this pull request`);
      expect(message).toContain(
        "the processes above this command cannot be read",
      );
      expect(message).toContain("Reading /proc/102/environ failed: EMFILE.");
      expect(message).not.toContain("no claude process");
    },
  );

  it.each([
    ["a process above", table(shell, undefined)],
    ["a claude start environment", table({ name: "claude" })],
  ])(
    "says how to read %s, not how to start a session",
    async (_case, processes) => {
      const message = await refusal({ processes });

      expect(message).toContain(PROCESS_FIX);
      expect(message).not.toContain("session spawn");
    },
  );
});

describe("the launch record the role check matches", () => {
  it.each(ACTS)(
    "refuses to %s for a judge session with no launch record",
    async (act) => {
      const message = await refusal({ launches: [["judge-b", "judge"]] }, act);

      expect(message).toBe(
        `Not allowed to ${act} this pull request. ${NO_RECORD}`,
      );
    },
  );

  it("refuses to land for a product lead with no launch record", async () => {
    const message = await refusal(
      { launches: [], processes: table(lead) },
      "land",
    );

    expect(message).toBe(`Not allowed to land this pull request. ${NO_RECORD}`);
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

  const access = `Give this user read access to \`${LEDGER}\`, then rerun the command.`;

  it.each([
    ["EACCES", access],
    ["EPERM", access],
    ["EIO", `Check that ${LEDGER} exists and is readable (EIO), then rerun.`],
  ])("says what to do when the ledger fails with %s", async (code, fix) => {
    const deps = await depsOf();
    deps.fs.readLines = () => {
      throw Object.assign(new Error(`${code}: ledger`), { code });
    };

    const message = String(
      await requireJudge(deps, "merge").catch((thrown: unknown) => thrown),
    );

    expect(message).toContain(
      `the launch records cannot be read (${code}: ledger).`,
    );
    expect(message).toContain(`may. ${fix}`);
    expect(message).not.toContain("session spawn");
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
