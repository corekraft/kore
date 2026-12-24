import { describe, expect, it, vi } from "vitest";
import {
  heavyRunFindings,
  type GuardContext,
  type Verdict,
} from "../../src/hook/index.js";

const ctx = {} as GuardContext;
const allow: Verdict = { action: "allow" };
const LAUNCH = "harness harness heavy-run";

const PREFIXES = [
  "FOO=1",
  "env -i",
  "timeout 5",
  "sudo -u root",
  "nohup",
  "time",
  "nice -n 5",
  "xargs",
  "exec",
  "node skills/bin/harness.mjs",
  "/usr/bin/env",
  "then",
  "!",
  ">/dev/null",
  "> /dev/null",
  "2>/dev/null",
  "2>&1",
  "builtin",
  "command",
  "time -p",
  "{",
  "(",
  "npx",
  "bunx",
  "pnpm",
  "yarn",
];

describe("heavyRunFindings reads a launch behind each program prefix", () => {
  it.each(PREFIXES)(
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

  it.each(PREFIXES)(
    "judges the command after the separator of a heavy run behind %s",
    async (prefix) => {
      const judge = vi.fn().mockResolvedValue(allow);

      await heavyRunFindings(`${prefix} ${LAUNCH} -- cp a b`, ctx, judge);

      expect(judge).toHaveBeenCalledWith("cp a b", ctx);
    },
  );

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

  it("allows the help request of a heavy run behind a prefix", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    expect(
      await heavyRunFindings(`timeout 5 ${LAUNCH} --help`, ctx, judge),
    ).toEqual([]);
  });
});
