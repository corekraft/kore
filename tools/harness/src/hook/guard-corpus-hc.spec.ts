import { describe, expect, it } from "vitest";
import { CORPUS } from "./guard-corpus.js";
import { HC_AUDIT, HC_LAUNCH_AUDIT, HC_ORDINARY } from "./guard-corpus-hc.js";
import { READ_ONLY_ROLES } from "./guard-roles.js";

describe("hc corpus data", () => {
  it.each(READ_ONLY_ROLES)(
    "holds no role-read-only hc refusal for %s: its role definition bounds it (#2763 b)",
    (role) => {
      expect(
        CORPUS.filter(
          (c) =>
            c.role === role &&
            c.rule === "role-read-only" &&
            c.tool === "Bash" &&
            /\bhc\b/.test(c.input),
        ),
      ).toEqual([]);
    },
  );

  it("never refuses a claude launch in hc's form under the launch rule, which audits it instead", () => {
    expect(CORPUS.some((c) => c.rule === "bare-agent-start-hc")).toBe(false);
  });

  it("audits a bare claude launch in hc's form, by name, by path and inside a shell script, under bare-agent-start-hc", () => {
    expect(HC_LAUNCH_AUDIT).toContainEqual({
      tool: "Bash",
      input: "hc run --bg -- claude",
      rule: "bare-agent-start-hc",
    });
    expect(HC_LAUNCH_AUDIT).toContainEqual({
      tool: "Bash",
      input: "hc run --bg -- /usr/local/bin/claude --agent x brief",
      rule: "bare-agent-start-hc",
    });
    expect(HC_LAUNCH_AUDIT).toContainEqual({
      tool: "Bash",
      input: 'hc run --bg -- sh -c "exec claude --agent x"',
      rule: "bare-agent-start-hc",
    });
    expect(HC_LAUNCH_AUDIT.every((c) => c.rule === "bare-agent-start-hc")).toBe(
      true,
    );
  });
});

describe("hc corpus data: the audit and the reads", () => {
  it("keeps the hc reads for the five read-only roles, and no hc write for any", () => {
    expect(HC_ORDINARY).toContainEqual({
      role: "reader",
      tool: "Bash",
      input: "hc get t1 --json",
    });
    expect(
      [...new Set(HC_ORDINARY.map((c) => c.role ?? ""))].sort((a, b) =>
        a.localeCompare(b),
      ),
    ).toEqual([
      "challenger",
      "judgment",
      "principles-review",
      "reader",
      "researcher",
    ]);
    expect(HC_ORDINARY.some((c) => c.role === "judge")).toBe(false);
    expect(HC_ORDINARY.some((c) => c.input.startsWith("hc send"))).toBe(false);
  });

  it("names the writer's and the decision-page role's raw hc writes as audit cases under role-hc-raw, and never as refused", () => {
    expect(HC_AUDIT).toContainEqual({
      role: "writer",
      tool: "Bash",
      input: "hc send t1 hi",
      rule: "role-hc-raw",
    });
    expect(HC_AUDIT).toContainEqual({
      role: "decision-page",
      tool: "Bash",
      input: "hc send t1 hi",
      rule: "role-hc-raw",
    });
    expect(
      HC_AUDIT.every(
        (c) =>
          (c.role === "writer" || c.role === "decision-page") &&
          c.rule === "role-hc-raw",
      ),
    ).toBe(true);
    expect(CORPUS.some((c) => c.rule === "role-hc-raw")).toBe(false);
  });
});
