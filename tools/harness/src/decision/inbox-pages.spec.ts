import { describe, expect, it, vi } from "vitest";
import type { InboxItem } from "./inbox-render.js";
import {
  boardItemsOf,
  incompleteLineOf,
  incompleteOf,
  unknownPageRefusal,
  withheldLineOf,
  withPageStates,
} from "./inbox-pages.js";
import { inboxItemOf, type OpenDecision } from "./inbox-route.js";
import type { PageState, PageStateOf } from "./page-gate.js";

vi.mock("./page-gate.js", () => ({
  pageLinkOf: (issue: number) => `https://pages.example.com/${issue}.html`,
}));
vi.mock("./inbox-route.js", () => ({ inboxItemOf: vi.fn() }));

const oneWay = (issue: number): InboxItem => ({
  route: "one-way",
  issue,
  title: `title ${issue}`,
  opened: "2026-12-01",
  unblocks: 0,
  counter: { kind: "none" },
});

const twoWay: InboxItem = {
  route: "two-way",
  issue: 4001,
  title: "two-way item",
  opened: "2026-12-01",
  defaultDate: "2026-12-10",
  counter: { kind: "none" },
};

function pageStates(states: Record<number, PageState>): PageStateOf {
  return vi.fn(
    async (issue: number): Promise<PageState> =>
      states[issue] ?? { state: "missing" },
  );
}

describe("the decision page state of each one-way item", () => {
  it("reads the state only for one-way items, never for a two-way or incomplete item", async () => {
    const check = pageStates({});
    await withPageStates([oneWay(3001), twoWay], check);
    expect(check).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledWith(3001);
  });

  it("makes no read when no state port is given", async () => {
    const result = await withPageStates([oneWay(3001)], undefined);
    expect(result).toEqual({ items: [oneWay(3001)], checks: [], withheld: [] });
  });

  it("reports the state of every one-way item, in the order given", async () => {
    const check = pageStates({
      3001: { state: "current" },
      3002: { state: "stale" },
      3003: { state: "unknown", cause: "gh failed" },
    });
    const { checks } = await withPageStates(
      [oneWay(3001), oneWay(3002), oneWay(3003)],
      check,
    );
    expect(checks).toEqual([
      { issue: 3001, page: { state: "current" } },
      { issue: 3002, page: { state: "stale" } },
      { issue: 3003, page: { state: "unknown", cause: "gh failed" } },
    ]);
  });

  it("links the page of a one-way item whose page is current", async () => {
    const { items } = await withPageStates(
      [oneWay(3001)],
      pageStates({ 3001: { state: "current" } }),
    );
    expect(items).toEqual([
      { ...oneWay(3001), page: "https://pages.example.com/3001.html" },
    ]);
  });

  it("links the page of a one-way item whose page is stale, since the page exists", async () => {
    const { items } = await withPageStates(
      [oneWay(3002)],
      pageStates({ 3002: { state: "stale" } }),
    );
    expect(items).toEqual([
      { ...oneWay(3002), page: "https://pages.example.com/3002.html" },
    ]);
  });

  it("gives no link to a one-way item with no page, or whose state is unknown", async () => {
    const { items } = await withPageStates(
      [oneWay(3003), oneWay(3004)],
      pageStates({ 3004: { state: "unknown", cause: "gh failed" } }),
    );
    expect(items).toEqual([oneWay(3003), oneWay(3004)]);
  });

  it("leaves two-way and incomplete items as they are", async () => {
    const { items } = await withPageStates([twoWay], pageStates({}));
    expect(items).toEqual([twoWay]);
  });
});

describe("boardItemsOf: routing, then the page of each one-way item", () => {
  const open = (issue: number) => ({ issue }) as OpenDecision;

  it("routes every open decision, drops an advisor route, and reads only the one-way pages", async () => {
    vi.mocked(inboxItemOf).mockImplementation((decision) => {
      if (decision.issue === 5000) {
        return undefined;
      }
      return decision.issue === 3001 ? oneWay(3001) : twoWay;
    });
    const check = pageStates({ 3001: { state: "current" } });
    const read = await boardItemsOf(
      [open(3001), open(4001), open(5000)],
      true,
      [],
      check,
    );
    expect(read.items).toEqual([
      { ...oneWay(3001), page: "https://pages.example.com/3001.html" },
      twoWay,
    ]);
    expect(check).toHaveBeenCalledTimes(1);
  });
});

describe("the owner page gate on the inbox", () => {
  it("withholds a one-way item whose page is missing, and names its number", async () => {
    const read = await withPageStates([oneWay(3001)], pageStates({}), true);
    expect(read.items).toEqual([]);
    expect(read.withheld).toEqual([3001]);
  });

  it("withholds a one-way item whose page is stale, since its question changed", async () => {
    const read = await withPageStates(
      [oneWay(3002)],
      pageStates({ 3002: { state: "stale" } }),
      true,
    );
    expect(read.items).toEqual([]);
    expect(read.withheld).toEqual([3002]);
  });

  it("shows a one-way item with a current page, and withholds none", async () => {
    const read = await withPageStates(
      [oneWay(3003)],
      pageStates({ 3003: { state: "current" } }),
      true,
    );
    expect(read.items).toEqual([
      { ...oneWay(3003), page: "https://pages.example.com/3003.html" },
    ]);
    expect(read.withheld).toEqual([]);
  });

  it("withholds nothing while the gate is off, so a missing page is only reported", async () => {
    const read = await withPageStates([oneWay(3004)], pageStates({}), false);
    expect(read.items).toEqual([oneWay(3004)]);
    expect(read.withheld).toEqual([]);
  });

  it("keeps an unknown one-way item out of the withheld list, since its run fails instead", async () => {
    const read = await withPageStates(
      [oneWay(3005)],
      pageStates({ 3005: { state: "unknown", cause: "gh failed" } }),
      true,
    );
    expect(read.withheld).toEqual([]);
  });
});

describe("the withheld line of the inbox", () => {
  it("names the withheld numbers and says the factory must write their pages", () => {
    expect(withheldLineOf([3001, 3002])).toBe(
      "Withheld from the owner: #3001, #3002. The factory must write their decision pages before they reach the owner.",
    );
  });

  it("is absent when nothing is withheld", () => {
    expect(withheldLineOf([])).toBeUndefined();
  });
});

describe("the refusal for a page whose state cannot be read", () => {
  it("names the issue, the cause and harness decision inbox", () => {
    const refusal = unknownPageRefusal([
      { issue: 3006, page: { state: "unknown", cause: "gh failed" } },
    ]);
    expect(refusal).toContain("#3006");
    expect(refusal).toContain("gh failed");
    expect(refusal).toContain("harness decision inbox");
  });

  it("is undefined when every state can be read", () => {
    expect(
      unknownPageRefusal([{ issue: 3007, page: { state: "current" } }]),
    ).toBeUndefined();
  });
});

describe("the incomplete briefs the inbox block leaves out", () => {
  const incomplete = (issue: number): InboxItem => ({
    route: "incomplete",
    issue,
    title: `brief ${issue}`,
    opened: "2026-12-01",
    missing: [{ field: "question", reason: "heading absent" }],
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
});
