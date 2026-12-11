import { describe, expect, it, vi } from "vitest";
import type { Command, CommandHelp } from "../runtime/index.js";
import {
  escalateHelp,
  lanesReadyHelp,
  nextHelp,
  queueDomain,
} from "./queue-help.js";
import { queueMergeHelp } from "./queue-merge-help.js";
import { releaseChecksHelp } from "./queue-release-checks-help.js";

vi.mock("./queue-commands.js", () => ({
  nextCommand: {
    summary: "next",
    options: { ledger: "string", explain: "string" },
    run: () => Promise.resolve(0),
  },
  escalateCommand: {
    summary: "escalate",
    operand: "pr",
    options: { ledger: "string", check: "boolean" },
    run: () => Promise.resolve(0),
  },
}));
vi.mock("./queue-lanes-ready.js", () => ({
  lanesReadyCommand: {
    summary: "lanes-ready",
    operand: "lane",
    run: () => Promise.resolve(0),
  },
}));
vi.mock("./queue-merge.js", () => ({
  queueMergeCommand: {
    summary: "merge",
    options: { "dry-run": "boolean", repo: "string" },
    run: () => Promise.resolve(0),
  },
}));

const records: [string, CommandHelp, string[]][] = [
  ["next", nextHelp, ["explain", "ledger"]],
  ["escalate", escalateHelp, ["check", "ledger"]],
  ["lanes-ready", lanesReadyHelp, ["record"]],
  ["merge", queueMergeHelp, ["dry-run", "repo"]],
];

const flagsNamed = (command: string): string[] =>
  command
    .split(/\s+/)
    .filter((word) => word.startsWith("--"))
    .map((word) => word.slice(2));

describe("the queue help records", () => {
  it("describes each declared flag once, in one line, and nothing undeclared", () => {
    for (const [, help, declared] of records) {
      expect(Object.keys(help.flags).sort()).toEqual(declared);
      for (const text of Object.values(help.flags)) {
        expect(text.trim()).not.toBe("");
        expect(text).not.toMatch(/[\r\n]/);
      }
    }
  });

  it("names only declared flags, plus the global json and help, in every example", () => {
    for (const [, help, declared] of records) {
      for (const example of help.examples) {
        for (const flag of flagsNamed(example.command)) {
          expect(["json", "help", ...declared]).toContain(flag);
        }
      }
    }
  });

  it("describes the pr operand of escalate, the lane of lanes-ready, and no operand for next", () => {
    expect(escalateHelp.operand).toBe("The pull request number, such as 746.");
    expect(lanesReadyHelp.operand).toBe(
      "The lane's label, such as plan18-graph or product-backup.",
    );
    expect(nextHelp.operand).toBeUndefined();
  });

  it("gives every record examples and exit codes, and marks escalate, lanes-ready and merge as mutating, since lanes-ready --record appends", () => {
    for (const [name, help] of records) {
      expect(help.examples.length).toBeGreaterThan(0);
      expect(help.exits.length).toBeGreaterThan(0);
      expect(help.effects.kind).toBe(
        ["escalate", "lanes-ready", "merge"].includes(name)
          ? "mutates"
          : "read-only",
      );
    }
  });
});

describe("the lanes-ready exits (#2228)", () => {
  const meaningOf = (code: number) =>
    lanesReadyHelp.exits.find((exit) => exit.code === code)?.meaning ?? "";

  it("names an unreadable guardrail inventory under exit 1, failing closed, and not under exit 0", () => {
    expect(meaningOf(1)).toContain("the guardrail inventory cannot be read");
    expect(meaningOf(0)).not.toContain("guardrail inventory");
  });
});

describe("the queue domain table", () => {
  it("keeps each command's own run and adds its help record", () => {
    expect(Object.keys(queueDomain)).toEqual([
      "next",
      "escalate",
      "lanes-ready",
      "merge",
      "release-checks",
    ]);
    expect(queueDomain["merge"]?.help).toBe(queueMergeHelp);
    expect(queueDomain["release-checks"]?.help).toBe(releaseChecksHelp);
    expect(queueDomain["next"]?.help).toBe(nextHelp);
    expect(queueDomain["escalate"]?.help).toBe(escalateHelp);
    expect(queueDomain["lanes-ready"]?.help).toBe(lanesReadyHelp);
    expect(queueDomain["next"]?.summary).toBe("next");
  });

  it("keeps each command's declared flags in its table entry", () => {
    const command: Command | undefined = queueDomain["next"];
    expect(command?.options).toEqual({ ledger: "string", explain: "string" });
  });
});
