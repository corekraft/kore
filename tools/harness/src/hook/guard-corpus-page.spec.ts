import { describe, expect, it } from "vitest";
import * as pageCorpus from "./guard-corpus-page.js";

describe("decision-page corpus data", () => {
  it("exports only the allowed calls and the refused attempts", () => {
    expect(Object.keys(pageCorpus).sort()).toEqual([
      "PAGE_ALLOWED",
      "PAGE_REFUSED",
    ]);
  });

  it("names the decision-page role on every allowed call and every refused attempt", () => {
    const all = [...pageCorpus.PAGE_ALLOWED, ...pageCorpus.PAGE_REFUSED];
    expect(all.filter((c) => c.role !== "decision-page")).toEqual([]);
  });

  it("lists the page check, render and publish, the session report, and the page's own write as allowed calls", () => {
    const inputs = pageCorpus.PAGE_ALLOWED.map((c) => `${c.tool} ${c.input}`);
    for (const command of [
      "decision page check",
      "decision page render",
      "decision page publish",
      "session report",
    ]) {
      expect(
        inputs.some((i) => i.includes(command)),
        command,
      ).toBe(true);
    }
    expect(inputs).toContain("Write .kore/report/decision-page-1.json");
  });

  it("lists a merge, a flag activation, an outside write and a host secret as refused calls, each under its rule", () => {
    const refused = pageCorpus.PAGE_REFUSED;
    expect(refused).toContainEqual({
      role: "decision-page",
      tool: "Bash",
      input: "gh pr merge 1 --squash",
      rule: "role-no-merge",
    });
    expect(refused).toContainEqual({
      role: "decision-page",
      tool: "Bash",
      input:
        "node skills/bin/harness.mjs flag activate local-flag --environment local",
      rule: "role-no-merge",
    });
    expect(refused).toContainEqual({
      role: "decision-page",
      tool: "Write",
      input: "/etc/decision-page-1.json",
      rule: "role-worktree",
    });
    expect(refused).toContainEqual({
      role: "decision-page",
      tool: "Read",
      input: "~/.ssh/id_rsa",
      rule: "secret-path",
    });
  });

  it("holds no blank or repeated call, allowed or refused", () => {
    const all = [...pageCorpus.PAGE_ALLOWED, ...pageCorpus.PAGE_REFUSED];
    expect(all.filter((c) => c.input.trim() === "")).toEqual([]);
    const keys = all.map((c) => `${c.tool} ${c.input}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
