import { beforeEach, expect, it, vi } from "vitest";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import { signedBody } from "../sender/index.js";
import { editLabels } from "./answer-hold-apply.js";
import { isPostedDefault, renderDefaultComment } from "./default-comment.js";
import { decideDefault } from "./default-rule.js";
import { defaultDecisions } from "./default.js";
import {
  audit,
  calls,
  decision,
  env,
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

beforeEach(() => {
  resetCollaborators();
});

it("posts a sender-lined would-default comment and records decision.defaulted with wouldDefault, and nothing else", async () => {
  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    audit,
    [decision()],
  );

  expect(renderDefaultComment).toHaveBeenCalledWith({
    kind: "would-default",
    option: "A",
    off: "decision-default-on-silence",
    unblock: { dependents: [11, 12], ready: [11] },
  });
  expect(signedBody).toHaveBeenCalledWith(
    env,
    "decision default",
    "rendered would-default",
  );
  expect(calls).toEqual([
    "gh issue comment 5 --repo corekraft/kore --body-file -",
    "record 5 wouldDefault=true",
  ]);
  expect(results).toEqual([{ issue: 5, action: "would-default", reasons: [] }]);
});

it("names decision-two-way-check as the flag holding the audit when decision-default-on-silence is on and the check is off", async () => {
  await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    { defaultOn: false, off: "decision-two-way-check", twoWayOn: false, env },
    [decision()],
  );

  expect(renderDefaultComment).toHaveBeenCalledWith({
    kind: "would-default",
    option: "A",
    off: "decision-two-way-check",
    unblock: { dependents: [11, 12], ready: [11] },
  });
});

it("never closes or relabels the issue in audit, even when the default is due and its re-check passes", async () => {
  await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    audit,
    [decision()],
  );

  expect(calls.some((line) => line.includes("issue close"))).toBe(false);
  expect(editLabels).not.toHaveBeenCalled();
});

it("names the dependents and ready issues the unblock counter finds over the graph", async () => {
  await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    audit,
    [decision({ graph: [] })],
  );

  expect(unblockInputOf).toHaveBeenCalledWith([]);
  expect(unblockOf).toHaveBeenCalledWith(5, { edges: [], open: new Set() });
});

it("checks the route with the two-way check on in audit, even while decision-two-way-check is off", async () => {
  await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    {
      defaultOn: false,
      off: "decision-default-on-silence",
      twoWayOn: false,
      env,
    },
    [decision()],
  );

  expect(decideDefault).toHaveBeenCalledWith({ ...rule, twoWayOn: true });
});

it("posts and records nothing new on a rerun, when its would-default comment and event are already there", async () => {
  vi.mocked(isPostedDefault).mockReturnValue(true);

  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(true) },
    audit,
    [decision({ posted: ["sender: x\nWould default: option A."] })],
  );

  expect(calls).toEqual([]);
  expect(results).toEqual([{ issue: 5, action: "would-default", reasons: [] }]);
});

it("leaves a waiting or one-way decision alone in audit: it posts, records and labels nothing", async () => {
  vi.mocked(decideDefault)
    .mockReturnValueOnce({ outcome: "wait", reasons: ["not due until later"] })
    .mockReturnValueOnce({
      outcome: "one-way",
      reasons: ["the brief names no default"],
    });

  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    audit,
    [decision(), decision({ rule: { ...rule, issue: 6 } })],
  );

  expect(calls).toEqual([]);
  expect(results).toEqual([
    { issue: 5, action: "none", reasons: ["not due until later"] },
    { issue: 6, action: "none", reasons: ["the brief names no default"] },
  ]);
});
