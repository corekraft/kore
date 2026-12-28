import { describe, expect, it, vi } from "vitest";
import type { Command, CommandHelp } from "../runtime/index.js";

const { budget, shards, specs, mocks } = vi.hoisted(() => {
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
  const budgetCommand: Command = {
    help: HELP,
    summary: "budget",
    options: {},
    run: vi.fn(),
  };
  const shardsCommand: Command = {
    help: HELP,
    summary: "shards",
    options: {},
    run: vi.fn(),
  };
  const specsCommand: Command = {
    help: HELP,
    summary: "specs",
    options: {},
    run: vi.fn(),
  };
  const mocksCommand: Command = {
    help: HELP,
    summary: "mocks",
    options: {},
    run: vi.fn(),
  };
  return {
    budget: budgetCommand,
    shards: shardsCommand,
    specs: specsCommand,
    mocks: mocksCommand,
  };
});

vi.mock("./test-budget.js", () => ({ testBudgetHook: budget }));
vi.mock("./test-shards.js", () => ({ testShardsHook: shards }));
vi.mock("./mock-lint-hook.js", () => ({ mockLintHook: mocks }));
vi.mock("./unit-specs.js", () => ({ unitSpecsHook: specs }));

const { testHooks } = await import("./test-hooks.js");

describe("the unit-run hooks", () => {
  it("runs harness hook test-budget as the budget, test-shards as the shard check, unit-specs as the one-spec check and unit-spec-mocks as the mock audit, and no other hook", () => {
    expect(Object.keys(testHooks)).toEqual([
      "test-budget",
      "test-shards",
      "unit-spec-mocks",
      "unit-specs",
    ]);
    expect(testHooks["unit-spec-mocks"]).toBe(mocks);
    expect(testHooks["test-budget"]).toBe(budget);
    expect(testHooks["test-shards"]).toBe(shards);
    expect(testHooks["unit-specs"]).toBe(specs);
  });
});
