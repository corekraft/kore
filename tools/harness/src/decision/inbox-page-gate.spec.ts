import { beforeEach, describe, expect, it, vi } from "vitest";
import { readGraphIssues } from "../plan/index.js";
import type { Runner } from "../runtime/index.js";
import { digestWindowStart, windowDigest } from "./inbox-digest.js";
import { openDecisions, readIssue } from "./inbox-open.js";
import { inboxItemOf } from "./inbox-route.js";
import { renderInbox } from "./inbox-render.js";
import { runDecisionInbox } from "./inbox.js";
import { writeIssueBlocks } from "./issue-blocks-write.js";
import type { PageState, PageStateOf } from "./page-gate.js";
import {
  DECISION_2300,
  DECISION_2301,
  SINCE,
  digestOf,
  graph,
  input,
} from "./inbox-support.js";

vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readGraphIssues: vi.fn(),
}));
vi.mock("./inbox-open.js", () => ({
  openDecisions: vi.fn(),
  readIssue: vi.fn(),
}));
vi.mock("./inbox-render.js", () => ({
  renderInbox: vi.fn(),
  shorterInboxOf: vi.fn(() => []),
  numbersInboxOf: vi.fn(() => ""),
}));
vi.mock("./inbox-digest.js", () => ({
  OWNER_ISSUE: 1923,
  digestWindowStart: vi.fn(),
  windowDigest: vi.fn(),
}));
vi.mock("./inbox-route.js", () => ({
  inboxItemOf: vi.fn(),
}));
vi.mock("./issue-blocks-write.js", () => ({
  writeIssueBlocks: vi.fn(),
}));

const runner: Runner = { run: vi.fn() } as unknown as Runner;

function pagesOf(states: Record<number, PageState>): PageStateOf {
  return async (issue) => states[issue] ?? { state: "missing" };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readGraphIssues).mockResolvedValue(graph());
  vi.mocked(openDecisions).mockResolvedValue({
    open: [DECISION_2300, DECISION_2301],
    held: [],
  });
  vi.mocked(readIssue).mockResolvedValue({
    title: "Owner items",
    comments: [],
  });
  vi.mocked(inboxItemOf).mockImplementation((decision) => ({
    route: "one-way",
    issue: decision.issue,
    title: decision.title,
    opened: decision.opened,
    unblocks: decision.unblocks,
    counter: { kind: "none" },
  }));
  vi.mocked(digestWindowStart).mockReturnValue(SINCE);
  vi.mocked(windowDigest).mockResolvedValue(digestOf("DIGEST TEXT"));
  vi.mocked(renderInbox).mockReturnValue("INBOX TEXT");
  vi.mocked(writeIssueBlocks).mockResolvedValue({ ok: true, body: "written" });
});

function shownIssues(): number[] {
  const view = vi.mocked(renderInbox).mock.calls[0]?.[0];
  return (view?.items ?? []).map((item) => item.issue);
}

describe("the owner page gate with the flag on", () => {
  it("withholds a one-way item whose page is missing, and writes the line that names it", async () => {
    const outcome = await runDecisionInbox(
      runner,
      input({
        pageGateOn: true,
        pageState: pagesOf({ 2301: { state: "current" } }),
      }),
    );

    expect(outcome.ok).toBe(true);
    expect(shownIssues()).toEqual([2301]);
    expect(writeIssueBlocks).toHaveBeenCalledWith(
      runner,
      expect.anything(),
      expect.arrayContaining([
        expect.objectContaining({
          name: "decision-inbox",
          content: expect.stringContaining(
            "Withheld from the owner: #2300. The factory must write their decision pages",
          ),
        }),
      ]),
    );
  });

  it("writes nothing and fails when a page's state cannot be read", async () => {
    const outcome = await runDecisionInbox(
      runner,
      input({
        pageGateOn: true,
        pageState: pagesOf({
          2300: { state: "current" },
          2301: { state: "unknown", cause: "gh failed" },
        }),
      }),
    );

    expect(outcome).toMatchObject({ ok: false });
    expect(writeIssueBlocks).not.toHaveBeenCalled();
  });
});

describe("the owner page gate with the flag off", () => {
  it("shows a one-way item whose page is missing, since the gate only reports", async () => {
    const outcome = await runDecisionInbox(
      runner,
      input({ pageState: pagesOf({ 2301: { state: "current" } }) }),
    );

    expect(outcome.ok).toBe(true);
    expect(shownIssues()).toEqual([2300, 2301]);
    expect(renderInbox).toHaveBeenCalledWith(
      expect.objectContaining({ items: expect.any(Array) }),
    );
  });

  it("still writes the inbox when a page's state cannot be read, since nothing is enforced", async () => {
    const outcome = await runDecisionInbox(
      runner,
      input({
        pageState: pagesOf({ 2300: { state: "unknown", cause: "gh failed" } }),
      }),
    );

    expect(outcome.ok).toBe(true);
    expect(writeIssueBlocks).toHaveBeenCalledTimes(1);
  });
});
