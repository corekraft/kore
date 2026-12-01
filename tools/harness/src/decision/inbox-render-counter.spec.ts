import { describe, expect, it } from "vitest";
import { renderInbox, type Counter, type InboxItem } from "./inbox-render.js";

const TODAY = "2026-11-29";
const NONE: Counter = { kind: "none" };
const URL_2250 = "https://github.com/corekraft/kore/issues/2250#issuecomment-7";
const WITH_VERDICT: Counter = {
  kind: "verdict",
  counterArgument: "Keep one file.",
  outsideProduct: false,
  url: URL_2250,
};

const ONE_WAY: Extract<InboxItem, { route: "one-way" }> = {
  route: "one-way",
  issue: 2250,
  title: "Pick the store",
  opened: "2026-11-20",
  unblocks: 3,
  counter: NONE,
};

const TWO_WAY: Extract<InboxItem, { route: "two-way" }> = {
  route: "two-way",
  issue: 2261,
  title: "Tune the window",
  opened: "2026-11-24",
  defaultDate: "2026-12-02",
  counter: NONE,
};

const INCOMPLETE: InboxItem = {
  route: "incomplete",
  issue: 2270,
  title: "Half a brief",
  opened: "2026-11-18",
  missing: [{ field: "question", reason: "its heading is absent" }],
};

/** The one-way row's text with the given counter, with the counter line on. */
function oneWayWith(counter: Counter): string {
  return renderInbox({
    today: TODAY,
    items: [{ ...ONE_WAY, counter }],
    counterOn: true,
  });
}

describe("renderInbox: a row's counter-argument line names its challenger kind and link", () => {
  it("shows a one-way row's counter-argument, its in-product challenger and the verdict link under the row", () => {
    expect(
      renderInbox({
        today: TODAY,
        items: [{ ...ONE_WAY, counter: WITH_VERDICT }],
        counterOn: true,
      }),
    ).toBe(
      [
        "Decision inbox as of 2026-11-29: one-way 1, two-way 0, incomplete 0",
        "One-way, by unblock count:",
        "- #2250 Pick the store; unblocks 3; opened 2026-11-20; age 9 days",
        `  Counter-argument raised by an in-product challenger: Keep one file. ${URL_2250}`,
      ].join("\n"),
    );
  });

  it("names an outside-product challenger when the verdict came from outside the product", () => {
    expect(oneWayWith({ ...WITH_VERDICT, outsideProduct: true })).toContain(
      `  Counter-argument raised by an outside-product challenger: Keep one file. ${URL_2250}`,
    );
  });

  it("shows a two-way row's counter-argument under the row", () => {
    const text = renderInbox({
      today: TODAY,
      items: [{ ...TWO_WAY, counter: WITH_VERDICT }],
      counterOn: true,
    });
    expect(text.split("\n")).toEqual([
      "Decision inbox as of 2026-11-29: one-way 0, two-way 1, incomplete 0",
      "Two-way, by default date:",
      "- #2261 Tune the window; opened 2026-11-24; age 5 days; default 2026-12-02",
      `  Counter-argument raised by an in-product challenger: Keep one file. ${URL_2250}`,
    ]);
  });
});

describe("renderInbox: a row with no verdict on its digest says so", () => {
  it("says no challenger verdict yet for a one-way row with no counter", () => {
    expect(oneWayWith(NONE).split("\n")[3]).toBe(
      "  Counter-argument: no challenger verdict yet",
    );
  });

  it("always says no challenger verdict yet on an incomplete row, before its missing fields", () => {
    expect(
      renderInbox({ today: TODAY, items: [INCOMPLETE], counterOn: true }).split(
        "\n",
      ),
    ).toEqual([
      "Decision inbox as of 2026-11-29: one-way 0, two-way 0, incomplete 1",
      "Incomplete briefs, listed so they can be fixed:",
      "- #2270 Half a brief; opened 2026-11-18; age 11 days",
      "  Counter-argument: no challenger verdict yet",
      "  - question: its heading is absent",
    ]);
  });
});

describe("renderInbox: the counter-argument text is one line of at most 120 characters", () => {
  it("collapses every run of whitespace, newlines included, to one space", () => {
    expect(
      oneWayWith({
        ...WITH_VERDICT,
        counterArgument: "Keep\n\n   one\tfile.\n",
      }),
    ).toContain(
      `  Counter-argument raised by an in-product challenger: Keep one file. ${URL_2250}`,
    );
  });

  it("cuts a line longer than 120 characters to 119 characters and an ellipsis, so it is 120 in all", () => {
    expect(
      oneWayWith({ ...WITH_VERDICT, counterArgument: "w".repeat(130) }),
    ).toContain(
      `  Counter-argument raised by an in-product challenger: ${"w".repeat(119)}… ${URL_2250}`,
    );
  });

  it("keeps a counter-argument of exactly 120 characters whole, with no ellipsis", () => {
    const exact = "v".repeat(120);
    const text = oneWayWith({ ...WITH_VERDICT, counterArgument: exact });
    expect(text).toContain(
      `  Counter-argument raised by an in-product challenger: ${exact} ${URL_2250}`,
    );
    expect(text).not.toContain("…");
  });
});

describe("renderInbox: with decision-inbox-counter off the text is unchanged", () => {
  it("renders exactly the text it rendered before the flag, whatever counters the rows carry", () => {
    const withCounters = renderInbox({
      today: TODAY,
      items: [{ ...ONE_WAY, counter: WITH_VERDICT }, TWO_WAY, INCOMPLETE],
      counterOn: false,
    });
    const withoutCounters = renderInbox({
      today: TODAY,
      items: [ONE_WAY, TWO_WAY, INCOMPLETE],
      counterOn: false,
    });
    expect(withCounters).toBe(withoutCounters);
    expect(withCounters).not.toContain("Counter-argument");
  });
});
