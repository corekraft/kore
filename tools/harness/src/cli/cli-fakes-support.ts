import { vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
import { depsWith } from "./command-support.js";

export const tickHelp = {
  purpose: "tick a step",
  when: "When a step is done.",
  whenNot: "When only reading the plan.",
  flags: {
    note: "A note for the tick.",
    force: "Ticks even when a step is open.",
  },
  operand: "The step to tick.",
  examples: [{ command: "harness plan tick A1", shows: "the step is ticked" }],
  exits: [{ code: 0, meaning: "the step is ticked" }],
  effects: { kind: "mutates" as const, detail: "ticks one step in its plan" },
  seeAlso: [],
};

export const table = (() => {
  const command = (summary: string, extra: Record<string, unknown> = {}) => ({
    summary,
    run: vi.fn((_context: unknown) => Promise.resolve(0)),
    ...extra,
  });
  return {
    harness: {
      version: command("print the harness version", {
        help: { purpose: "print the version" },
      }),
    },
    plan: {
      tick: command("tick a step", {
        operand: "step",
        options: { note: "string", force: "boolean" },
        help: tickHelp,
      }),
      pair: command("take an action and two more operands", {
        operand: "action",
        moreOperands: ["left", "right"],
        options: { out: "string" },
        help: tickHelp,
      }),
    },
    hook: { guard: command("guard a tool call") },
    nodoc: { check: command("a domain with no guide") },
    lone: {
      "": command("the domain's only command"),
      join: command("join targets", {
        options: { pr: "list", session: "list", timeout: "string" },
      }),
    },
  };
})();

export const help = {
  rootView: vi.fn((..._args: unknown[]) => ({ level: "root" })),
  domainView: vi.fn((domain: string, ..._rest: unknown[]) => ({
    level: "domain",
    domain,
  })),
  commandView: vi.fn((path: string, ..._rest: unknown[]) => ({
    level: "command",
    path,
  })),
  renderText: vi.fn((view: { level: string }) => `text ${view.level}\n`),
  renderJson: vi.fn((view: { level: string }) => `json ${view.level}\n`),
};

let captured = { out: "", err: "" };

function untouched(what: string): () => never {
  return () => {
    throw new Error(`a dispatch touched ${what}`);
  };
}

export function depsOf(): CliDeps {
  captured = { out: "", err: "" };
  return depsWith({
    root: untouched("the repository root"),
    runner: { run: untouched("the runner") },
    clock: { now: untouched("the clock"), sleep: untouched("the clock") },
    fs: new Proxy({}, { get: untouched("the file system") }),
    stdout: (text: string) => (captured.out += text),
    stderr: (text: string) => (captured.err += text),
  });
}

export function outputOf() {
  return captured;
}
