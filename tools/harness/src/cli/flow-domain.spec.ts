import { describe, expect, it, vi } from "vitest";
import type { Command, CommandHelp } from "../runtime/index.js";
import { flowDomain } from "./flow-domain.js";

const { report, constraint, hooks, githubCalls, ladder, scorecard } =
  vi.hoisted(() => {
    const HELP: CommandHelp = {
      purpose: "A stub command.",
      when: "In a test.",
      whenNot: "Outside a test.",
      flags: {},
      examples: [{ command: "harness stub", shows: "nothing" }],
      exits: [{ code: 0, meaning: "always" }],
      effects: { kind: "read-only", detail: "nothing" },
      seeAlso: [],
    };
    const stub = (): Command => ({
      help: HELP,
      summary: "x",
      run: () => Promise.resolve(0),
    });
    return {
      report: stub(),
      constraint: stub(),
      hooks: stub(),
      githubCalls: stub(),
      ladder: stub(),
      scorecard: stub(),
    };
  });

vi.mock("./flow-commands.js", () => ({ flowCommands: { report } }));
vi.mock("./flow-constraint-command.js", () => ({ constraint }));
vi.mock("./flow-hooks-command.js", () => ({ hooks }));
vi.mock("./flow-github-calls-command.js", () => ({ githubCalls }));
vi.mock("./flow-ladder-command.js", () => ({ ladder }));
vi.mock("./flow-scorecard-command.js", () => ({ scorecard }));

describe("flow domain command map (#2166)", () => {
  it("offers the flow report, the flow constraint, the flow hooks, the flow github-calls, the flow ladder and the flow scorecard under the flow domain", () => {
    expect(flowDomain).toEqual({
      report,
      constraint,
      hooks,
      "github-calls": githubCalls,
      ladder,
      scorecard,
    });
  });

  it("keeps each command the same object as the module that defines it", () => {
    expect(flowDomain.report).toBe(report);
    expect(flowDomain.constraint).toBe(constraint);
    expect(flowDomain.hooks).toBe(hooks);
    expect(flowDomain["github-calls"]).toBe(githubCalls);
    expect(flowDomain.ladder).toBe(ladder);
    expect(flowDomain.scorecard).toBe(scorecard);
  });
});
