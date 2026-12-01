import { describe, expect, it } from "vitest";
import { renderInbox, type Counter, type InboxItem } from "./inbox-render.js";

const TODAY = "2026-11-29";
const NONE: Counter = { kind: "none" };

const ONE_WAY_THREE_OLD: InboxItem = {
  route: "one-way",
  issue: 2250,
  title: "Pick the store",
  opened: "2026-11-20",
  unblocks: 3,
  counter: NONE,
};

const ONE_WAY_THREE_NEW: InboxItem = {
  route: "one-way",
  issue: 2251,
  title: "Name the lane",
  opened: "2026-11-22",
  unblocks: 3,
  counter: NONE,
};

const ONE_WAY_ONE: InboxItem = {
  route: "one-way",
  issue: 2252,
  title: "Retire the flag",
  opened: "2026-11-10",
  unblocks: 1,
  counter: NONE,
};

const TWO_WAY_LATER: InboxItem = {
  route: "two-way",
  issue: 2260,
  title: "Choose the default",
  opened: "2026-11-25",
  defaultDate: "2026-12-05",
  counter: NONE,
};

const TWO_WAY_SOONER: InboxItem = {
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
  missing: [
    {
      field: "question",
      reason:
        'its heading "Question" is absent from the body; add the "### Question" section from the decision brief form',
    },
  ],
};

describe("renderInbox: the empty state", () => {
  it("says in one line that no decision waits on the owner", () => {
    expect(renderInbox({ today: TODAY, items: [], counterOn: false })).toBe(
      "Decision inbox: no decision waits on the owner.",
    );
  });
});

describe("renderInbox: one-way ordering", () => {
  it("lists one-way decisions by unblock count, the most unblocks first", () => {
    expect(
      renderInbox({
        today: TODAY,
        items: [ONE_WAY_ONE, ONE_WAY_THREE_NEW],
        counterOn: false,
      }),
    ).toBe(
      [
        "Decision inbox as of 2026-11-29: one-way 2, two-way 0, incomplete 0",
        "One-way, by unblock count:",
        "- #2251 Name the lane; unblocks 3; opened 2026-11-22; age 7 days",
        "- #2252 Retire the flag; unblocks 1; opened 2026-11-10; age 19 days",
      ].join("\n"),
    );
  });

  it("breaks an unblock-count tie with the oldest decision first", () => {
    expect(
      renderInbox({
        today: TODAY,
        items: [ONE_WAY_THREE_NEW, ONE_WAY_THREE_OLD],
        counterOn: false,
      }),
    ).toBe(
      [
        "Decision inbox as of 2026-11-29: one-way 2, two-way 0, incomplete 0",
        "One-way, by unblock count:",
        "- #2250 Pick the store; unblocks 3; opened 2026-11-20; age 9 days",
        "- #2251 Name the lane; unblocks 3; opened 2026-11-22; age 7 days",
      ].join("\n"),
    );
  });
});

describe("renderInbox: two-way ordering and default dates", () => {
  it("lists two-way decisions by default date, the soonest default first", () => {
    expect(
      renderInbox({
        today: TODAY,
        items: [TWO_WAY_LATER, TWO_WAY_SOONER],
        counterOn: false,
      }),
    ).toBe(
      [
        "Decision inbox as of 2026-11-29: one-way 0, two-way 2, incomplete 0",
        "Two-way, by default date:",
        "- #2261 Tune the window; opened 2026-11-24; age 5 days; default 2026-12-02",
        "- #2260 Choose the default; opened 2026-11-25; age 4 days; default 2026-12-05",
      ].join("\n"),
    );
  });

  it("lists every one-way line before any two-way line, even when the two-way is older", () => {
    const text = renderInbox({
      today: TODAY,
      items: [TWO_WAY_SOONER, ONE_WAY_ONE],
      counterOn: false,
    });
    expect(text.indexOf("#2252")).toBeLessThan(text.indexOf("#2261"));
    expect(text.indexOf("One-way, by unblock count:")).toBeLessThan(
      text.indexOf("Two-way, by default date:"),
    );
  });
});

describe("renderInbox: an incomplete brief is listed, never dropped", () => {
  it("lists an incomplete brief under its own heading with each missing field and its reason", () => {
    expect(
      renderInbox({ today: TODAY, items: [INCOMPLETE], counterOn: false }),
    ).toBe(
      [
        "Decision inbox as of 2026-11-29: one-way 0, two-way 0, incomplete 1",
        "Incomplete briefs, listed so they can be fixed:",
        "- #2270 Half a brief; opened 2026-11-18; age 11 days",
        '  - question: its heading "Question" is absent from the body; add the "### Question" section from the decision brief form',
      ].join("\n"),
    );
  });

  it("lists the incomplete brief after the decisions that have a route", () => {
    const text = renderInbox({
      today: TODAY,
      items: [INCOMPLETE, ONE_WAY_ONE, TWO_WAY_SOONER],
      counterOn: false,
    });
    expect(text.indexOf("#2252")).toBeLessThan(text.indexOf("#2270"));
    expect(text.indexOf("#2261")).toBeLessThan(text.indexOf("#2270"));
  });
});

describe("renderInbox: age counts from the day given, not the clock", () => {
  it("counts each age in whole days from its opened date to today", () => {
    expect(
      renderInbox({
        today: "2026-12-01",
        items: [ONE_WAY_THREE_OLD],
        counterOn: false,
      }),
    ).toBe(
      [
        "Decision inbox as of 2026-12-01: one-way 1, two-way 0, incomplete 0",
        "One-way, by unblock count:",
        "- #2250 Pick the store; unblocks 3; opened 2026-11-20; age 11 days",
      ].join("\n"),
    );
  });

  it("writes a single day as one day, not days", () => {
    expect(
      renderInbox({
        today: "2026-11-21",
        items: [ONE_WAY_THREE_OLD],
        counterOn: false,
      }),
    ).toBe(
      [
        "Decision inbox as of 2026-11-21: one-way 1, two-way 0, incomplete 0",
        "One-way, by unblock count:",
        "- #2250 Pick the store; unblocks 3; opened 2026-11-20; age 1 day",
      ].join("\n"),
    );
  });
});
