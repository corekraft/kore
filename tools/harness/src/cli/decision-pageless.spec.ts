import { describe, expect, it, vi } from "vitest";
import type { PageState } from "../decision/index.js";
import { pagelessOf, type RunPages } from "./decision-pageless.js";
import type { OwnerLabelledItem } from "./flow-scorecard-owner-items.js";

function labelled(number: number, label: string): OwnerLabelledItem {
  return {
    number,
    title: `Item ${number}`,
    url: `https://github.com/o/r/issues/${number}`,
    label,
  };
}

function pagesAre(states: Record<number, PageState["state"]>) {
  return async (issue: number): Promise<PageState> =>
    ({
      state: states[issue] ?? "missing",
    }) as PageState;
}

const NOTHING: RunPages = { checks: [], withheld: [], incomplete: [] };

const runWith = (part: Partial<RunPages>): RunPages => ({
  ...NOTHING,
  ...part,
});

describe("the items with no current decision page, for the inbox to list", () => {
  it("lists each labelled item whose page is not current, with the label it carries", async () => {
    const read = await pagelessOf(
      async () => [
        labelled(2303, "decision:one-way-wait"),
        labelled(2302, "ready-for-human"),
        labelled(2304, "ready-for-human"),
      ],
      pagesAre({ 2304: "current" }),
      NOTHING,
    );

    expect(read).toEqual({
      items: [
        { number: 2302, label: "ready-for-human" },
        { number: 2303, label: "decision:one-way-wait" },
      ],
      unknown: [],
    });
  });

  it("lists a stale page too, since a stale page is not current", async () => {
    expect(
      await pagelessOf(
        async () => [labelled(2305, "ready-for-human")],
        pagesAre({ 2305: "stale" }),
        NOTHING,
      ),
    ).toEqual({
      items: [{ number: 2305, label: "ready-for-human" }],
      unknown: [],
    });
  });

  it("keeps an item whose page state cannot be read out of the list, and names it with its cause", async () => {
    expect(
      await pagelessOf(
        async () => [labelled(2307, "ready-for-human")],
        async () => ({ state: "unknown", cause: "gh failed" }),
        NOTHING,
      ),
    ).toEqual({ items: [], unknown: [{ number: 2307, cause: "gh failed" }] });
  });

  it("reports a failed read as an error, and never as an empty list", async () => {
    expect(
      await pagelessOf(
        async () => ({ error: "gh could not list the issues" }),
        pagesAre({}),
        NOTHING,
      ),
    ).toEqual({ error: "gh could not list the issues" });
  });

  it("lists nothing when every labelled item has a current page", async () => {
    expect(
      await pagelessOf(
        async () => [labelled(2306, "ready-for-human")],
        pagesAre({ 2306: "current" }),
        NOTHING,
      ),
    ).toEqual({ items: [], unknown: [] });
  });
});

describe("the items the inbox block withholds, in the same list", () => {
  it("names each withheld item that carries no owner label, so a session can take it", async () => {
    expect(
      await pagelessOf(
        async () => [],
        pagesAre({}),
        runWith({ withheld: [2310, 2308] }),
      ),
    ).toEqual({ items: [{ number: 2308 }, { number: 2310 }], unknown: [] });
  });

  it("names a withheld item once, with its owner label, when it carries one", async () => {
    expect(
      await pagelessOf(
        async () => [labelled(2311, "ready-for-human")],
        pagesAre({}),
        runWith({ withheld: [2311] }),
      ),
    ).toEqual({
      items: [{ number: 2311, label: "ready-for-human" }],
      unknown: [],
    });
  });

  it("names a withheld item whose own page is current, such as an incomplete brief, without reading the page again", async () => {
    const pageOf = vi.fn(pagesAre({ 2312: "current" }));

    expect(
      await pagelessOf(
        async () => [labelled(2312, "ready-for-human")],
        pageOf,
        runWith({ withheld: [2312], incomplete: [2312] }),
      ),
    ).toEqual({
      items: [{ number: 2312, label: "ready-for-human", incomplete: true }],
      unknown: [],
    });
    expect(pageOf).not.toHaveBeenCalled();
  });

  it("marks an incomplete brief as incomplete, withheld or labelled, and no other item", async () => {
    expect(
      await pagelessOf(
        async () => [
          labelled(2313, "decision:one-way-wait"),
          labelled(2314, "ready-for-human"),
        ],
        pagesAre({}),
        runWith({ withheld: [2315], incomplete: [2313, 2315] }),
      ),
    ).toEqual({
      items: [
        { number: 2313, label: "decision:one-way-wait", incomplete: true },
        { number: 2314, label: "ready-for-human" },
        { number: 2315, incomplete: true },
      ],
      unknown: [],
    });
  });

  it("does not list an incomplete brief that is neither withheld nor labelled", async () => {
    expect(
      await pagelessOf(
        async () => [],
        pagesAre({}),
        runWith({ incomplete: [2316] }),
      ),
    ).toEqual({ items: [], unknown: [] });
  });
});

describe("the page states the inbox run already read", () => {
  it("uses the run's state for a labelled item, so the list cannot disagree with the block", async () => {
    const pageOf = vi.fn(pagesAre({}));

    expect(
      await pagelessOf(
        async () => [labelled(2317, "ready-for-human")],
        pageOf,
        runWith({ checks: [{ issue: 2317, page: { state: "current" } }] }),
      ),
    ).toEqual({ items: [], unknown: [] });
    expect(pageOf).not.toHaveBeenCalled();
  });

  it("names an item the run could not read, labelled or not, once and in number order", async () => {
    expect(
      await pagelessOf(
        async () => [labelled(2319, "ready-for-human")],
        async () => ({ state: "unknown", cause: "never asked" }),
        runWith({
          checks: [
            { issue: 2319, page: { state: "unknown", cause: "gh failed" } },
            { issue: 2318, page: { state: "unknown", cause: "gh timed out" } },
          ],
        }),
      ),
    ).toEqual({
      items: [],
      unknown: [
        { number: 2318, cause: "gh timed out" },
        { number: 2319, cause: "gh failed" },
      ],
    });
  });
});
