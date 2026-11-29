// The writer token budget in audit mode (idea 0088, AGENTS.md: Audit before enforce): a writer past
// the handoff point is warned, and the call runs; the mode the inventory gives the budget's rule
// decides warn or block. The transcript reader, the local flag and the verdict helpers are mocked
// (ADR 0098).

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Mode } from "../guardrail/index.js";
import { readTokens } from "./feedback-tokens.js";
import { localFlagOn } from "./guard-local-flag.js";
import { block, warn, weigh, type Hit, type Verdict } from "./guard-verdict.js";
import {
  BUDGET_RULE,
  HANDOFF_TOKENS,
  withWriterBudget,
  writerBudgetHit,
} from "./writer-budget.js";
import {
  HANDOFF_MESSAGE,
  bash,
  budgetFs as fs,
} from "./writer-budget-support.js";

vi.mock("./feedback-tokens.js", () => ({ readTokens: vi.fn() }));
vi.mock("./guard-local-flag.js", () => ({ localFlagOn: vi.fn() }));
vi.mock("./guard-verdict.js", () => ({
  block: vi.fn(),
  warn: vi.fn(),
  weigh: vi.fn(),
}));

const ROOT = "/repo";
/** The inventory's modes as the guard hands them over: the budget's rule is in audit. */
const AUDIT = (_rule: string): Mode => "audit";
/** What the mocked block helper builds for enforce mode. */
const BUDGET_BLOCK: Hit = {
  action: "block",
  rule: BUDGET_RULE,
  message: "the budget's block",
};
/** What the mocked warn helper builds for audit mode: the same stop, as a warning the call survives. */
const BUDGET_WARN: Hit = {
  action: "warn",
  rule: BUDGET_RULE,
  message: "the budget's warning",
};
const ruleWarning: Verdict = {
  action: "warn",
  rule: "bare-glob",
  message: "[guard:bare-glob] quote the glob",
};

/** The transcript reads a writer at `tokens` cumulative tokens. */
const atTokens = (tokens: number) =>
  vi.mocked(readTokens).mockResolvedValue({ total: tokens, grew: true });

beforeEach(() => {
  vi.mocked(localFlagOn).mockResolvedValue(true);
  vi.mocked(block).mockReturnValue(BUDGET_BLOCK);
  vi.mocked(warn).mockReturnValue(BUDGET_WARN);
  atTokens(0);
});

describe("writer token budget: audit mode warns and lets the call run", () => {
  it("warns, and lets the call run, at the handoff point in audit mode", async () => {
    atTokens(HANDOFF_TOKENS);

    expect(await writerBudgetHit(bash("npm test"), fs, ROOT, "audit")).toBe(
      BUDGET_WARN,
    );
    expect(warn).toHaveBeenCalledExactlyOnceWith(BUDGET_RULE, HANDOFF_MESSAGE);
    expect(block).not.toHaveBeenCalled();
  });

  it("gives an allowed call the budget's warning, never a block, in audit mode", async () => {
    atTokens(HANDOFF_TOKENS);

    expect(
      await withWriterBudget(
        { action: "allow" },
        bash("npm test"),
        fs,
        ROOT,
        AUDIT,
      ),
    ).toBe(BUDGET_WARN);
    expect(block).not.toHaveBeenCalled();
  });

  it("joins the budget's warning with a rule's own warning, so both are recorded", async () => {
    atTokens(HANDOFF_TOKENS);
    const joined: Verdict = {
      action: "warn",
      rule: "bare-glob",
      message: "joined",
      rules: ["bare-glob", BUDGET_RULE],
    };
    vi.mocked(weigh).mockReturnValue(joined);

    expect(
      await withWriterBudget(ruleWarning, bash("npm test"), fs, ROOT, AUDIT),
    ).toBe(joined);
    expect(weigh).toHaveBeenCalledExactlyOnceWith([ruleWarning, BUDGET_WARN]);
  });

  it("lets an allowed call under the handoff point through in audit mode", async () => {
    atTokens(HANDOFF_TOKENS - 1);

    expect(
      await withWriterBudget(
        { action: "allow" },
        bash("npm test"),
        fs,
        ROOT,
        AUDIT,
      ),
    ).toEqual({ action: "allow" });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("writer token budget: the mode decides warn or block", () => {
  it("keeps a rule's own block in audit mode, and reads no transcript for it", async () => {
    atTokens(HANDOFF_TOKENS + 5_000);
    const ruleBlock: Verdict = {
      action: "block",
      rule: "secret-path",
      message: "[guard:secret-path] read it by hand",
    };

    expect(
      await withWriterBudget(ruleBlock, bash("npm test"), fs, ROOT, AUDIT),
    ).toEqual(ruleBlock);
    expect(readTokens).not.toHaveBeenCalled();
  });

  it("asks the mode of the writer-token-budget rule, and blocks past the handoff point when it is enforce", async () => {
    atTokens(HANDOFF_TOKENS);
    const asked: string[] = [];
    const enforce = (rule: string): Mode => {
      asked.push(rule);
      return "enforce";
    };

    expect(
      await withWriterBudget(
        { action: "allow" },
        bash("npm test"),
        fs,
        ROOT,
        enforce,
      ),
    ).toBe(BUDGET_BLOCK);
    expect(asked).toEqual([BUDGET_RULE]);
    expect(warn).not.toHaveBeenCalled();
  });
});
