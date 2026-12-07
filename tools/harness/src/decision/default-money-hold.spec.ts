import { beforeEach, expect, it, vi } from "vitest";
import { editLabels } from "./answer-hold-apply.js";
import { isPostedDefault } from "./default-comment.js";
import { decideDefault } from "./default-rule.js";
import { defaultDecisions } from "./default.js";
import {
  acting,
  calls,
  decision,
  ledgerHolding,
  resetCollaborators,
  runnerWith,
  target,
} from "./default-support.js";

vi.mock("../queue/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../queue/index.js")>()),
  unblockInputOf: vi.fn(),
  unblockOf: vi.fn(),
}));
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
}));
vi.mock("./default-rule.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./default-rule.js")>()),
  decideDefault: vi.fn(),
}));
vi.mock("./default-comment.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./default-comment.js")>()),
  renderDefaultComment: vi.fn(),
  isPostedDefault: vi.fn(),
}));
vi.mock("./answer-hold-apply.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./answer-hold-apply.js")>()),
  editLabels: vi.fn(),
}));

const COMMENT = "gh issue comment 5 --repo corekraft/kore --body-file -";
const LABEL = "labels 5 +decision:one-way-wait";
const HOLD = "hold 5 money-screen";
const MONEY_REASON = "the money screen keeps the brief with the owner";

beforeEach(() => {
  resetCollaborators();
});

it("records a money hold once, as an owner route with the money-screen signal, after its comment and before its label", async () => {
  vi.mocked(decideDefault).mockReturnValue({
    outcome: "one-way",
    reasons: [MONEY_REASON],
    money: true,
  });
  const ledger = ledgerHolding(false);

  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger },
    acting,
    [decision()],
  );

  expect(ledger.hold).toHaveBeenCalledTimes(1);
  expect(ledger.hold).toHaveBeenCalledWith({
    number: 5,
    occurredAt: decision().rule.now,
    label: undefined,
  });
  expect(calls).toEqual([COMMENT, HOLD, LABEL]);
  expect(results).toEqual([
    { issue: 5, action: "one-way", reasons: [MONEY_REASON], labelled: true },
  ]);
});

it("records no money hold for a one-way decision the money screen does not hold", async () => {
  vi.mocked(decideDefault).mockReturnValue({
    outcome: "one-way",
    reasons: ["the brief is unreadable"],
  });
  const ledger = ledgerHolding(false);

  await defaultDecisions({ runner: runnerWith(), target, ledger }, acting, [
    decision(),
  ]);

  expect(ledger.hold).not.toHaveBeenCalled();
  expect(calls).not.toContain(HOLD);
});

it("records no second money hold for a decision whose hold is already recorded, and posts nothing twice", async () => {
  vi.mocked(decideDefault).mockReturnValue({
    outcome: "one-way",
    reasons: [MONEY_REASON],
    money: true,
  });
  vi.mocked(isPostedDefault).mockReturnValue(true);
  const ledger = ledgerHolding(false, { ok: true }, true);

  await defaultDecisions({ runner: runnerWith(), target, ledger }, acting, [
    decision({ posted: ["one-way"] }),
  ]);

  expect(ledger.hold).not.toHaveBeenCalled();
  expect(calls).toEqual([LABEL]);
  expect(editLabels).toHaveBeenCalledTimes(1);
});

it("names the rerun and sets no label when the money hold cannot be recorded, so the rerun still finds the brief held", async () => {
  vi.mocked(decideDefault).mockReturnValue({
    outcome: "one-way",
    reasons: [MONEY_REASON],
    money: true,
  });
  const ledger = ledgerHolding(false, { ok: true }, false, {
    ok: false,
    message: "ledger is locked",
  });

  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger },
    acting,
    [decision()],
  );

  expect(results).toEqual([
    {
      issue: 5,
      action: "one-way",
      reasons: [MONEY_REASON],
      error: expect.stringContaining(
        "decision.routed was not recorded: ledger is locked",
      ),
    },
  ]);
  expect(calls).toEqual([COMMENT, HOLD]);
  expect(editLabels).not.toHaveBeenCalled();
  expect(results[0]?.error).toContain("`harness decision default`");
});
