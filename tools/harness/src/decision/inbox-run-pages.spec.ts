import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseBrief } from "./brief.js";
import {
  incompleteLineOf,
  incompleteOf,
  runPagesOf,
  withPageStates,
  type PageRead,
} from "./inbox-pages.js";
import type { InboxItem } from "./inbox-render.js";
import type { PageState } from "./page-gate.js";

vi.mock("./brief.js", () => ({ parseBrief: vi.fn() }));
vi.mock("./page-gate.js", () => ({ pageLinkOf: () => "link" }));
vi.mock("./inbox-route.js", () => ({ inboxItemOf: vi.fn() }));
vi.mock("./inbox-route-gates.js", () => ({ heldByOwner: vi.fn() }));

const oneWay = (issue: number): InboxItem => ({
  route: "one-way",
  issue,
  title: `title ${issue}`,
  opened: "2026-12-01",
  unblocks: 0,
  counter: { kind: "none" },
});

const incomplete = (issue: number, held = false): InboxItem => ({
  route: "incomplete",
  issue,
  title: `brief ${issue}`,
  opened: "2026-12-01",
  missing: [{ field: "question", reason: "heading absent" }],
  ...(held ? { held: true as const } : {}),
});

const read: PageRead = {
  items: [oneWay(3001), incomplete(3002), incomplete(3003, true)],
  checks: [{ issue: 3004, page: { state: "missing" } }],
  withheld: [3004],
  unreadable: [3005],
  incomplete: [3002, 3003],
};

beforeEach(() => {
  vi.mocked(parseBrief).mockImplementation((body) =>
    body === "unfinished" ? { missing: [] } : ({ brief: {} } as never),
  );
});

describe("the incomplete briefs the inbox block leaves out", () => {
  it("does not list an incomplete brief with a hold label, since its page rule decides it", () => {
    expect(incompleteOf([incomplete(3002, true), incomplete(3003)])).toEqual([
      3003,
    ]);
  });

  it("lists the issue numbers of the incomplete items only, in the order given", () => {
    expect(
      incompleteOf([oneWay(3001), incomplete(3002), incomplete(3003)]),
    ).toEqual([3002, 3003]);
  });

  it("names the withheld incomplete briefs in one line that says the factory must complete them", () => {
    expect(incompleteLineOf([3002, 3003])).toBe(
      "Withheld until the factory completes the brief: #3002, #3003. The factory must complete each brief before it reaches the owner.",
    );
  });

  it("is absent when no incomplete brief is withheld", () => {
    expect(incompleteLineOf([])).toBeUndefined();
  });

  it("reports every incomplete brief of the board, held or not and withheld or not", async () => {
    const result = await withPageStates(
      [oneWay(3001), incomplete(3007, true), incomplete(3008)],
      async (): Promise<PageState> => ({ state: "missing" }),
      true,
    );

    expect(result.incomplete).toEqual([3007, 3008]);
    expect(result.withheld).toEqual([3001, 3007]);
  });
});

describe("what a run tells the command about the page gate", () => {
  it("with the flag on, names every row the block leaves out for its page or its brief", () => {
    expect(runPagesOf(read, true, [], [])).toEqual({
      checks: read.checks,
      withheld: [3004, 3002],
      incomplete: [3002, 3003],
      wouldWithhold: [],
    });
  });

  it("with the flag off, withholds nothing and names the incomplete briefs the flag would withhold", () => {
    expect(runPagesOf(read, false, [], [])).toEqual({
      checks: read.checks,
      withheld: [],
      incomplete: [3002, 3003],
      wouldWithhold: [3002],
    });
  });

  it("names an incomplete brief that the re-check holds back as incomplete too, so no page role starts for it", () => {
    const graph = [
      { number: 3010, body: "unfinished" },
      { number: 3011, body: "finished" },
    ];

    expect(
      runPagesOf(read, false, graph, [{ issue: 3010 }, { issue: 3011 }])
        .incomplete,
    ).toEqual([3002, 3003, 3010]);
  });
});
