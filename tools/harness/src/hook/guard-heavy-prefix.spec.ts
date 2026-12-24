import { describe, expect, it, vi } from "vitest";
import { heavyRunFindings } from "./guard-heavy-form.js";
import type { GuardContext, Verdict } from "./guard-verdict.js";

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

  it("allows the help request of a heavy run behind a prefix", async () => {
    const judge = vi.fn().mockResolvedValue(allow);

    expect(
      await heavyRunFindings(`timeout 5 ${LAUNCH} --help`, ctx, judge),
    ).toEqual([]);
  });
});
