import { describe, expect, it, vi } from "vitest";
import type { Command, CommandHelp } from "../runtime/index.js";
import { flowDomain } from "./flow-domain.js";

const { report, constraint, ladder } = vi.hoisted(() => {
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
  return { report: stub(), constraint: stub(), ladder: stub() };
});

vi.mock("./flow-commands.js", () => ({ flowCommands: { report } }));
vi.mock("./flow-constraint-command.js", () => ({ constraint }));
vi.mock("./flow-ladder-command.js", () => ({ ladder }));

describe("flow domain command map (#2166)", () => {
  it("offers the flow report, the flow constraint and the flow ladder under the flow domain", () => {
    expect(flowDomain).toEqual({ report, constraint, ladder });
  });

  it("keeps each command the same object as the module that defines it", () => {
    expect(flowDomain.report).toBe(report);
    expect(flowDomain.constraint).toBe(constraint);
    expect(flowDomain.ladder).toBe(ladder);
  });
});
