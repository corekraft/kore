import { beforeEach, expect, it, vi } from "vitest";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import { signedBody } from "../sender/index.js";
import { editLabels } from "./answer-hold-apply.js";
import { isPostedDefault, renderDefaultComment } from "./default-comment.js";
import { decideDefault } from "./default-rule.js";
import { defaultDecisions } from "./default.js";
import {
  acting,
  audit,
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

const REASON =
  "the brief names no default and touches no hard limit, secret path or owner-reserved category, so the advisor decides it";

beforeEach(() => {
  resetCollaborators();
  vi.mocked(decideDefault).mockReturnValue({
    outcome: "advisor",
    reasons: [REASON],
  });
});

it("reports a no-default brief the advisor decides as action advisor, with its reason, and writes nothing", async () => {
  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    acting,
    [decision()],
  );

  expect(results).toEqual([{ issue: 5, action: "advisor", reasons: [REASON] }]);
  expect(calls).toEqual([]);
  expect(renderDefaultComment).not.toHaveBeenCalled();
  expect(isPostedDefault).not.toHaveBeenCalled();
  expect(editLabels).not.toHaveBeenCalled();
});

it("reports the advisor action the same way in audit mode, where nothing is posted either", async () => {
  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    audit,
    [decision()],
  );

  expect(results).toEqual([{ issue: 5, action: "advisor", reasons: [REASON] }]);
  expect(calls).toEqual([]);
});

it("passes the no-default advisor flag to the rule only when it is on", async () => {
  await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    { ...acting, noDefaultAdvisorOn: true },
    [decision()],
  );

  expect(decideDefault).toHaveBeenCalledWith({
    ...rule,
    twoWayOn: true,
    noDefaultAdvisorOn: true,
  });
});

it("passes no no-default advisor flag to the rule when it is off, as before", async () => {
  await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    acting,
    [decision()],
  );

  expect(decideDefault).toHaveBeenCalledWith({ ...rule, twoWayOn: true });
  expect(vi.mocked(decideDefault).mock.calls[0]?.[0]).not.toHaveProperty(
    "noDefaultAdvisorOn",
  );
});

it("passes the money screen flag to the rule only when it is on", async () => {
  await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    { ...acting, moneyScreenOn: true },
    [decision()],
  );

  expect(decideDefault).toHaveBeenCalledWith({
    ...rule,
    twoWayOn: true,
    moneyScreenOn: true,
  });
});

it("passes the money-only flag to the rule when it is on", async () => {
  await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    { ...acting, moneyOnlyOn: true },
    [decision()],
  );

  expect(decideDefault).toHaveBeenCalledWith({
    ...rule,
    twoWayOn: true,
    moneyOnlyOn: true,
  });
});

it("passes no money screen flag to the rule when it is off, so the default path screens nothing", async () => {
  await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    { ...acting, moneyScreenOn: false },
    [decision()],
  );

  expect(vi.mocked(decideDefault).mock.calls[0]?.[0]).not.toHaveProperty(
    "moneyScreenOn",
  );
});

it("does not touch the unblock graph for an advisor outcome", async () => {
  await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    acting,
    [decision()],
  );

  expect(unblockInputOf).not.toHaveBeenCalled();
  expect(unblockOf).not.toHaveBeenCalled();
  expect(signedBody).not.toHaveBeenCalled();
});
