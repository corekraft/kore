import { describe, expect, it } from "vitest";
import { listedDecisionsOf } from "./approve-all.js";
import { renderInbox, shorterInboxOf, type InboxItem } from "./inbox-render.js";

const TODAY = "2026-11-29";
const WORDY = `Which store holds the backups, and who restores them? ${"x".repeat(950)}`;

function item(issue: number, title: string): InboxItem {
  return {
    route: "one-way",
    issue,
    title,
    opened: "2026-11-20",
    unblocks: 1,
    counter: { kind: "none" },
  };
}

function wrapped(lines: string): string {
  return `<!-- decision-inbox:start -->\n${lines}\n<!-- decision-inbox:end -->`;
}

describe("approve all reads the same decisions from a shortened inbox as from a whole one", () => {
  it("lists every decision of the whole inbox from each shorter inbox of the same decisions", () => {
    const items = Array.from({ length: 31 }, (_, index) =>
      item(2300 + index, WORDY),
    );
    const whole = listedDecisionsOf(
      wrapped(renderInbox({ today: TODAY, items, counterOn: false })),
    );

    for (const text of shorterInboxOf({
      today: TODAY,
      items,
      counterOn: false,
    })) {
      expect(listedDecisionsOf(wrapped(text))).toEqual(whole);
    }
    expect(whole).toHaveLength(31);
  });
});
