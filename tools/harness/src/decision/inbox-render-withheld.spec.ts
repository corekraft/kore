import { describe, expect, it } from "vitest";
import { numbersInboxOf, renderInbox, type InboxItem } from "./inbox-render.js";

const TODAY = "2026-12-07";

function oneWay(extra: Partial<InboxItem> = {}): InboxItem {
  return {
    route: "one-way",
    issue: 2301,
    title: "Which store",
    opened: "2026-12-01",
    unblocks: 2,
    counter: { kind: "none" },
    ...extra,
  } as InboxItem;
}

describe("the header of the inbox counts the rows the block withholds", () => {
  it("adds the withheld count to the header when rows are withheld", () => {
    const text = renderInbox({
      today: TODAY,
      items: [oneWay()],
      counterOn: false,
      withheld: 2,
    });
    expect(text.split("\n")[0]).toBe(
      "Decision inbox as of 2026-12-07: one-way 1, two-way 0, incomplete 0, withheld 2",
    );
  });

  it("never says that no decision waits while a row is withheld", () => {
    const text = renderInbox({
      today: TODAY,
      items: [],
      counterOn: false,
      withheld: 1,
    });
    expect(text).not.toContain("no decision waits");
    expect(text).toBe(
      "Decision inbox as of 2026-12-07: one-way 0, two-way 0, incomplete 0, withheld 1",
    );
  });

  it("keeps the header as it was when nothing is withheld, and keeps the empty line when nothing waits", () => {
    expect(
      renderInbox({ today: TODAY, items: [oneWay()], counterOn: false }).split(
        "\n",
      )[0],
    ).toBe(
      "Decision inbox as of 2026-12-07: one-way 1, two-way 0, incomplete 0",
    );
    expect(renderInbox({ today: TODAY, items: [], counterOn: false })).toBe(
      "Decision inbox: no decision waits on the owner.",
    );
  });

  it("gives the numbers variant the same count", () => {
    expect(
      numbersInboxOf({
        today: TODAY,
        items: [oneWay()],
        counterOn: false,
        withheld: 3,
      }).split("\n")[0],
    ).toBe(
      "Decision inbox as of 2026-12-07: one-way 1, two-way 0, incomplete 0, withheld 3",
    );
  });
});

describe("the page line of a one-way item says when its page is stale", () => {
  it("marks a stale page in the line, so the owner does not read it as current", () => {
    const text = renderInbox({
      today: TODAY,
      items: [
        oneWay({
          page: "https://corekraft.github.io/kore/decisions/2301.html",
          pageStale: true,
        } as Partial<InboxItem>),
      ],
      counterOn: false,
    });
    expect(text).toContain(
      "  Decision page: https://corekraft.github.io/kore/decisions/2301.html (stale: the issue body changed after this page was published)",
    );
  });

  it("prints a current page with no stale mark", () => {
    const text = renderInbox({
      today: TODAY,
      items: [
        oneWay({
          page: "https://corekraft.github.io/kore/decisions/2301.html",
        } as Partial<InboxItem>),
      ],
      counterOn: false,
    });
    expect(text).toContain(
      "  Decision page: https://corekraft.github.io/kore/decisions/2301.html",
    );
    expect(text).not.toContain("stale");
  });
});
