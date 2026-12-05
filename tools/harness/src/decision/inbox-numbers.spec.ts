import { describe, expect, it } from "vitest";
import { numbersInboxOf, type InboxItem } from "./inbox-render.js";

const TODAY = "2026-11-29";
const NONE = { kind: "none" } as const;
const WORDY = `Which store holds the backups, and who restores them when it is down? ${"x".repeat(950)}`;

function oneWay(issue: number, unblocks: number, opened: string): InboxItem {
  return {
    route: "one-way",
    issue,
    title: `Pick the store for #${issue}`,
    opened,
    unblocks,
    counter: NONE,
  };
}

describe("numbersInboxOf lists each decision by its number alone", () => {
  it("lists the numbers under each route header in the order the rows take, with no title, count, age or missing field", () => {
    const text = numbersInboxOf({
      today: TODAY,
      items: [
        oneWay(2301, 1, "2026-11-21"),
        oneWay(2300, 3, "2026-11-20"),
        {
          route: "two-way",
          issue: 2302,
          title: "Choose the default",
          opened: "2026-11-22",
          defaultDate: "2026-12-14",
          counter: NONE,
        },
        {
          route: "incomplete",
          issue: 2303,
          title: "Fill the brief",
          opened: "2026-11-23",
          missing: [{ field: "category", reason: "write one category" }],
        },
      ],
      counterOn: false,
    });

    expect(text).toBe(
      [
        "Decision inbox as of 2026-11-29: one-way 2, two-way 1, incomplete 1",
        "One-way, by unblock count:",
        "#2300, #2301",
        "Two-way, by default date:",
        "#2302",
        "Incomplete briefs, listed so they can be fixed:",
        "#2303",
      ].join("\n"),
    );
  });

  it("stays short however long the titles are, and never writes a title", () => {
    const text = numbersInboxOf({
      today: TODAY,
      items: [
        { ...oneWay(2300, 3, "2026-11-20"), title: WORDY },
        { ...oneWay(2301, 1, "2026-11-21"), title: WORDY },
      ],
      counterOn: false,
    });

    expect(text).not.toContain("restores them");
    expect(text.length).toBeLessThan(200);
  });

  it("says no decision waits when there is none, as the full inbox does", () => {
    expect(numbersInboxOf({ today: TODAY, items: [], counterOn: false })).toBe(
      "Decision inbox: no decision waits on the owner.",
    );
  });
});
