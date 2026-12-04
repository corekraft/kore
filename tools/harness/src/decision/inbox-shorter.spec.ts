import { describe, expect, it } from "vitest";
import { renderInbox, shorterInboxOf, type InboxItem } from "./inbox-render.js";

const TODAY = "2026-11-29";
const NONE = { kind: "none" } as const;
const WORDY = `Which store holds the backups, and who restores them when it is down? ${"x".repeat(950)}`;

function oneWay(issue: number, title: string): InboxItem {
  return {
    route: "one-way",
    issue,
    title,
    opened: "2026-11-20",
    unblocks: 3,
    counter: NONE,
  };
}

function numbersOf(text: string): number[] {
  return text
    .split("\n")
    .map((line) => /^- #(\d+) /.exec(line)?.[1])
    .filter((value): value is string => value !== undefined)
    .map(Number);
}

describe("renderInbox cuts a title to a cap and says where the whole title is", () => {
  it("leaves a title within the cap whole, with no pointer", () => {
    expect(
      renderInbox({
        today: TODAY,
        items: [oneWay(2300, "Pick the store")],
        counterOn: false,
        titleCap: 40,
      }),
    ).toContain(
      "- #2300 Pick the store; unblocks 3; opened 2026-11-20; age 9 days",
    );
  });

  it("ends a title longer than the cap with an ellipsis and names its issue", () => {
    const text = renderInbox({
      today: TODAY,
      items: [oneWay(2300, WORDY)],
      counterOn: false,
      titleCap: 40,
    });

    expect(text).toContain(
      "- #2300 Which store holds the backups, and who… (full title on #2300); unblocks 3; opened 2026-11-20; age 9 days",
    );
    expect(text).not.toContain("restores them");
  });

  it("keeps a title just over the cap whole when the cut with its pointer would be longer", () => {
    const title = "x".repeat(41);

    expect(
      renderInbox({
        today: TODAY,
        items: [oneWay(2300, title)],
        counterOn: false,
        titleCap: 40,
      }),
    ).toContain(`- #2300 ${title}; unblocks 3`);
  });

  it("writes the whole title when no cap is given", () => {
    expect(
      renderInbox({
        today: TODAY,
        items: [oneWay(2300, WORDY)],
        counterOn: false,
      }),
    ).toContain(WORDY);
  });
});

describe("shorterInboxOf offers shorter inboxes of the same decisions", () => {
  it("offers one text per cap, each one shorter than the last, the least shortened first", () => {
    const shorter = shorterInboxOf({
      today: TODAY,
      items: [oneWay(2300, WORDY)],
      counterOn: false,
    });

    const lengths = shorter.map((text) => text.length);

    expect(lengths).toHaveLength(3);
    expect(lengths).toEqual([...lengths].sort((a, b) => b - a));
    expect(new Set(lengths).size).toBe(lengths.length);
  });

  it("lists every decision's number, its route count, its unblock count and its age in every shorter text", () => {
    const items = Array.from({ length: 31 }, (_, index) =>
      oneWay(2300 + index, WORDY),
    );

    for (const text of shorterInboxOf({
      today: TODAY,
      items,
      counterOn: false,
    })) {
      expect(numbersOf(text)).toEqual(items.map((item) => item.issue));
      expect(text).toContain("one-way 31, two-way 0, incomplete 0");
      expect(
        text
          .split("\n")
          .filter((line) =>
            line.includes("unblocks 3; opened 2026-11-20; age 9 days"),
          ),
      ).toHaveLength(31);
    }
  });

  it("keeps the shortest text under the size of a whole 31-decision inbox with 1000-character titles", () => {
    const items = Array.from({ length: 31 }, (_, index) =>
      oneWay(2300 + index, WORDY),
    );
    const whole = renderInbox({ today: TODAY, items, counterOn: false });
    const shortest = shorterInboxOf({
      today: TODAY,
      items,
      counterOn: false,
    }).at(-1);

    expect(whole.length).toBeGreaterThan(30_000);
    expect(shortest?.length ?? Infinity).toBeLessThan(8_000);
  });
});
