import { describe, expect, it, vi } from "vitest";
import {
  heavyRunFindings,
  type GuardContext,
  type Verdict,
} from "../../src/hook/index.js";

const ctx = {} as GuardContext;
const allow: Verdict = { action: "allow" };
const LAUNCH = "harness harness heavy-run";

const PROGRAMS_IN_FRONT = [
  "env -i",
  "timeout 5",
  "sudo -u root",
  "nohup",
  "nice -n 5",
  "xargs",
  "exec",
  "/usr/bin/env",
  "npx",
  "bunx",
  "pnpm",
  "yarn",
  "time -p",
  ">/dev/null",
  "> /dev/null",
  "2>/dev/null",
  "2>&1",
];

const PREFIXES_KEPT = [
  "FOO=1",
  "then",
  "!",
  "{",
  "(",
  "time",
  "builtin",
  "command",
];

describe("heavyRunFindings refuses a heavy run behind another program or a redirect", () => {
  it.each(PROGRAMS_IN_FRONT)(
    "refuses a heavy run behind %s, with the form rule, and does not judge it",
    async (program) => {
      const judge = vi.fn().mockResolvedValue(allow);

      const found = await heavyRunFindings(
        `${program} ${LAUNCH} -- cp a b`,
        ctx,
        judge,
      );

      expect(found).toEqual([
        expect.objectContaining({
          action: "block",
          rule: "heavy-run-form",
          message: expect.stringContaining(
            "Start the heavy run itself, without another program in front.",
          ),
        }),
      ]);
      expect(judge).not.toHaveBeenCalled();
    },
  );
});

describe("heavyRunFindings reads a launch behind each prefix the shell skips", () => {
  it.each(PREFIXES_KEPT)(
    "judges the command after the separator of a heavy run behind %s",
    async (prefix) => {
      const judge = vi.fn().mockResolvedValue(allow);

      await heavyRunFindings(`${prefix} ${LAUNCH} -- cp a b`, ctx, judge);

      const judged = /^[A-Za-z_]\w*=/.test(prefix)
        ? `${prefix} cp a b`
        : "cp a b";
      expect(judge).toHaveBeenCalledWith(judged, ctx);
    },
  );

  it.each(PREFIXES_KEPT)(
    "refuses a heavy run behind %s that has no separator",
    async (prefix) => {
      const judge = vi.fn().mockResolvedValue(allow);

      const found = await heavyRunFindings(
        `${prefix} ${LAUNCH} make`,
        ctx,
        judge,
      );

      expect(found).toEqual([
        expect.objectContaining({ action: "block", rule: "heavy-run-form" }),
      ]);
      expect(judge).not.toHaveBeenCalled();
    },
  );

  it("judges the command of a heavy run started through node with the harness script", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    await heavyRunFindings(
      "node skills/bin/harness.mjs harness heavy-run -- cp a b",
      ctx,
      judge,
    );

    expect(judge).toHaveBeenCalledWith("cp a b", ctx);
  });

  it("refuses a heavy run started through the harness shell script with no separator", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    const found = await heavyRunFindings(
      ".claude/hooks/harness.sh harness heavy-run make",
      ctx,
      judge,
    );

    expect(found).toEqual([
      expect.objectContaining({ action: "block", rule: "heavy-run-form" }),
    ]);
  });
});

describe("heavyRunFindings reads a heavy run inside a script or a substitution", () => {
  it("refuses a heavy run written inside a shell script with no separator", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    const found = await heavyRunFindings(
      "bash -c 'harness harness heavy-run make'",
      ctx,
      judge,
    );

    expect(found).toEqual([
      expect.objectContaining({ action: "block", rule: "heavy-run-form" }),
    ]);
  });

  it("judges the command of a heavy run written inside eval", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    await heavyRunFindings(
      "eval 'harness harness heavy-run -- cp a b'",
      ctx,
      judge,
    );

    expect(judge).toHaveBeenCalledWith("cp a b", ctx);
  });

  it("judges the command of a heavy run inside a command substitution", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    await heavyRunFindings(
      "echo $(harness harness heavy-run -- cp a b)",
      ctx,
      judge,
    );

    expect(judge).toHaveBeenCalledWith("cp a b", ctx);
  });

  it("allows the help request of a heavy run", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    expect(await heavyRunFindings(`${LAUNCH} --help`, ctx, judge)).toEqual([]);
  });
});

describe("heavyRunFindings refuses a command that names the launch words as unquoted arguments", () => {
  it("names the quotes as the fix", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    const found = await heavyRunFindings(
      "grep -rn harness harness heavy-run .",
      ctx,
      judge,
    );

    expect(found).toEqual([
      expect.objectContaining({
        action: "block",
        rule: "heavy-run-form",
        message: expect.stringContaining(
          "Put a text that only names this command in quotes.",
        ),
      }),
    ]);
  });

  it("allows the same words when they are quoted", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    expect(
      await heavyRunFindings(
        "grep -rn 'harness harness heavy-run' .",
        ctx,
        judge,
      ),
    ).toEqual([]);
  });
});

const NAMES_NOTHING = [
  "grep -rn heavy-run tools/harness",
  "git log --grep heavy-run -- tools/harness",
  'git commit -m "fix(harness): heavy-run and harness in one message"',
  "cat tools/harness heavy-run",
];

const NAMES_THE_LAUNCH = [
  "grep -rn harness harness heavy-run .",
  "harness>/dev/null heavy-run -- rm -f x",
  "grep harness heavy-run>/dev/null",
];

describe("heavyRunFindings names a launch by the word harness and a word that starts with heavy-run", () => {
  it.each(NAMES_NOTHING)(
    "allows %s, which names no launch",
    async (command) => {
      const judge = vi.fn().mockResolvedValue(allow);

      expect(await heavyRunFindings(command, ctx, judge)).toEqual([]);
      expect(judge).not.toHaveBeenCalled();
    },
  );

  it.each(NAMES_THE_LAUNCH)(
    "refuses %s, which names the launch with a word that is not one launch",
    async (command) => {
      const judge = vi.fn().mockResolvedValue(allow);

      expect(await heavyRunFindings(command, ctx, judge)).toEqual([
        expect.objectContaining({ action: "block", rule: "heavy-run-form" }),
      ]);
      expect(judge).not.toHaveBeenCalled();
    },
  );

  it("still judges a launch by the short name", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    await heavyRunFindings(`${LAUNCH} -- rm -f x`, ctx, judge);

    expect(judge).toHaveBeenCalledWith("rm -f x", ctx);
  });

  it("still judges a launch by a path to the program", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    await heavyRunFindings(
      "/home/agent/skills/bin/harness.mjs harness heavy-run -- rm -f x",
      ctx,
      judge,
    );

    expect(judge).toHaveBeenCalledWith("rm -f x", ctx);
  });

  it("still judges a launch through node and the harness script", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    await heavyRunFindings(
      "node skills/bin/harness.mjs harness heavy-run -- rm -f x",
      ctx,
      judge,
    );

    expect(judge).toHaveBeenCalledWith("rm -f x", ctx);
  });
});

describe("heavyRunFindings gives the judge the assignments in front of a launch, in order", () => {
  it("judges GIT_DIR and GIT_WORK_TREE with the command", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    await heavyRunFindings(
      `GIT_DIR=/x GIT_WORK_TREE=/y ${LAUNCH} -- git push origin main`,
      ctx,
      judge,
    );

    expect(judge).toHaveBeenCalledWith(
      "GIT_DIR=/x GIT_WORK_TREE=/y git push origin main",
      ctx,
    );
  });

  it("judges two assignments in a row with the command", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    await heavyRunFindings(`FOO=1 BAR=2 ${LAUNCH} -- ls`, ctx, judge);

    expect(judge).toHaveBeenCalledWith("FOO=1 BAR=2 ls", ctx);
  });

  it("judges an assignment in front and one after the separator, in the order the shell gives them", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    await heavyRunFindings(`GIT_DIR=/x ${LAUNCH} -- FOO=1 ls`, ctx, judge);

    expect(judge).toHaveBeenCalledWith("GIT_DIR=/x FOO=1 ls", ctx);
  });
});
