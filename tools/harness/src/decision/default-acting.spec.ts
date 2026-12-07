import { beforeEach, expect, it, vi } from "vitest";
import { signedBody } from "../sender/index.js";
import { editLabels } from "./answer-hold-apply.js";
import { ONE_WAY_WAIT_LABEL } from "./answer-labels.js";
import { isPostedDefault, renderDefaultComment } from "./default-comment.js";
import { decideDefault } from "./default-rule.js";
import { defaultDecisions } from "./default.js";
import {
  acting,
  calls,
  decision,
  ledgerHolding,
  resetCollaborators,
  rule,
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
const CLOSE = "gh issue close 5 --repo corekraft/kore";
const ALREADY_POSTED = "sender: x\nDefaulted: option A.";

beforeEach(() => {
  resetCollaborators();
});

it("posts a sender-lined defaulted comment naming its dependents, records decision.defaulted, then closes the issue", async () => {
  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    acting,
    [decision()],
  );

  expect(renderDefaultComment).toHaveBeenCalledWith({
    kind: "defaulted",
    option: "A",
    unblock: { dependents: [11, 12], ready: [11] },
  });
  expect(calls).toEqual([COMMENT, "record 5 wouldDefault=false", CLOSE]);
  expect(results).toEqual([{ issue: 5, action: "defaulted", reasons: [] }]);
});

it("checks the route with the flag's own two-way check, as read, when decision-two-way-check is off", async () => {
  await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    { ...acting, twoWayOn: false },
    [decision()],
  );

  expect(decideDefault).toHaveBeenCalledWith({ ...rule, twoWayOn: false });
});

it("labels decision.defaulted with the brief's category, as the decision's other events are labelled", async () => {
  const ledger = ledgerHolding(false);

  await defaultDecisions({ runner: runnerWith(), target, ledger }, acting, [
    decision({
      rule: {
        ...rule,
        brief: { brief: { category: "product-scope" } } as never,
      },
    }),
  ]);

  expect(ledger.record).toHaveBeenCalledWith({
    number: 5,
    wouldDefault: false,
    occurredAt: rule.now,
    label: "product-scope",
  });
});

it("closes nothing and records nothing when its comment fails, and names the rerun", async () => {
  const runner = runnerWith((args) =>
    args[0] === "issue" && args[1] === "comment"
      ? { code: 1, stdout: "", stderr: "HTTP 502" }
      : undefined,
  );

  const results = await defaultDecisions(
    { runner, target, ledger: ledgerHolding(false) },
    acting,
    [decision()],
  );

  expect(calls).toEqual([COMMENT]);
  expect(results).toEqual([
    {
      issue: 5,
      action: "defaulted",
      reasons: [],
      error:
        "gh issue comment failed for #5: HTTP 502. Check `gh auth status`, then rerun `harness decision default`: nothing was closed or relabelled.",
    },
  ]);
});

it("does not close when decision.defaulted cannot be recorded, and names the rerun that records it", async () => {
  const results = await defaultDecisions(
    {
      runner: runnerWith(),
      target,
      ledger: ledgerHolding(false, {
        ok: false,
        message: "the ledger is locked",
      }),
    },
    acting,
    [decision()],
  );

  expect(calls).toEqual([COMMENT, "record 5 wouldDefault=false"]);
  expect(results[0]?.error).toBe(
    "The default for #5 was posted, but decision.defaulted was not recorded: the ledger is locked. Fix the cause, then rerun `harness decision default`: it posts nothing twice and records only the event.",
  );
});

it("names the rerun when the close fails after the comment and the record", async () => {
  const runner = runnerWith((args) =>
    args[0] === "issue" && args[1] === "close"
      ? { code: 1, stdout: "", stderr: "not authorised" }
      : undefined,
  );

  const results = await defaultDecisions(
    { runner, target, ledger: ledgerHolding(false) },
    acting,
    [decision()],
  );

  expect(results[0]?.error).toBe(
    "gh issue close failed for #5: not authorised. Check `gh auth status`, then rerun `harness decision default`: it posts nothing twice and closes the issue.",
  );
});

it("posts and records nothing new on a rerun, and only closes the issue", async () => {
  vi.mocked(isPostedDefault).mockReturnValue(true);

  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(true) },
    acting,
    [decision({ posted: [ALREADY_POSTED] })],
  );

  expect(calls).toEqual([CLOSE]);
  expect(results).toEqual([{ issue: 5, action: "defaulted", reasons: [] }]);
});

it("posts nothing and closes nothing when the sender line cannot be signed, and names the fix", async () => {
  vi.mocked(signedBody).mockReturnValueOnce({
    error: "no spawn environment names the sender",
  });

  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    acting,
    [decision()],
  );

  expect(calls).toEqual([]);
  expect(results[0]?.error).toBe(
    "The default comment for #5 was not posted: no spawn environment names the sender. Fix the sender line, then rerun `harness decision default`.",
  );
});

it("labels a failed re-check decision:one-way-wait and posts why, without closing or recording it", async () => {
  const reasons = ["the owner replied on #5 at 2026-12-01T12:00:00Z: option B"];
  vi.mocked(decideDefault).mockReturnValue({ outcome: "one-way", reasons });

  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    acting,
    [decision()],
  );

  expect(renderDefaultComment).toHaveBeenCalledWith({
    kind: "one-way",
    reasons,
  });
  expect(calls).toEqual([COMMENT, "labels 5 +decision:one-way-wait"]);
  expect(editLabels).toHaveBeenCalledWith(
    expect.anything(),
    { ...target, rerun: "`harness decision default`" },
    5,
    [ONE_WAY_WAIT_LABEL],
    [],
  );
  expect(results).toEqual([
    { issue: 5, action: "one-way", reasons, labelled: true },
  ]);
});

it("posts why an unlabelled one-way decision stays open, and sets no wait label", async () => {
  const reasons = [
    "a challenger's verdict comment on this brief or one it supersedes cannot be read, so it counts as doubt: remove that comment to clear it",
  ];
  vi.mocked(decideDefault).mockReturnValue({
    outcome: "one-way",
    reasons,
    unlabelled: true,
  });

  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    acting,
    [decision()],
  );

  expect(renderDefaultComment).toHaveBeenCalledWith({
    kind: "one-way-unlabelled",
    reasons,
  });
  expect(calls).toEqual([COMMENT]);
  expect(editLabels).not.toHaveBeenCalled();
  expect(results).toEqual([{ issue: 5, action: "one-way", reasons }]);
});

it("posts nothing new on a rerun of a failed re-check, and still sets its label", async () => {
  vi.mocked(decideDefault).mockReturnValue({
    outcome: "one-way",
    reasons: ["no default"],
  });
  vi.mocked(isPostedDefault).mockReturnValue(true);

  await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    acting,
    [decision({ posted: ["sender: x\nNot defaulted: the re-check failed."] })],
  );

  expect(calls).toEqual(["labels 5 +decision:one-way-wait"]);
});

it("reports a failed label edit as its error, so the rerun sets the label", async () => {
  const failure =
    "gh issue edit failed for #5: rate limited. Check `gh auth status`, then rerun `harness decision default`: it posts nothing twice and finishes the label edit.";
  vi.mocked(decideDefault).mockReturnValue({
    outcome: "one-way",
    reasons: ["no default"],
  });
  vi.mocked(editLabels).mockResolvedValue(failure);

  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    acting,
    [decision()],
  );

  expect(results[0]?.error).toBe(failure);
});

it("leaves a waiting decision open, with no call at all", async () => {
  vi.mocked(decideDefault).mockReturnValue({
    outcome: "wait",
    reasons: ["the decision is paused"],
  });
  const runner = runnerWith();

  const results = await defaultDecisions(
    { runner, target, ledger: ledgerHolding(false) },
    acting,
    [decision()],
  );

  expect(calls).toEqual([]);
  expect(editLabels).not.toHaveBeenCalled();
  expect(results).toEqual([
    { issue: 5, action: "none", reasons: ["the decision is paused"] },
  ]);
});

it("never hands a flag activation, merge or workflow dispatch to the runner", async () => {
  const runner = runnerWith();

  await defaultDecisions(
    { runner, target, ledger: ledgerHolding(false) },
    acting,
    [decision()],
  );

  expect(calls).toEqual([COMMENT, "record 5 wouldDefault=false", CLOSE]);
  expect(
    calls.some((call) => /merge|workflow|dispatch|activate|flag/.test(call)),
  ).toBe(false);
});

it("defaults each decision in turn, so one failure does not stop the next", async () => {
  const runner = runnerWith((args) =>
    args[0] === "issue" && args[1] === "comment" && args[2] === "5"
      ? { code: 1, stdout: "", stderr: "boom" }
      : undefined,
  );

  const results = await defaultDecisions(
    { runner, target, ledger: ledgerHolding(false) },
    acting,
    [decision(), decision({ rule: { ...rule, issue: 6 } })],
  );

  expect(results.map((result) => [result.issue, result.action])).toEqual([
    [5, "defaulted"],
    [6, "defaulted"],
  ]);
  expect(results[0]?.error).toBe(
    "gh issue comment failed for #5: boom. Check `gh auth status`, then rerun `harness decision default`: nothing was closed or relabelled.",
  );
  expect(results[1]?.error).toBeUndefined();
  expect(calls).toContain("gh issue close 6 --repo corekraft/kore");
});
