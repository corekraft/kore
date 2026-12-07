import { beforeEach, describe, expect, it, vi } from "vitest";
import { readGraphIssues } from "../plan/index.js";
import type { Runner } from "../runtime/index.js";
import {
  boardItemsOf,
  incompleteLineOf,
  incompleteOf,
  unreadableLineOf,
  withheldLineOf,
} from "./inbox-pages.js";
import { digestWindowStart, windowDigest } from "./inbox-digest.js";
import { openDecisions, readIssue } from "./inbox-open.js";
import { numbersInboxOf, renderInbox, shorterInboxOf } from "./inbox-render.js";
import type { InboxItem } from "./inbox-render.js";
import { runDecisionInbox } from "./inbox.js";
import { writeIssueBlocks } from "./issue-blocks-write.js";
import type { PageCheck } from "./page-gate.js";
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
  shorterInboxOf: vi.fn(),
  numbersInboxOf: vi.fn(),
}));
vi.mock("./inbox-digest.js", () => ({
  OWNER_ISSUE: 1923,
  digestWindowStart: vi.fn(),
  windowDigest: vi.fn(),
}));
vi.mock("./inbox-pages.js", () => ({
  boardItemsOf: vi.fn(),
  incompleteLineOf: vi.fn(),
  incompleteOf: vi.fn(),
  unreadableLineOf: vi.fn(),
  withheldLineOf: vi.fn(),
}));
vi.mock("./issue-blocks-write.js", () => ({
  writeIssueBlocks: vi.fn(),
}));

const runner: Runner = { run: vi.fn() } as unknown as Runner;

interface Board {
  items: InboxItem[];
  checks?: PageCheck[];
  withheld?: number[];
  unreadable?: number[];
}

function oneWay(issue: number): InboxItem {
  return {
    route: "one-way",
    issue,
    title: `Item ${issue}`,
    opened: "2026-12-01",
    unblocks: [],
    counter: { kind: "none" },
  } as unknown as InboxItem;
}

function incomplete(issue: number, held = false): InboxItem {
  return {
    route: "incomplete",
    issue,
    title: `Brief ${issue}`,
    opened: "2026-12-01",
    missing: [],
    ...(held ? { held: true } : {}),
  } as unknown as InboxItem;
}

function board(value: Board): void {
  vi.mocked(boardItemsOf).mockResolvedValue({
    items: value.items,
    checks: value.checks ?? [],
    withheld: value.withheld ?? [],
    unreadable: value.unreadable ?? [],
  } as never);
}

function issuesOf(view: { items: readonly InboxItem[] }): string {
  return view.items.map((item) => item.issue).join(",");
}

interface Block {
  readonly name: string;
  readonly content: string;
  readonly shorter?: readonly string[];
}

function inboxBlock(): Block | undefined {
  const blocks: readonly Block[] =
    vi.mocked(writeIssueBlocks).mock.calls[0]?.[2] ?? [];
  return blocks.find((block) => block.name === "decision-inbox");
}

function blockOf(): string {
  return inboxBlock()?.content ?? "";
}

function shorterOf(): readonly string[] {
  return inboxBlock()?.shorter ?? [];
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
  vi.mocked(digestWindowStart).mockReturnValue(SINCE);
  vi.mocked(windowDigest).mockResolvedValue(digestOf("DIGEST TEXT"));
  echoLines();
  vi.mocked(writeIssueBlocks).mockResolvedValue({ ok: true, body: "written" });
});

function echoLines(): void {
  vi.mocked(renderInbox).mockImplementation((view) => `ROWS ${issuesOf(view)}`);
  vi.mocked(shorterInboxOf).mockImplementation((view) => [
    `SHORT ${issuesOf(view)}`,
  ]);
  vi.mocked(numbersInboxOf).mockImplementation(
    (view) => `NUMBERS ${issuesOf(view)}`,
  );
  vi.mocked(incompleteOf).mockImplementation((items) =>
    items.flatMap((item) =>
      item.route === "incomplete" && !item.held ? [item.issue] : [],
    ),
  );
  vi.mocked(incompleteLineOf).mockImplementation((numbers) =>
    numbers.length === 0
      ? undefined
      : `Withheld until the factory completes the brief: ${numbers
          .map((issue) => `#${issue}`)
          .join(
            ", ",
          )}. The factory must complete each brief before it reaches the owner.`,
  );
  vi.mocked(withheldLineOf).mockImplementation((numbers) =>
    numbers.length === 0 ? undefined : `WITHHELD ${numbers.join(",")}`,
  );
  vi.mocked(unreadableLineOf).mockImplementation((numbers) =>
    numbers.length === 0 ? undefined : `UNREADABLE ${numbers.join(",")}`,
  );
}

describe("the owner page gate with the flag on: incomplete briefs", () => {
  it("keeps the incomplete brief in the printed inbox, so stdout and --json still show its missing fields", async () => {
    board({ items: [oneWay(2301), incomplete(2300)] });

    const outcome = await runDecisionInbox(runner, input({ pageGateOn: true }));

    expect(outcome.ok).toBe(true);
    expect(outcome).toMatchObject({
      run: { inbox: expect.stringContaining("ROWS 2301,2300") },
    });
  });

  it("writes the block without the incomplete brief, and names it in one line that says the factory must complete it", async () => {
    board({ items: [oneWay(2301), incomplete(2300)] });

    await runDecisionInbox(runner, input({ pageGateOn: true }));

    expect(blockOf().split("\n")[0]).toBe("ROWS 2301");
    expect(blockOf()).toContain(
      "Withheld until the factory completes the brief: #2300. The factory must complete each brief before it reaches the owner.",
    );
  });

  it("builds the numbers and shorter variants of the block from the rows it keeps, so approve-all cannot collect the incomplete brief", async () => {
    board({ items: [oneWay(2301), incomplete(2300)] });

    await runDecisionInbox(runner, input({ pageGateOn: true }));

    expect(shorterOf().map((text) => text.split("\n")[0])).toEqual([
      "SHORT 2301",
      "NUMBERS 2301",
    ]);
    expect(numbersInboxOf).toHaveBeenLastCalledWith(
      expect.objectContaining({
        items: [expect.objectContaining({ issue: 2301 })],
      }),
    );
  });

  it("adds the same incomplete line to stdout, as it does for a missing page", async () => {
    board({ items: [oneWay(2301), incomplete(2300)] });

    const outcome = await runDecisionInbox(runner, input({ pageGateOn: true }));

    expect(outcome).toMatchObject({
      run: {
        inbox: expect.stringContaining(
          "Withheld until the factory completes the brief: #2300.",
        ),
      },
    });
  });

  it("writes the same block as with the flag off when no incomplete brief is withheld", async () => {
    board({ items: [oneWay(2301)] });
    await runDecisionInbox(runner, input({ pageGateOn: true }));
    const on = blockOf();
    const onShorter = shorterOf();

    vi.mocked(writeIssueBlocks).mockClear();
    await runDecisionInbox(runner, input({ pageGateOn: false }));

    expect(blockOf()).toBe(on);
    expect(shorterOf()).toEqual(onShorter);
  });

  it("names a withheld one-way item and an incomplete brief in separate lines of the block", async () => {
    board({ items: [oneWay(2301), incomplete(2302)], withheld: [2300] });
    vi.mocked(incompleteOf).mockReturnValue([2302]);

    await runDecisionInbox(runner, input({ pageGateOn: true }));

    expect(blockOf()).toContain("WITHHELD 2300");
    expect(blockOf()).toContain(
      "Withheld until the factory completes the brief: #2302.",
    );
  });

  it("keeps a held incomplete brief in the block, since its page is current", async () => {
    board({ items: [oneWay(2301), incomplete(2302, true)] });

    await runDecisionInbox(runner, input({ pageGateOn: true }));

    expect(blockOf().split("\n")[0]).toBe("ROWS 2301,2302");
  });
});

describe("the owner page gate with the flag on: a page that cannot be read", () => {
  it("keeps the other rows and writes the block when one page is unreadable, and withholds only that item", async () => {
    board({
      items: [oneWay(2300)],
      unreadable: [2301],
      checks: [{ issue: 2301, page: { state: "unknown", cause: "gh failed" } }],
    });

    const outcome = await runDecisionInbox(runner, input({ pageGateOn: true }));

    expect(outcome.ok).toBe(true);
    expect(writeIssueBlocks).toHaveBeenCalledTimes(1);
    expect(blockOf().split("\n")[0]).toBe("ROWS 2300");
    expect(blockOf()).toContain("UNREADABLE 2301");
  });
});

describe("the owner page gate with the flag on: the header counts the rows it withholds", () => {
  it("counts a withheld page, an unreadable page and an unheld incomplete brief", async () => {
    board({
      items: [oneWay(2301), incomplete(2300)],
      withheld: [2302],
      unreadable: [2303],
    });

    await runDecisionInbox(runner, input({ pageGateOn: true }));

    expect(renderInbox).toHaveBeenCalledWith(
      expect.objectContaining({ withheld: 3 }),
    );
  });
});

describe("the owner page gate with the flag off", () => {
  it("writes the incomplete brief in the block as before, and adds no incomplete line", async () => {
    board({ items: [oneWay(2301), incomplete(2300)] });

    const outcome = await runDecisionInbox(
      runner,
      input({ pageGateOn: false }),
    );

    expect(outcome).toMatchObject({ run: { inbox: "ROWS 2301,2300" } });
    expect(blockOf()).toBe("ROWS 2301,2300");
    expect(blockOf()).not.toContain("Withheld until");
    expect(incompleteOf).not.toHaveBeenCalled();
  });

  it("writes the header with no withheld count, since nothing is withheld with the flag off", async () => {
    board({ items: [oneWay(2301)], withheld: [2300] });

    await runDecisionInbox(runner, input({ pageGateOn: false }));

    expect(renderInbox).toHaveBeenCalledWith(
      expect.objectContaining({ withheld: 0 }),
    );
  });

  it("still writes the inbox when a page's state cannot be read, since nothing is enforced", async () => {
    board({
      items: [oneWay(2300)],
      checks: [{ issue: 2300, page: { state: "unknown", cause: "gh failed" } }],
    });

    const outcome = await runDecisionInbox(
      runner,
      input({ pageGateOn: false }),
    );

    expect(outcome.ok).toBe(true);
    expect(writeIssueBlocks).toHaveBeenCalledTimes(1);
  });

  it("asks the board to report, not enforce, a page that is missing", async () => {
    board({ items: [oneWay(2301)] });

    await runDecisionInbox(
      runner,
      input({ pageState: vi.fn(), pageGateOn: false }),
    );

    expect(boardItemsOf).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      false,
    );
  });
});
